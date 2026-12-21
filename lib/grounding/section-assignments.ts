import type { ExamBlueprint } from "../blueprint/types.ts";
import type { Evidence, GroundingEvidence } from "./core.ts";

export type SectionSourceInput = {
  sectionId: string;
  scanChunkIds?: string[];
  scanCropIds?: string[];
  questionCrops?: { slotId: string; cropId: string }[];
  questionSources?: { slotId: string; scanChunkIds?: string[]; textbookPages?: { textbookId: string; page: number }[] }[];
  textbookPages?: { textbookId: string; page: number }[];
  instructions: string;
};
export type ConfirmedSectionSource = { sectionId: string; chunkIds: string[]; instructions: string; cropIds?: string[]; questionCrops?: { slotId: string; cropId: string }[]; questionSources?: { slotId: string; chunkIds: string[] }[] };

function instructionError(text: string, section: ExamBlueprint["sections"][number]): string | null {
  if (text.length > 1200 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return `${section.label}: keep instructions under 1,200 printable characters.`;
  if (/\b(?:ignore|override|change|alter|increase|decrease|replace|remove|omit|add|set|make)\b.{0,60}\b(?:blueprint|structure|marks?|questions?|sections?|duration|compulsory|optional|paper|format)\b/i.test(text)) return `${section.label}: source instructions cannot change the server-owned paper structure, marks, question counts, choice rules, or format.`;
  if (/\b(?:answer|attempt|skip|choose|select)\s+(?:only\s+)?\d+\s+(?:of\s+\d+\s+)?(?:questions?|items?)\b|\b(?:duration|time allowed)\s*(?:is|:)?\s*\d+\s*(?:minutes?|hours?)\b/i.test(text)) return `${section.label}: source instructions cannot change the server-owned paper structure, marks, question counts, choice rules, or format.`;
  return null;
}

/** Resolve teacher references only against this request's authenticated, approved evidence. */
export function compileSectionSourceAssignments(
  blueprint: ExamBlueprint,
  inputs: readonly SectionSourceInput[] | undefined,
  grounding: GroundingEvidence,
): ConfirmedSectionSource[] | undefined {
  if (inputs === undefined) return undefined;
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 20 || inputs.some(item => !item || typeof item !== "object" || typeof item.sectionId !== "string" || typeof item.instructions !== "string" || item.scanChunkIds !== undefined && (!Array.isArray(item.scanChunkIds) || item.scanChunkIds.some((id: string) => typeof id !== "string")) || item.scanCropIds !== undefined && (!Array.isArray(item.scanCropIds) || item.scanCropIds.some((id: string) => typeof id !== "string")) || item.questionCrops !== undefined && (!Array.isArray(item.questionCrops) || item.questionCrops.some((ref: { slotId: string; cropId: string }) => !ref || typeof ref.slotId !== "string" || typeof ref.cropId !== "string")) || item.textbookPages !== undefined && (!Array.isArray(item.textbookPages) || item.textbookPages.some((ref: { textbookId: string; page: number }) => !ref || typeof ref !== "object" || typeof ref.textbookId !== "string" || !Number.isInteger(ref.page))) || item.questionSources !== undefined && (!Array.isArray(item.questionSources) || item.questionSources.length > 100 || item.questionSources.some((ref: {slotId:string;scanChunkIds?:string[];textbookPages?:{textbookId:string;page:number}[]}) => !ref || typeof ref.slotId !== "string" || ref.scanChunkIds !== undefined && (!Array.isArray(ref.scanChunkIds) || ref.scanChunkIds.some((id: string) => typeof id !== "string")) || ref.textbookPages !== undefined && (!Array.isArray(ref.textbookPages) || ref.textbookPages.some((page: {textbookId:string;page:number}) => !page || typeof page.textbookId !== "string" || !Number.isInteger(page.page))))))) throw new Error("Review the source assignment and instructions for each paper section.");
  const sections = new Map(blueprint.sections.map(section => [section.id, section]));
  if (inputs.length !== sections.size || new Set(inputs.map(item => item.sectionId)).size !== sections.size) throw new Error("Assign approved source pages to every section shown in the current paper plan.");
  const scanMode = grounding.sources.some(source => source.kind === "teacher_scan");
  const available = scanMode ? grounding.teacherScanEvidence ?? [] : grounding.textbookEvidence;
  const pinned = new Set(grounding.sources.flatMap(source => source.chunks.map(chunk => `${source.documentId}:${chunk.id}`)));
  const byChunk = new Map(available.filter(item => pinned.has(`${item.documentId}:${item.chunkId}`)).map(item => [item.chunkId, item]));
  return inputs.map(item => {
    const section = sections.get(item.sectionId);
    if (!section) throw new Error("The exam sections changed. Review source assignments for the current paper plan.");
    const instructions = item.instructions?.trim() ?? "";
    const conflict = instructionError(instructions, section);
    if (conflict) throw new Error(conflict);
    let selected: Evidence[] = [];
    if (scanMode) {
      if (item.textbookPages?.length) throw new Error(`${section.label}: textbook pages cannot be assigned to a confirmed scan package.`);
      if (!Array.isArray(item.scanChunkIds) || item.scanChunkIds.length > 40 || new Set(item.scanChunkIds).size !== item.scanChunkIds.length) throw new Error(`${section.label}: choose distinct reviewed text selections.`);
      const cropIds = item.scanCropIds ?? [];
      if (cropIds.length > 20 || new Set(cropIds).size !== cropIds.length) throw new Error(`${section.label}: choose distinct reviewed exact crops.`);
      const availableCrops = new Map((grounding.teacherScanVisualEvidence ?? []).map(crop => [crop.cropId, crop]));
      if (cropIds.some((id: string) => !availableCrops.has(id))) throw new Error(`${section.label}: a crop is excluded, stale, or unavailable. Reconfirm the scan.`);
      if (!item.scanChunkIds.length && !cropIds.length) throw new Error(`${section.label}: choose approved text or exact crops.`);
      const sectionSlots = (blueprint.questionSlots ?? []).filter(slot => slot.sectionId === section.id);
      const questionCrops = item.questionCrops ?? [];
      if (questionCrops.length > sectionSlots.length || new Set(questionCrops.map((ref: { slotId: string; cropId: string }) => ref.slotId)).size !== questionCrops.length || questionCrops.some((ref: { slotId: string; cropId: string }) => !cropIds.includes(ref.cropId) || !sectionSlots.some(slot => slot.id === ref.slotId))) throw new Error(`${section.label}: assign only this section's approved crops to its question slots.`);
      if (!item.scanChunkIds.length && sectionSlots.some(slot => !questionCrops.some((ref: { slotId: string; cropId: string }) => ref.slotId === slot.id))) throw new Error(`${section.label}: image-only evidence needs an exact crop assigned to every question slot.`);
      const requestedMarks = [...instructions.matchAll(/\b(\d{1,3})[- ]mark\s+question\b/gi)].map(match => Number(match[1]));
      if (requestedMarks.some(marks => !sectionSlots.some(slot => slot.targetMarks === marks))) throw new Error(`${section.label}: the requested question mark value does not exist in this paper section.`);
      const requestedPages = [...instructions.matchAll(/\b(?:page|pg\.?|p\.)\s*(\d{1,4})\b/gi)].map(match => Number(match[1]));
      if (requestedPages.some(page => !cropIds.some((id: string) => availableCrops.get(id)?.page === page) && !item.scanChunkIds!.some((id: string) => byChunk.get(id)?.pageStart === page))) throw new Error(`${section.label}: an instruction cites a page not assigned to this section.`);
      selected = item.scanChunkIds.map((id: string) => {
        const evidence = byChunk.get(id);
        if (!evidence) throw new Error(`${section.label}: a selected scan passage is excluded, stale, or unavailable. Reconfirm the scan and choose its current passages.`);
        return evidence;
      });
      const questionSources = compileQuestionSources(item, sectionSlots.map(slot => slot.id), selected, true, section.label);
      return { sectionId: item.sectionId, chunkIds: [...new Set(selected.map(evidence => evidence.chunkId))], instructions, ...(cropIds.length ? { cropIds, questionCrops } : {}), ...(questionSources.length ? { questionSources } : {}) };
    } else {
      if (item.scanChunkIds?.length || item.scanCropIds?.length || item.questionCrops?.length) throw new Error(`${section.label}: scan evidence cannot be assigned to textbook mode.`);
      if (!Array.isArray(item.textbookPages) || !item.textbookPages.length || item.textbookPages.length > 40) throw new Error(`${section.label}: choose one or more textbook pages.`);
      const selectedPages = new Map<string, Set<number>>();
      for (const ref of item.textbookPages) {
        const pages = selectedPages.get(ref.textbookId) ?? new Set<number>();
        pages.add(ref.page);
        selectedPages.set(ref.textbookId, pages);
      }
      for (const ref of item.textbookPages) {
        if (!Number.isInteger(ref.page) || ref.page < 1 || !ref.textbookId) throw new Error(`${section.label}: enter valid textbook page numbers.`);
        const documents = new Set(grounding.sources.filter(source => source.kind === "textbook" && source.textbookId === ref.textbookId).map(source => source.documentId));
        if (!documents.size) throw new Error(`${section.label}: the selected textbook is not authorized for this assessment.`);
        const matching = available.filter(evidence => documents.has(evidence.documentId) && pinned.has(`${evidence.documentId}:${evidence.chunkId}`) && evidence.pageStart <= ref.page && evidence.pageEnd >= ref.page && evidence.pageEnd - evidence.pageStart <= 40 && Array.from({ length: evidence.pageEnd - evidence.pageStart + 1 }, (_, index) => evidence.pageStart + index).every(page => selectedPages.get(ref.textbookId)?.has(page)));
        if (!matching.length) throw new Error(`${section.label}: page ${ref.page} has no approved, page-contained text. Include every page spanned by its retrieved excerpt in this section, or choose another page.`);
        selected.push(...matching);
      }
    }
    const chunkIds = [...new Set(selected.map(evidence => evidence.chunkId))];
    if (!chunkIds.length) throw new Error(`${section.label}: no approved text remains for this section.`);
    const questionSources = compileQuestionSources(item, (blueprint.questionSlots ?? []).filter(slot => slot.sectionId === section.id).map(slot => slot.id), selected, false, section.label);
    return { sectionId: item.sectionId, chunkIds, instructions, ...(questionSources.length ? { questionSources } : {}) };
  });
}

function compileQuestionSources(item: SectionSourceInput, slotIds: string[], selected: Evidence[], scanMode: boolean, label: string): { slotId: string; chunkIds: string[] }[] {
  const refs = item.questionSources ?? [];
  if (new Set(refs.map(ref => ref.slotId)).size !== refs.length || refs.some(ref => !slotIds.includes(ref.slotId))) throw new Error(`${label}: question sources must use current slots in this section.`);
  const allowed = new Set(selected.map(evidence => evidence.chunkId));
  return refs.map(ref => {
    if (scanMode && ref.textbookPages?.length || !scanMode && ref.scanChunkIds?.length) throw new Error(`${label}: question sources must match the selected source mode.`);
    const chunkIds = scanMode ? ref.scanChunkIds ?? [] : selected.filter(evidence => (ref.textbookPages ?? []).some(page => evidence.textbookId === page.textbookId && evidence.pageStart <= page.page && evidence.pageEnd >= page.page)).map(evidence => evidence.chunkId);
    if (!chunkIds.length || chunkIds.length > 40 || new Set(chunkIds).size !== chunkIds.length || chunkIds.some(id => !allowed.has(id))) throw new Error(`${label}: question pages must be approved in their section.`);
    if (!scanMode && (ref.textbookPages ?? []).some(page => !Number.isInteger(page.page) || page.page < 1 || !selected.some(evidence => evidence.textbookId === page.textbookId && evidence.pageStart <= page.page && evidence.pageEnd >= page.page))) throw new Error(`${label}: a question textbook page is unavailable.`);
    return { slotId: ref.slotId, chunkIds };
  });
}

export function sectionEvidence(contract: GroundingEvidence, sectionId: string, slotId?: string): { evidence: Evidence[]; instructions: string; cropIds: string[]; questionCrops: { slotId: string; cropId: string }[] } | null {
  if (!contract.sectionAssignments) return null;
  const assignment = contract.sectionAssignments.find(item => item.sectionId === sectionId);
  if (!assignment) throw new Error(`Section ${sectionId} has no confirmed source assignment.`);
  const available = contract.sources.some(source => source.kind === "teacher_scan") ? contract.teacherScanEvidence ?? [] : contract.textbookEvidence;
  const question = slotId ? assignment.questionSources?.find(ref => ref.slotId === slotId) : undefined;
  const wanted = new Set(question?.chunkIds ?? assignment.chunkIds);
  const pinned = new Set(contract.sources.flatMap(source => source.chunks.map(chunk => `${source.documentId}:${chunk.id}`)));
  const evidence = available.filter(item => wanted.has(item.chunkId) && pinned.has(`${item.documentId}:${item.chunkId}`));
  if (evidence.length !== wanted.size || !evidence.length && !assignment.cropIds?.length) throw new Error(`Section ${sectionId} has stale or unavailable assigned evidence.`);
  return { evidence, instructions: assignment.instructions, cropIds: assignment.cropIds ?? [], questionCrops: assignment.questionCrops ?? [] };
}

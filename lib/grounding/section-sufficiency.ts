import type { ExamBlueprint } from "../blueprint/types.ts";
import type { GeneratedExam } from "../ai/generation-core.ts";
import type { GroundingEvidence } from "./core.ts";
import { sectionEvidence } from "./section-assignments.ts";
import { TEACHER_SCAN_SCOPE_ID } from "../scan-to-exam/scope.ts";

const COMMON = new Set(["about", "after", "again", "also", "answer", "before", "between", "could", "describe", "explain", "from", "given", "have", "into", "more", "question", "should", "their", "there", "these", "this", "those", "using", "what", "when", "where", "which", "with", "would"]);
function terms(value: string): Set<string> {
  return new Set((value.toLocaleLowerCase().match(/[\p{L}]{3,}/gu) ?? []).filter(word => !COMMON.has(word)));
}
function normalized(value: string): string { return value.toLocaleLowerCase().replace(/\s+/g, " ").trim(); }

/**
 * A conservative preflight, not a semantic entailment test. It blocks empty,
 * repetitive or clearly unrelated section evidence before any provider call.
 */
export function assertSectionEvidenceSufficiency(blueprint: ExamBlueprint, contract: GroundingEvidence): void {
  if (!contract.sectionAssignments) return;
  const labels = new Map(blueprint.topicAllocations.map(topic => [topic.curriculumId, topic.displayName]));
  for (const section of blueprint.sections) {
    const assigned = sectionEvidence(contract, section.id);
    const evidence = assigned?.evidence ?? [];
    const slots = blueprint.questionSlots.filter(slot => slot.sectionId === section.id);
    for (const slot of slots) {
      if (!contract.sectionAssignments.find(item => item.sectionId === section.id)?.questionSources?.some(ref => ref.slotId === slot.id)) continue;
      const perQuestion = sectionEvidence(contract, section.id, slot.id)?.evidence ?? [];
      if (perQuestion.length && terms(perQuestion.map(item => item.text).join(" ")).size < Math.min(8, Math.max(4, slot.targetMarks * 2)))
        throw new Error(`${section.label}: question ${slot.id} needs more substantive reviewed source text.`);
    }
    if (!evidence.length && assigned?.cropIds.length) continue;
    const contentTerms = terms(evidence.map(item => item.text).join(" "));
    const needed = Math.min(80, Math.max(8, Math.ceil(section.targetMarks / 2), slots.length * 4));
    if (contentTerms.size < needed) throw new Error(`${section.label}: approved source text has only ${contentTerms.size} distinct content terms for ${slots.length} questions and ${section.targetMarks} marks. Add substantive reviewed text or reduce this section's requested scope.`);
    const targets = new Set(slots.flatMap(slot => slot.curriculumTargetIds));
    const supported = [...targets].filter(id => evidence.some(item => item.topicId === id) || [...terms(labels.get(id) ?? "")].some(word => contentTerms.has(word)));
    // A rich unlabelled scan passage can still support comprehension or
    // application questions. Short scans with no target anchor cannot.
    // Scan-only plans use a synthetic scope label, not a curriculum topic.
    // Its words cannot be expected to occur in a photographed math page.
    const syntheticScanScope = contract.sources.some(source => source.kind === "teacher_scan")
      && targets.size > 0 && [...targets].every(id => id === TEACHER_SCAN_SCOPE_ID);
    if (targets.size && !syntheticScanScope && !supported.length && contentTerms.size < needed * 2) {
      throw new Error(`${section.label}: the assigned text does not show the selected curriculum topics clearly enough for ${slots.length} questions. Review the transcription or assign a page covering those topics.`);
    }
  }
}

/** Deterministic hard failures only: fabricated page references and verbatim
 * leakage from another section. Semantic support still needs teacher review. */
export function describeSectionSourceViolations(exam: GeneratedExam, contract?: GroundingEvidence): string[] {
  if (!contract?.sectionAssignments) return [];
  const assigned = new Map(contract.sectionAssignments.map(item => [item.sectionId, sectionEvidence(contract, item.sectionId)!]));
  const questions = exam.sections.flatMap(section => section.questions);
  const violations: string[] = [];
  for (const question of questions) {
    const source = assigned.get(question.sectionId);
    const own = sectionEvidence(contract, question.sectionId, question.slotId)?.evidence;
    if (!own) { violations.push(`${question.slotId} has no assigned section evidence`); continue; }
    const marking = exam.marking_scheme.find(entry => entry.slotId === question.slotId);
    const attachedCrops = (question.resources ?? []).filter(resource => resource.payload.kind === "teacher_scan_visual_evidence");
    const assignedCrop = source?.questionCrops.find(ref => ref.slotId === question.slotId)?.cropId;
    if (assignedCrop && (attachedCrops.length !== 1 || attachedCrops[0].payload.kind !== "teacher_scan_visual_evidence" || attachedCrops[0].payload.evidence.cropId !== assignedCrop)) violations.push(`${question.slotId} does not carry its assigned reviewed crop`);
    if (!assignedCrop && attachedCrops.length) violations.push(`${question.slotId} uses an unassigned scan crop`);
    for (const resource of attachedCrops) if (resource.payload.kind === "teacher_scan_visual_evidence" && !source?.cropIds.includes(resource.payload.evidence.cropId)) violations.push(`${question.slotId} uses a crop outside its approved section`);
    const output = [question.text, ...(question.options ?? []), JSON.stringify(question.stimuli ?? []), JSON.stringify(question.parts ?? []), marking?.answer ?? "", marking?.marking_notes ?? "", marking?.numericalMethod?.finalAnswer ?? "", ...(marking?.numericalMethod?.methodSteps ?? []).map(step => step.step), ...(marking?.allocations ?? []).map(item => item.label), ...(marking?.rubric ?? []).flatMap(item => [item.criterion, item.descriptor]), JSON.stringify(marking?.partMarking ?? [])].join(" ");
    const ownText = normalized(own.map(item => item.text).join(" "));
    for (const match of output.matchAll(/\b(?:textbook\s+)?(?:page|pg\.?|p\.)\s*(\d{1,4})\b/gi)) {
      const page = Number(match[1]);
      if (!own.some(item => item.pageStart <= page && item.pageEnd >= page) && !source!.questionCrops.some(ref => ref.slotId === question.slotId && contract.teacherScanVisualEvidence?.some(crop => crop.cropId === ref.cropId && crop.page === page))) violations.push(`${question.slotId} cites page ${page}, which is not approved for its question`);
    }
    const lowerOutput = normalized(output);
    for (const [otherId, sectionSource] of assigned) {
      if (otherId === question.sectionId) continue;
      for (const item of sectionSource.evidence) {
        const words = normalized(item.text).split(" ").filter(Boolean);
        for (let index = 0; index + 5 <= words.length; index++) {
          const phrase = words.slice(index, index + 5).join(" ");
          if (phrase.length < 24 || ownText.includes(phrase)) continue;
          if (lowerOutput.includes(phrase)) { violations.push(`${question.slotId} repeats text assigned only to another section`); break; }
        }
        if (violations.at(-1)?.includes(`${question.slotId} repeats text`)) break;
      }
    }
    const sectionAssignment = contract.sectionAssignments.find(item => item.sectionId === question.sectionId);
    if (sectionAssignment?.questionSources?.length) {
      const disallowed = (source?.evidence ?? []).filter(item => !own.some(allowed => allowed.chunkId === item.chunkId));
      for (const item of disallowed) {
        const words = normalized(item.text).split(" ").filter(Boolean);
        for (let index = 0; index + 5 <= words.length; index++) {
          const phrase = words.slice(index, index + 5).join(" ");
          if (phrase.length >= 24 && !ownText.includes(phrase) && lowerOutput.includes(phrase)) {
            violations.push(`${question.slotId} repeats text from a page assigned to another question`);
            break;
          }
        }
      }
    }
  }
  return [...new Set(violations)];
}

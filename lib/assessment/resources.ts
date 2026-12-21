import type { QuestionVisual } from "./question-visual.ts";
import type { RichStimulus } from "./rich-content.ts";
import type { VisualSpec } from "./visual-spec.ts";

export type AssessmentResourceRole = "stimulus" | "response_surface" | "external_material";
export type AssessmentResourceScope = "question" | "question_group" | "section" | "paper";
export type AssessmentResourceVisibility = "candidate" | "teacher";
export type CandidateAction = "observe" | "identify" | "label" | "indicate" | "add_arrow" | "add_line" | "complete" | "plot" | "sketch" | "draw" | "construct" | "shade";
export type PrintRequirement = "monochrome_preferred" | "colour_required" | "colour_optional";
export type PlacementAnchor = { kind: "after_stem" } | { kind: "before_subpart" | "after_subpart" | "response_area"; subpartId: string } | { kind: "section_material" | "paper_material" };
export type TextbookVisualResourceEvidence = { textbookId: string; documentId: string; visualRegionId: string; page: number; bounds: { x: number; y: number; width: number; height: number }; sourceType: "embedded_image" | "vector_drawing"; extractionMethod: "pdfjs_operator_list"; caption?: string; hierarchy?: { id: string; name: string; pageStart: number; pageEnd: number } };
/** A server-authorized crop from a teacher-owned Scan to Exam evidence revision. */
export type TeacherScanVisualResourceEvidence = { sessionId:string; evidenceRevision:number; cropId:string; pageId:string; pageVersionId:string; bounds:{x:number;y:number;width:number;height:number}; name:string; instructions?:string };
export type ResourcePayload = { kind: "legacy_visual"; visual: QuestionVisual } | { kind: "rich_stimulus"; stimulus: RichStimulus } | { kind: "textbook_visual_evidence"; evidence: TextbookVisualResourceEvidence } | { kind:"teacher_scan_visual_evidence"; evidence:TeacherScanVisualResourceEvidence } | { kind: "structured_visual"; spec: VisualSpec } | { kind: "future"; grammar: "circuit" | "apparatus" | "biology" | "chemistry" | "map" | "technical" | "flowchart" | "network"; data: Record<string, never> };
export type AssessmentPanel = { id: string; displayLabel?: string; caption?: string; payload: ResourcePayload };
export type AssessmentResource = { id: string; kind: string; role: AssessmentResourceRole; order: number; scope: AssessmentResourceScope; /** Teacher-only resources are omitted from candidate previews and PDFs. */ visibility?: AssessmentResourceVisibility; displayLabel?: string; caption?: string; payload: ResourcePayload; panels?: AssessmentPanel[]; candidateActions?: CandidateAction[]; responseTargets?: string[]; accessibility?: { description?: string; geometryEssential?: boolean; alternateRepresentationMayBeRequired?: boolean }; print?: { requirement?: PrintRequirement }; placement: PlacementAnchor };
export type ResourceReference = { resourceId: string; panelId?: string; responseTarget?: string };
export type AssessmentResourceContract = { resources: AssessmentResource[]; questionReferences: Record<string, ResourceReference[]>; markingReferences: Record<string, ResourceReference[]> };
export type QuestionResourceIntegrityInput = AssessmentResourceContract & { subpartIds?: readonly string[]; accessibleResourceIds?: readonly string[] };
export type ResourceIntegrityResult = { errors: string[]; warnings: string[] };

const validId=(value:string)=>/^[a-z][a-z0-9_-]{0,119}$/i.test(value);
const responseActions=new Set<CandidateAction>(["label","plot","sketch","draw","construct","shade","complete","add_line","add_arrow"]);
const informationalActions=new Set<CandidateAction>(["observe","identify","indicate"]);
const placementKinds=new Set<PlacementAnchor["kind"]>(["after_stem","before_subpart","after_subpart","response_area","section_material","paper_material"]);

function references(value:Record<string,ResourceReference[]>, kind:"question"|"marking", errors:string[], resources:Map<string,AssessmentResource>, accessible:Set<string>, subparts?:Set<string>) {
  for (const [owner, items] of Object.entries(value)) {
    const targets=new Set<string>();
    for (const reference of items) {
      const resource=resources.get(reference.resourceId);
      if (!resource) { errors.push(`${kind} references unavailable resource ${reference.resourceId}`); continue; }
      if (kind === "question" && resource.visibility === "teacher") errors.push(`question references teacher-only resource ${reference.resourceId}`);
      if (!accessible.has(reference.resourceId)) errors.push(`${kind} references inaccessible resource ${reference.resourceId}`);
      if (reference.panelId && !resource.panels?.some(panel=>panel.id===reference.panelId)) errors.push(`${kind} references unavailable panel ${reference.panelId} in ${reference.resourceId}`);
      if (reference.responseTarget !== undefined) {
        if (!validId(reference.responseTarget) || targets.has(reference.responseTarget)) errors.push(`${kind} has duplicate or invalid response target ${reference.responseTarget} for ${owner}`);
        targets.add(reference.responseTarget);
        if (resource.role!=="response_surface") errors.push(`${kind} response target ${reference.responseTarget} is not a response surface`);
        else if (!resource.responseTargets?.includes(reference.responseTarget)) errors.push(`${kind} references unavailable response target ${reference.responseTarget} in ${resource.id}`);
      }
      if (subparts && owner!=="question" && !subparts.has(owner)) errors.push(`${kind} reference owner ${owner} is not a known subpart`);
    }
  }
}

/** Deterministic structural validation for a complete resource set. */
export function validateAssessmentResourceIntegrity(value:QuestionResourceIntegrityInput):ResourceIntegrityResult {
  const errors:string[]=[]; const warnings:string[]=[]; const resources=new Map<string,AssessmentResource>(); const orders=new Set<number>();
  const subparts=value.subpartIds ? new Set(value.subpartIds) : undefined;
  const accessible=new Set(value.accessibleResourceIds ?? value.resources.map(resource=>resource.id));
  for(const resource of value.resources) {
    if(!validId(resource.id)||resources.has(resource.id)) { errors.push(`duplicate or invalid resource ID ${resource.id}`); continue; }
    resources.set(resource.id,resource);
    if(!Number.isInteger(resource.order)||resource.order<0||orders.has(resource.order)) errors.push(`duplicate or invalid resource order ${resource.order} for ${resource.id}`); orders.add(resource.order);
    if(!placementKinds.has(resource.placement?.kind)) { errors.push(`resource ${resource.id} has invalid placement`); continue; }
    const placement=resource.placement;
    if((placement.kind==="before_subpart"||placement.kind==="after_subpart"||placement.kind==="response_area")&&(!validId(placement.subpartId)||(subparts&&!subparts.has(placement.subpartId)))) errors.push(`resource ${resource.id} placement references unavailable subpart ${placement.subpartId}`);
    if((placement.kind==="section_material"&&resource.scope!=="section")||(placement.kind==="paper_material"&&resource.scope!=="paper")) errors.push(`resource ${resource.id} placement is incompatible with scope ${resource.scope}`);
    const panels=new Set<string>(); for(const panel of resource.panels??[]){if(!validId(panel.id)||panels.has(panel.id))errors.push(`duplicate or invalid panel ID ${panel.id} in ${resource.id}`);panels.add(panel.id);}
    const targets=new Set<string>(); for(const target of resource.responseTargets??[]){if(!validId(target)||targets.has(target))errors.push(`duplicate or invalid response target ${target} in ${resource.id}`);targets.add(target);}
    const actions=resource.candidateActions??[];
    if(resource.role==="response_surface") {
      if(!actions.length) errors.push(`response surface ${resource.id} needs a candidate action`);
      if(actions.some(action=>!responseActions.has(action))) errors.push(`response surface ${resource.id} has an unsupported candidate action`);
      if(actions.includes("plot")&&!((resource.payload.kind==="rich_stimulus"&&resource.payload.stimulus.type==="graph")||resource.kind.toLowerCase().includes("graph")||resource.kind.toLowerCase().includes("grid"))) errors.push(`plot response surface ${resource.id} needs a graph or grid target`);
      if(actions.includes("label")&&!((resource.panels?.length??0)>0||resource.payload.kind==="legacy_visual"||resource.payload.kind==="rich_stimulus"&&["diagram","graph"].includes(resource.payload.stimulus.type))) errors.push(`label response surface ${resource.id} needs an annotatable target`);
    } else if(actions.some(action=>responseActions.has(action))) errors.push(`${resource.role} resource ${resource.id} cannot claim candidate modification actions`);
    else if(resource.role==="external_material"&&actions.length) errors.push(`external material ${resource.id} cannot claim candidate actions`);
    else if(resource.role==="stimulus"&&actions.some(action=>!informationalActions.has(action))) errors.push(`stimulus resource ${resource.id} has invalid candidate action`);
    if(resource.scope==="question"&&placement.kind!=="after_stem"&&!subparts) warnings.push(`resource ${resource.id} placement will be deferred until subpart structure is available`);
  }
  references(value.questionReferences,"question",errors,resources,accessible,subparts); references(value.markingReferences,"marking",errors,resources,accessible,subparts);
  return {errors:[...new Set(errors)],warnings:[...new Set(warnings)]};
}
export function validateAssessmentResources(value:AssessmentResourceContract):string[] { return validateAssessmentResourceIntegrity(value).errors; }
export function normalizeLegacyResources(question:{visual?:QuestionVisual|null;stimuli?:RichStimulus[]}, scope:AssessmentResourceScope="question"): AssessmentResourceContract { const resources:AssessmentResource[]=[];for(const [index,stimulus] of (question.stimuli??[]).entries())resources.push({id:`legacy-stimulus-${index+1}`,kind:stimulus.type,role:"stimulus",order:index,scope,payload:{kind:"rich_stimulus",stimulus},placement:{kind:"after_stem"}});if(question.visual)resources.push({id:"legacy-visual",kind:question.visual.type,role:"stimulus",order:resources.length,scope,payload:{kind:"legacy_visual",visual:question.visual},placement:{kind:"after_stem"}});return {resources,questionReferences:{},markingReferences:{}}; }
export function canonicalResourcesForQuestion(question:{resources?:AssessmentResource[];resourceReferences?:ResourceReference[];markingResourceReferences?:ResourceReference[];visual?:QuestionVisual|null;stimuli?:RichStimulus[]}):AssessmentResourceContract { return question.resources ? {resources:question.resources,questionReferences:{question:question.resourceReferences??[]},markingReferences:{question:question.markingResourceReferences??[]}} : normalizeLegacyResources(question); }
export function validateQuestionResourceIntegrity(question:{resources?:AssessmentResource[];resourceReferences?:ResourceReference[];markingResourceReferences?:ResourceReference[];visual?:QuestionVisual|null;stimuli?:RichStimulus[];parts?:readonly import("./question-hierarchy.ts").QuestionPartContent[];resourceSubpartIds?:readonly string[];accessibleResourceIds?:readonly string[]}):ResourceIntegrityResult {
  const ids:string[]=[];
  const visit=(parts:readonly import("./question-hierarchy.ts").QuestionPartContent[])=>{for(const part of parts){ids.push(part.id);if(part.children?.length)visit(part.children);}};
  if(question.parts?.length)visit(question.parts);
  const subpartIds=question.parts?.length?ids:question.resourceSubpartIds;
  const result=validateAssessmentResourceIntegrity({...canonicalResourcesForQuestion(question),subpartIds,accessibleResourceIds:question.accessibleResourceIds});
  if(question.parts?.length&&question.resourceSubpartIds&&question.resourceSubpartIds.some(id=>!ids.includes(id))) result.errors.push("resource subpart IDs do not match canonical question parts");
  return result;
}

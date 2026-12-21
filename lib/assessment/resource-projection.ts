import {
  canonicalResourcesForQuestion,
  type AssessmentPanel,
  type AssessmentResource,
  type AssessmentResourceVisibility,
  type ResourcePayload,
  type ResourceReference,
} from "./resources.ts";
import type { QuestionVisual } from "./question-visual.ts";
import type { RichStimulus } from "./rich-content.ts";

export type ResourceRenderQuestion = {
  resources?: AssessmentResource[];
  resourceReferences?: ResourceReference[];
  markingResourceReferences?: ResourceReference[];
  visual?: QuestionVisual | null;
  stimuli?: RichStimulus[];
};

export type ResourceRenderEntry = {
  resourceId: string;
  panelId?: string;
  order: number;
  placement: AssessmentResource["placement"];
  scope: AssessmentResource["scope"];
  role: AssessmentResource["role"];
  visibility: AssessmentResourceVisibility;
  displayLabel?: string;
  caption?: string;
  payload: ResourcePayload;
  candidateActions?: AssessmentResource["candidateActions"];
};

export type ResourceRenderLocation = "all" | "parent" | { subpartId: string; kind: "before_subpart" | "after_subpart" | "response_area" };
export function resourceEntriesAtLocation(entries: readonly ResourceRenderEntry[], location: ResourceRenderLocation): ResourceRenderEntry[] {
  if (location === "all") return [...entries];
  if (location === "parent") return entries.filter(entry => !["before_subpart", "after_subpart", "response_area"].includes(entry.placement.kind));
  return entries.filter(entry => entry.placement.kind === location.kind && entry.placement.subpartId === location.subpartId);
}

function panelEntry(resource: AssessmentResource, panel: AssessmentPanel, index: number): ResourceRenderEntry {
  return { resourceId: resource.id, panelId: panel.id, order: resource.order * 1_000 + index, placement: resource.placement, scope: resource.scope, role: resource.role, visibility: resource.visibility ?? "candidate", displayLabel: panel.displayLabel ?? resource.displayLabel, caption: panel.caption ?? resource.caption, payload: panel.payload, candidateActions: resource.candidateActions };
}

/** Shared canonical read projection for browser and PDF renderers. */
export function resourceRenderEntries(question: ResourceRenderQuestion, audience: AssessmentResourceVisibility = "candidate"): ResourceRenderEntry[] {
  const contract = canonicalResourcesForQuestion(question);
  return [...contract.resources].filter((resource) => audience === "teacher" || resource.visibility !== "teacher").sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)).flatMap((resource) => {
    const resourceEntry: ResourceRenderEntry = { resourceId: resource.id, order: resource.order * 1_000, placement: resource.placement, scope: resource.scope, role: resource.role, visibility: resource.visibility ?? "candidate", displayLabel: resource.displayLabel, caption: resource.caption, payload: resource.payload, candidateActions: resource.candidateActions };
    return [resourceEntry, ...(resource.panels ?? []).map((panel, index) => panelEntry(resource, panel, index + 1))];
  });
}

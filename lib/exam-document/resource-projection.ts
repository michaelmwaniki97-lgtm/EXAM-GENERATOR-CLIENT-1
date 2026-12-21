import { resourceRenderEntries, type ResourceRenderEntry } from "../assessment/resource-projection.ts";
import type { AssessmentResourceVisibility } from "../assessment/resources.ts";
import type { ExamQuestion } from "../ai/generation-core.ts";

/** PDF-specific entrypoint; delegates to the shared canonical projection. */
export function pdfResourceEntriesForQuestion(question: ExamQuestion, audience: AssessmentResourceVisibility = "teacher"): ResourceRenderEntry[] {
  return resourceRenderEntries(question, audience);
}

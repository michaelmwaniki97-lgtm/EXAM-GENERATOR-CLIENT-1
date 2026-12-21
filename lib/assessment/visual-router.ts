import type { RetrievedTextbookVisualEvidence } from "../textbooks/visual-evidence-retrieval-core.ts";
import type { VisualSpec } from "./visual-spec.ts";

export type VisualProductionRequest = { source: "retrieved" | "rendered" | "generated"; retrieved?: RetrievedTextbookVisualEvidence; spec?: VisualSpec };
export type VisualProductionResult = { route: "REUSE"; visual: RetrievedTextbookVisualEvidence } | { route: "RENDER"; spec: VisualSpec } | { route: "GENERATE_UNSUPPORTED" };
/** Explicit routing boundary: precise visuals never silently fall back to generative imagery. */
export function routeVisualProduction(request: VisualProductionRequest): VisualProductionResult {
  if (request.source === "retrieved" && request.retrieved) return { route: "REUSE", visual: request.retrieved };
  if (request.source === "rendered" && request.spec) return { route: "RENDER", spec: request.spec };
  return { route: "GENERATE_UNSUPPORTED" };
}

/**
 * Paper-level literature rules are intentionally separate from KICD work
 * prescriptions. A work can be prescribed without being valid for a paper.
 * No rule is activated until both sources establish category/count/choice.
 */
export type LiteratureComponentRule = {
  componentCode: string;
  status: "VERIFIED" | "INCOMPLETE";
  requiredWorks: { minimum: number; maximum: number; categories: readonly string[] };
  requiresAuthorisedTextEvidence: boolean;
  sourceReference: string;
};

// Existing KJSEA profiles identify literary sections but do not establish a
// prescribed-work selection rule. Do not infer one from a section title.
const RULES: readonly LiteratureComponentRule[] = [];

export function literatureComponentRule(componentCode: string | null): LiteratureComponentRule | null {
  if (!componentCode) return null;
  return RULES.find((rule) => rule.componentCode === componentCode) ?? null;
}

export function requiresPrescribedTextSelection(componentCode: string | null): boolean {
  return literatureComponentRule(componentCode)?.status === "VERIFIED";
}

export function validateLiteratureSelection(componentCode: string | null, selectedCount: number): string | null {
  const rule = literatureComponentRule(componentCode);
  if (!selectedCount) return rule?.status === "VERIFIED" && rule.requiredWorks.minimum > 0 ? "This verified paper requires a prescribed work selection." : null;
  if (!rule || rule.status !== "VERIFIED") return "This component has no verified prescribed-work rule; it cannot use a prescribed work selection.";
  if (selectedCount < rule.requiredWorks.minimum || selectedCount > rule.requiredWorks.maximum) return "The number of selected prescribed works is not valid for this paper.";
  return null;
}

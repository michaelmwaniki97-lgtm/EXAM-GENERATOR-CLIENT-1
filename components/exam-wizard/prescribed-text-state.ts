import { eligiblePrescribedTexts, type PrescribedTextContext, type PrescribedTextRecord } from "@/lib/prescribed-texts/registry";
import { requiresPrescribedTextSelection, literatureComponentRule } from "@/lib/prescribed-texts/component-rules";

export function prescribedTextSelectorState(context: PrescribedTextContext, works: readonly PrescribedTextRecord[], loading: boolean, failed: boolean) {
  const rule = literatureComponentRule(context.componentCode);
  if (!requiresPrescribedTextSelection(context.componentCode)) return { visible:false as const, reason:"unsupported" as const, works:[] as PrescribedTextRecord[] };
  if (failed) return { visible:true as const, reason:"failed" as const, works:[] as PrescribedTextRecord[] };
  if (loading) return { visible:true as const, reason:"loading" as const, works:[] as PrescribedTextRecord[] };
  const eligible = eligiblePrescribedTexts(works, context);
  return { visible:true as const, reason: eligible.length ? "ready" as const : "empty" as const, works:eligible, rule };
}

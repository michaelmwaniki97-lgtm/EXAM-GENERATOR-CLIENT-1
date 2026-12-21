"use server";
import { listEligiblePrescribedTexts } from "@/lib/prescribed-texts/server";
import type { PrescribedTextContext } from "@/lib/prescribed-texts/registry";

export async function listEligiblePrescribedWorks(context: PrescribedTextContext) {
  return listEligiblePrescribedTexts(context);
}

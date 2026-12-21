"use server";
import { revalidatePath } from "next/cache";
import { saveSchoolBranding } from "@/lib/school-branding/server";

export type BrandingActionState = { ok: boolean; message: string } | undefined;
export async function saveBranding(_previous: BrandingActionState, form: FormData): Promise<BrandingActionState> {
  try {
    const badge = form.get("badge");
    await saveSchoolBranding({ schoolName: form.get("schoolName"), motto: form.get("motto"), address: form.get("address"), contactDetails: form.get("contactDetails"), badge: badge instanceof File && badge.size ? badge : null, removeBadge: form.get("removeBadge") === "on" });
    revalidatePath("/teacher/branding"); return { ok: true, message: "School branding saved for future exams." };
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Could not save school branding." }; }
}

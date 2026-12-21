import "server-only";
import { createAdminClient } from "../supabase/admin.ts";

export type SupabaseBrandingRow = { school_name: string; motto: string | null; address: string | null; contact_details: string | null; badge_id: string | null; badge_mime: "image/png" | "image/jpeg" | null };

export async function readSupabaseBranding(teacherId: string): Promise<SupabaseBrandingRow | null> {
  const { data, error } = await createAdminClient().from("teacher_branding").select("school_name,motto,address,contact_details,badge_id,badge_mime").eq("teacher_id", teacherId).maybeSingle();
  if (error) throw new Error("Could not load school branding.");
  return data as SupabaseBrandingRow | null;
}

export async function writeSupabaseBranding(teacherId: string, row: SupabaseBrandingRow): Promise<void> {
  const { error } = await createAdminClient().from("teacher_branding").upsert({ teacher_id: teacherId, ...row });
  if (error) throw new Error("Could not save school branding.");
}

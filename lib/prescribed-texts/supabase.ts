import "server-only";
import { createClient } from "../supabase/server.ts";
import type { PrescribedTextRecord } from "./registry.ts";
import type { PrescribedTextComponentApplicability } from "./applicability.ts";

export type PrescribedTextDbRow = { id:string; registry_version:string; education_system:"CBC"|"8-4-4"; subject_id:string; grade_id:string; effective_from_year:number; effective_to_year:number|null; official_title:string; official_author:string|null; literary_category:PrescribedTextRecord["literaryCategory"]; component_code:string|null; verification_status:PrescribedTextRecord["verificationStatus"]; lifecycle_status:PrescribedTextRecord["lifecycleStatus"]; official_source_reference:string|null; official_source_url:string|null };

export async function readSupabasePrescribedTexts(): Promise<PrescribedTextDbRow[]> {
  const { data, error } = await (await createClient()).from("prescribed_text_registry").select("id,registry_version,education_system,subject_id,grade_id,effective_from_year,effective_to_year,official_title,official_author,literary_category,component_code,verification_status,lifecycle_status,official_source_reference,official_source_url").eq("lifecycle_status","active").eq("verification_status","verified_official");
  if (error) throw new Error("Could not load prescribed works.");
  return (data ?? []) as PrescribedTextDbRow[];
}

export async function readSupabasePrescribedApplicability(): Promise<PrescribedTextComponentApplicability[]> {
  const { data, error } = await (await createClient()).from("prescribed_text_component_applicability").select("prescribed_text_id,mapping_version,component_code,effective_from_year,effective_to_year,verification_status,lifecycle_status,official_source_reference").eq("lifecycle_status","active").eq("verification_status","verified_official");
  if (error) throw new Error("Could not load prescribed-work applicability.");
  return (data ?? []).map((r) => ({ prescribedTextId:r.prescribed_text_id, mappingVersion:r.mapping_version, componentCode:r.component_code, effectiveFromYear:r.effective_from_year, effectiveToYear:r.effective_to_year, verificationStatus:r.verification_status, lifecycleStatus:r.lifecycle_status, sourceReference:r.official_source_reference })) as PrescribedTextComponentApplicability[];
}

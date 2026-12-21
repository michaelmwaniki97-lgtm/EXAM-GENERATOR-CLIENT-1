import "server-only";
import { getCurrentAuthUser, requireSupabaseAuthForSupabaseDataApi } from "../auth-backend/index.ts";
import { getDatabaseBackendName } from "../db/config.ts";
import { queryRows, withAuthenticatedTransaction } from "../db/postgres-client.ts";
import { readSupabasePrescribedTexts, readSupabasePrescribedApplicability, type PrescribedTextDbRow } from "./supabase.ts";
import { eligiblePrescribedTexts, type PrescribedTextContext, type PrescribedTextRecord } from "./registry.ts";
import { isApplicableToComponent, type PrescribedTextComponentApplicability } from "./applicability.ts";

type DbRow = PrescribedTextDbRow;
const map = (r: DbRow): PrescribedTextRecord => ({ id:r.id, registryVersion:r.registry_version, educationSystem:r.education_system, subjectId:r.subject_id, gradeId:r.grade_id, effectiveFromYear:r.effective_from_year, effectiveToYear:r.effective_to_year, officialTitle:r.official_title, officialAuthor:r.official_author, literaryCategory:r.literary_category, componentCode:r.component_code, verificationStatus:r.verification_status, lifecycleStatus:r.lifecycle_status, officialSourceReference:r.official_source_reference, officialSourceUrl:r.official_source_url });

/** Reads metadata only; a prescribed work never supplies or authorizes its text. */
export async function listEligiblePrescribedTexts(context: PrescribedTextContext): Promise<PrescribedTextRecord[]> {
  return (await resolveEligiblePrescribedTexts(context)).map((entry) => entry.work);
}
export type EligiblePrescribedText = { work: PrescribedTextRecord; applicability: PrescribedTextComponentApplicability };
export async function resolveEligiblePrescribedTexts(context: PrescribedTextContext): Promise<EligiblePrescribedText[]> {
  const user = await getCurrentAuthUser(); if (!user) throw new Error("Authentication required.");
  let rows: DbRow[];
  let mappings: PrescribedTextComponentApplicability[] = [];
  if (getDatabaseBackendName() === "postgres") {
    const result = await withAuthenticatedTransaction(user.id, async (client) => ({ rows: await queryRows<DbRow>(client, "select id,registry_version,education_system,subject_id,grade_id,effective_from_year,effective_to_year,official_title,official_author,literary_category,component_code,verification_status,lifecycle_status,official_source_reference,official_source_url from public.prescribed_text_registry where lifecycle_status='active' and verification_status='verified_official'", []), mappings: await queryRows<PrescribedTextComponentApplicability>(client, "select id, prescribed_text_id as \"prescribedTextId\", mapping_version as \"mappingVersion\", component_code as \"componentCode\", effective_from_year as \"effectiveFromYear\", effective_to_year as \"effectiveToYear\", verification_status as \"verificationStatus\", lifecycle_status as \"lifecycleStatus\", official_source_reference as \"sourceReference\" from public.prescribed_text_component_applicability where lifecycle_status='active' and verification_status='verified_official'", []) }));
    rows = result.rows; mappings = result.mappings;
  }
  else { requireSupabaseAuthForSupabaseDataApi(getDatabaseBackendName()); rows = await readSupabasePrescribedTexts(); mappings = await readSupabasePrescribedApplicability(); }
  const applicable = mappings.filter((mapping) => isApplicableToComponent(mapping, context.componentCode, context.year));
  const byWork = new Map(applicable.map((mapping) => [mapping.prescribedTextId, mapping]));
  return eligiblePrescribedTexts(rows.map(map), context).flatMap((work) => { const applicability = byWork.get(work.id); return applicability ? [{ work, applicability }] : []; });
}

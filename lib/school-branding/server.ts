import "server-only";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { getCurrentIdentityContext } from "../identity-read/index.ts";
import { withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client.ts";
import { getDatabaseBackendName } from "../db/config.ts";
import { readSupabaseBranding, writeSupabaseBranding, type SupabaseBrandingRow } from "./supabase.ts";
import { MAX_BADGE_DIMENSION, cleanBrandingLine, newBadgeId, type SchoolBrandingSnapshot, validateBadge } from "./core.ts";
import { deleteBadge, putBadge, readBadge } from "./storage.ts";

type BrandingRow = SupabaseBrandingRow;

async function teacherContext() {
  const identity = await getCurrentIdentityContext();
  if (!identity || await identity.repository.resolveRole() !== "teacher") throw new Error("Teacher access is required.");
  const teacher = await identity.repository.getTeacherIdentity();
  if (!teacher) throw new Error("Teacher profile is required.");
  return { userId: identity.user.id, teacherId: teacher.id };
}
async function brandingRow(userId: string, teacherId: string): Promise<BrandingRow | null> {
  if (getDatabaseBackendName() === "postgres") return withAuthenticatedTransaction(userId, async client => (await client.query<BrandingRow>("select school_name, motto, address, contact_details, badge_id, badge_mime from public.teacher_branding where teacher_id=$1::uuid", [teacherId])).rows[0] ?? null);
  return readSupabaseBranding(teacherId);
}
export async function getCurrentSchoolBranding() { const context = await teacherContext(); return { context, branding: await brandingRow(context.userId, context.teacherId) }; }
export async function snapshotSchoolBranding(teacherId: string, enabled: boolean): Promise<SchoolBrandingSnapshot | null> {
  if (!enabled) return { version: 1, enabled: false, schoolName: "", motto: null, address: null, contactDetails: null, badgeId: null, badgeMime: null };
  const row = getDatabaseBackendName() === "postgres"
    ? await withTrustedTransaction(async client => (await client.query<BrandingRow>("select school_name, motto, address, contact_details, badge_id, badge_mime from public.teacher_branding where teacher_id=$1::uuid", [teacherId])).rows[0] ?? null)
    : await readSupabaseBranding(teacherId);
  if (!row?.school_name.trim()) return null;
  return { version: 1, enabled: true, schoolName: row.school_name, motto: row.motto, address: row.address, contactDetails: row.contact_details, badgeId: row.badge_id, badgeMime: row.badge_mime };
}
export async function badgeDataUri(teacherId: string, badgeId: string | null, mime: "image/png" | "image/jpeg" | null): Promise<string | null> {
  if (!badgeId || !mime) return null;
  const bytes = await readBadge(teacherId, badgeId); return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}
export async function saveSchoolBranding(input: { schoolName: unknown; motto: unknown; address: unknown; contactDetails: unknown; badge: File | null; removeBadge: boolean }) {
  const { userId, teacherId } = await teacherContext();
  const schoolName = cleanBrandingLine(input.schoolName, 160); if (!schoolName) throw new Error("Enter a school name of up to 160 characters.");
  const motto = cleanBrandingLine(input.motto, 180), address = cleanBrandingLine(input.address, 300), contactDetails = cleanBrandingLine(input.contactDetails, 300);
  const existing = await brandingRow(userId, teacherId);
  let badgeId = input.removeBadge ? null : existing?.badge_id ?? null; let badgeMime: "image/png" | "image/jpeg" | null = input.removeBadge ? null : existing?.badge_mime ?? null; let replacement: Uint8Array | null = null;
  if (input.badge && input.badge.size) {
    const bytes = new Uint8Array(await input.badge.arrayBuffer()); validateBadge(bytes);
    const image = await loadImage(bytes); if (!image.width || !image.height || image.width > MAX_BADGE_DIMENSION || image.height > MAX_BADGE_DIMENSION) throw new Error("Badge dimensions must not exceed 3000 × 3000 pixels.");
    const canvas = createCanvas(image.width, image.height); canvas.getContext("2d").drawImage(image, 0, 0); replacement = new Uint8Array(canvas.toBuffer("image/png")); if (replacement.length > 2_000_000) throw new Error("Badge is too detailed after safe normalization.");
    badgeId = newBadgeId(); badgeMime = "image/png";
  }
  if (replacement && badgeId) await putBadge(teacherId, badgeId, replacement);
  try {
    if (getDatabaseBackendName() === "postgres") await withTrustedTransaction(client => client.query(`insert into public.teacher_branding (teacher_id,school_name,motto,address,contact_details,badge_id,badge_mime,updated_at) values ($1::uuid,$2,$3,$4,$5,$6::uuid,$7,now()) on conflict (teacher_id) do update set school_name=excluded.school_name,motto=excluded.motto,address=excluded.address,contact_details=excluded.contact_details,badge_id=excluded.badge_id,badge_mime=excluded.badge_mime,updated_at=now()`, [teacherId, schoolName, motto, address, contactDetails, badgeId, badgeMime]));
    else await writeSupabaseBranding(teacherId, { school_name: schoolName, motto, address, contact_details: contactDetails, badge_id: badgeId, badge_mime: badgeMime });
  } catch (error) { if (replacement && badgeId) await deleteBadge(teacherId, badgeId).catch(() => undefined); throw error; }
  // Never delete a previous badge here. Persisted exam snapshots reference the
  // opaque badge ID and must remain renderable after a teacher changes or
  // removes their current branding. Retention cleanup, if ever introduced,
  // must first prove no historical exam snapshot references the blob.
}

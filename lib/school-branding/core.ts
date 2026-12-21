import { randomUUID } from "node:crypto";

export const MAX_BADGE_BYTES = 900_000;
export const MAX_BADGE_DIMENSION = 3_000;

export type SchoolBrandingSnapshot = Readonly<{
  version: 1;
  enabled: boolean;
  schoolName: string;
  motto: string | null;
  address: string | null;
  contactDetails: string | null;
  badgeId: string | null;
  badgeMime: "image/png" | "image/jpeg" | null;
}>;

export function cleanBrandingLine(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return clean && clean.length <= limit ? clean : null;
}

export function validateBadge(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" {
  if (!bytes.length || bytes.length > MAX_BADGE_BYTES) throw new Error("Badge must be a PNG, JPEG, or WebP image smaller than 900 KB.");
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  throw new Error("Badge must be a valid PNG, JPEG, or WebP image.");
}

export function newBadgeId(): string { return randomUUID(); }

export function parseSchoolBrandingSnapshot(value: unknown): SchoolBrandingSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.version !== 1 || typeof v.enabled !== "boolean" || typeof v.schoolName !== "string" || v.schoolName.length > 160) return null;
  const nullable = (item: unknown, limit: number) => item === null || (typeof item === "string" && item.length <= limit);
  if (!nullable(v.motto, 180) || !nullable(v.address, 300) || !nullable(v.contactDetails, 300) || !nullable(v.badgeId, 36) || !(v.badgeMime === null || v.badgeMime === "image/png" || v.badgeMime === "image/jpeg")) return null;
  return v as SchoolBrandingSnapshot;
}

import "server-only";
import path from "node:path";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { UUID_PATTERN } from "../admin/validation.ts";
import { MAX_BADGE_BYTES } from "./core.ts";

function root() {
  const value = process.env.SCHOOL_BRANDING_STORAGE_ROOT?.trim() || (process.env.NODE_ENV === "development" ? path.resolve(process.cwd(), ".local", "private-school-branding") : "");
  if (!value || !path.isAbsolute(value)) throw new Error("Private school-branding storage is not configured.");
  const resolved = path.resolve(/* turbopackIgnore: true */ value);
  if (resolved === path.parse(resolved).root || resolved === path.resolve("public")) throw new Error("School badges require private storage.");
  return resolved;
}
function file(teacherId: string, badgeId: string) {
  if (!UUID_PATTERN.test(teacherId) || !UUID_PATTERN.test(badgeId)) throw new Error("Invalid badge identity.");
  const base = root(); const target = path.resolve(base, "school-branding", teacherId, `${badgeId}.png`);
  if (!target.startsWith(`${base}${path.sep}`)) throw new Error("Invalid badge path.");
  return target;
}
export async function putBadge(teacherId: string, badgeId: string, bytes: Uint8Array) { if (!bytes.length || bytes.length > MAX_BADGE_BYTES) throw new Error("Invalid badge."); const target = file(teacherId, badgeId); await mkdir(path.dirname(target), { recursive: true, mode: 0o700 }); await writeFile(target, bytes, { flag: "wx", mode: 0o600 }); }
export async function readBadge(teacherId: string, badgeId: string) { const bytes = new Uint8Array(await readFile(file(teacherId, badgeId))); if (!bytes.length || bytes.length > MAX_BADGE_BYTES) throw new Error("Invalid badge."); return bytes; }
export async function deleteBadge(teacherId: string, badgeId: string) { await rm(file(teacherId, badgeId), { force: true }); }

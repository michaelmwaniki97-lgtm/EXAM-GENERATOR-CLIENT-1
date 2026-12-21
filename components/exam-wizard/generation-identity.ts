import { UUID_PATTERN } from "../../lib/admin/validation.ts";
export function generationStorageKey(teacherId: string, draftId?: string) {
  return `client1-generation-${teacherId}-${draftId ?? "unsaved"}`;
}
export function recoverGeneration(raw: string | null): { id: string; plan: string } | null {
  try {
    const saved = JSON.parse(raw ?? "null");
    return saved && UUID_PATTERN.test(saved.id) && typeof saved.plan === "string" && typeof JSON.parse(saved.plan) === "object" ? saved : null;
  } catch { return null; }
}
export function generationIdentity(raw: string | null, plan: string, newId: () => string) {
  const saved = recoverGeneration(raw);
  return { id: saved?.plan === plan ? saved.id : newId(), plan };
}

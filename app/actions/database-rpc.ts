"use server";

import { UUID_PATTERN } from "@/lib/admin/validation";
import { listGroundedTextbooks } from "@/lib/grounding/server";
import { isMissingOptionalTextbookSchema } from "@/lib/db/optional-textbook-schema";

export async function listReadyTextbooks(subjectId: string, gradeId: string) {
  if (!UUID_PATTERN.test(subjectId) || !UUID_PATTERN.test(gradeId)) throw new Error("Invalid textbook selection.");
  try {
    return await listGroundedTextbooks(subjectId, gradeId);
  } catch (error) {
    if (isMissingOptionalTextbookSchema(error)) return [];
    throw error;
  }
}

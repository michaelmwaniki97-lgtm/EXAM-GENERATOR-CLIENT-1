"use server";

import { checkTextbookPageReadiness } from "@/lib/grounding/server";

export async function checkSelectedTextbookPages(input: { textbookId: string; gradeId: string; subjectId: string; pages: number[]; bookTopicIds?: string[] }) {
  return checkTextbookPageReadiness(input);
}

import { isSafeEducationalText } from "./rich-content.ts";

export function validateTeacherPracticalTask(input: {
  teacherCustomized: boolean;
  practical: boolean;
  reviewedScan: boolean;
  candidateTask: string | undefined;
}): string | null {
  if (!input.teacherCustomized || !input.practical || input.reviewedScan) return null;
  const task = input.candidateTask?.trim() ?? "";
  if (task.length < 30) return "Teacher-Customized practical papers require a concrete candidate-facing task specification or reviewed scan evidence before generation.";
  if (!isSafeEducationalText(task, 2_000)) return "The candidate-facing practical task must be safe plain text of at most 2,000 characters.";
  if (!/(observe|measure|record|investigat|experiment|apparatus|specimen|table|data|diagram|draw|construct|prepare|compare|heat|mix|test|label|determine)/i.test(task)) {
    return "Teacher-Customized practical papers require a concrete candidate-facing task specification or reviewed scan evidence before generation.";
  }
  return null;
}

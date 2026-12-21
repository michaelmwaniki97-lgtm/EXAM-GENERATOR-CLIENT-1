export type BankListingFilters = { grade?: string; subject?: string; topic?: string; family?: string; difficulty?: string; cognitive?: string; marks?: string; status?: string; textbook?: string; visual?: string; q?: string };
export function normalizeBankFilters(input: BankListingFilters) {
  const text = (value?: string) => value?.trim().slice(0, 120) ?? "";
  const marks = Number(input.marks);
  return { grade:text(input.grade), subject:text(input.subject), topic:text(input.topic), family:text(input.family), difficulty:text(input.difficulty), cognitive:text(input.cognitive), status:text(input.status), textbook:text(input.textbook), q:text(input.q), visual:input.visual === "1", marks:Number.isInteger(marks) && marks > 0 && marks <= 1000 ? marks : null };
}

export function ownedBankRow<T extends { teacher_id: string }>(row: T | undefined, teacherId: string): T | null {
  return row?.teacher_id === teacherId ? row : null;
}

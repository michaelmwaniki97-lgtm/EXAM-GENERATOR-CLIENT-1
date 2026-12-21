export function assertOwnedConfirmedScanRevision(
  row: { teacher_id: string; revision: number; reviewed_revision: number | null; status: string } | undefined,
  teacherId: string,
  requestedRevision: number,
): void {
  if (!row || row.teacher_id !== teacherId || row.status !== "reviewed" || row.reviewed_revision !== requestedRevision || row.revision !== requestedRevision) {
    throw new Error("Confirmed scan evidence is unavailable, changed, or does not belong to this teacher. Reopen the scan and confirm its current revision.");
  }
}

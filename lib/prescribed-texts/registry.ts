export type LiteraryCategory = "novel" | "play" | "poetry" | "short_stories" | "other";
export type PrescribedTextVerification = "verified_official" | "unverified" | "pending_verification";
export type PrescribedTextLifecycle = "active" | "historical" | "pending_verification" | "retired";

/** Public metadata only. A registry match never authorises copyrighted text retrieval. */
export type PrescribedTextRecord = {
  id: string; registryVersion: string; educationSystem: "CBC" | "8-4-4";
  subjectId: string; gradeId: string; effectiveFromYear: number; effectiveToYear: number | null;
  officialTitle: string; officialAuthor: string | null; literaryCategory: LiteraryCategory;
  componentCode: string | null; verificationStatus: PrescribedTextVerification;
  lifecycleStatus: PrescribedTextLifecycle; officialSourceReference: string | null; officialSourceUrl: string | null;
};

export type PrescribedTextContext = Pick<PrescribedTextRecord, "educationSystem" | "subjectId" | "gradeId"> & { year: number; componentCode: string | null };

export function eligiblePrescribedTexts(rows: readonly PrescribedTextRecord[], context: PrescribedTextContext): PrescribedTextRecord[] {
  return rows.filter((row) => row.lifecycleStatus === "active" && row.verificationStatus === "verified_official" &&
    row.educationSystem === context.educationSystem && row.subjectId === context.subjectId && row.gradeId === context.gradeId &&
    row.effectiveFromYear <= context.year && (row.effectiveToYear === null || context.year <= row.effectiveToYear) &&
    // Component eligibility is deliberately resolved only by the separately
    // versioned KNEC applicability mapping, never this legacy field.
    true);
}

/** Server callers must use this before recording a selected work in provenance. */
export function validatePrescribedTextSelection(rows: readonly PrescribedTextRecord[], selectedId: string | undefined, context: PrescribedTextContext): PrescribedTextRecord | null {
  if (!selectedId) return null;
  return eligiblePrescribedTexts(rows, context).find((row) => row.id === selectedId) ?? null;
}

export function prescribedTextProvenance(row: PrescribedTextRecord) {
  return { prescribedTextId: row.id, registryVersion: row.registryVersion, title: row.officialTitle, author: row.officialAuthor, category: row.literaryCategory, componentCode: row.componentCode, sourceReference: row.officialSourceReference, verificationStatus: row.verificationStatus } as const;
}

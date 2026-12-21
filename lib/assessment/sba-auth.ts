import "server-only";

import { getCurrentIdentityContext } from "../identity-read";
import { getDatabaseBackendName } from "../db/config";
import { badgeDataUri, snapshotSchoolBranding } from "../school-branding/server";
import type { CompetencyPdfBranding } from "./competency-pdf";

export async function schoolSbaOwner() {
  if (getDatabaseBackendName() !== "postgres")
    throw new Error("School-based assessment requires the PostgreSQL school data store.");
  const identity = await getCurrentIdentityContext();
  if (!identity || await identity.repository.resolveRole() !== "teacher")
    throw new Error("Teacher access is required.");
  const teacher = await identity.repository.getTeacherIdentity();
  if (!teacher) throw new Error("Teacher access is required.");
  return { userId: identity.user.id, teacherId: teacher.id };
}

export async function schoolSbaPdfBranding(teacherId: string): Promise<CompetencyPdfBranding> {
  const snapshot = await snapshotSchoolBranding(teacherId, true);
  return { snapshot, badgeDataUri: snapshot?.badgeId
    ? await badgeDataUri(teacherId, snapshot.badgeId, snapshot.badgeMime).catch(() => null)
    : null };
}

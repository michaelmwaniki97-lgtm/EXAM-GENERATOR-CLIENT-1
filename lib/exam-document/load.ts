import "server-only";
import { getCurrentUser } from "../auth/session";
import { getExamDocumentReadContext } from "../exam-read";
import { buildExamDocument, INCOMPLETE_STORED_MARKING_MESSAGE, type ExamDocumentKind } from "./model";
import { getExamDownloadEntitlement } from "../payments/server";
import { INVALID_STORED_CONTENT_MESSAGE } from "../exam-editor/core";
import { parseSchoolBrandingSnapshot } from "../school-branding/core";
import { badgeDataUri } from "../school-branding/server";
import { cropAuthorizedTextbookVisual } from "../textbooks/visual-crop";
import { loadAuthorizedScanCrop } from "../scan-to-exam/visual-assets";
import { hydrateExamVisualImages, ExamVisualUnavailableError } from "./visual-assets";

export class ExamDocumentAccessError extends Error { constructor(public status: 401 | 402 | 403 | 404 | 422, message: string) { super(message); } }

export async function loadCanonicalExamDocument(id: string, kind: ExamDocumentKind, options: { requirePaid?: boolean; requireCandidateReady?: boolean } = {}) {
  const user = await getCurrentUser(); if (!user) throw new ExamDocumentAccessError(401, "Authentication required.");
  const { repository } = await getExamDocumentReadContext();
  const metadata = await repository.getDocumentAccessMetadata(id);
  if (!metadata) throw new ExamDocumentAccessError(404, "Exam not found.");
  if (options.requirePaid) {
    const entitlement = await getExamDownloadEntitlement(id);
    if (!entitlement.allowed) throw new ExamDocumentAccessError(402, "Payment is required before downloading this exam package.");
  }
  const exam = await repository.getAuthorizedExamDocument(id, kind === "marking" || options.requirePaid === true);
  if (!exam) throw new ExamDocumentAccessError(404, "Exam not found.");
  const teacherRow = exam.teachers as unknown as { school: string | null } | null;
  const schemes = exam.marking_schemes as unknown as Array<{ content: unknown }>;
  if (kind === "marking" && schemes?.length !== 1) throw new ExamDocumentAccessError(422, "The marking scheme needs attention. Retry its failed entries before exporting it.");
  try {
    const meta = exam.content && typeof exam.content === "object" && !Array.isArray(exam.content) ? (exam.content as { meta?: Record<string, unknown> }).meta : undefined;
    if ((options.requirePaid || options.requireCandidateReady) && Array.isArray(meta?.questionIssues) && meta.questionIssues.length) throw new ExamDocumentAccessError(422, "One or more questions need correction before candidate PDF export. Open the teacher editor to review the flagged questions.");
    const branding = parseSchoolBrandingSnapshot(meta?.schoolBranding);
    const badge = branding ? await badgeDataUri(exam.teacher_id, branding.badgeId, branding.badgeMime).catch(() => null) : null;
    const document = buildExamDocument({ id: exam.id, examType: exam.exam_type, marks: exam.marks, duration: exam.duration, term: exam.term, year: exam.year, school: branding?.enabled ? branding.schoolName : teacherRow?.school ?? null, content: exam.content, markingContent: schemes?.[0]?.content, branding, badgeDataUri: badge }, kind);
    return await hydrateExamVisualImages(document, cropAuthorizedTextbookVisual, loadAuthorizedScanCrop);
  } catch (error) {
    if (error instanceof Error && error.message === INVALID_STORED_CONTENT_MESSAGE) {
      throw new ExamDocumentAccessError(422, "This exam contains unsupported or invalid stored content and cannot be rendered safely.");
    }
    if (error instanceof Error && error.message === INCOMPLETE_STORED_MARKING_MESSAGE)
      throw new ExamDocumentAccessError(422, INCOMPLETE_STORED_MARKING_MESSAGE);
    if (error instanceof ExamVisualUnavailableError) throw new ExamDocumentAccessError(422,error.message);
    throw error;
  }
}

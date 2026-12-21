import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { getTeacherExamReadRepository } from "@/lib/exam-read";
import { editableExamOrThrow, type StoredExamContent, type StoredMarkingContent } from "@/lib/exam-editor/core";
import { ExamEditor } from "@/components/exam-editor/exam-editor";
import { PaperOnlyEditor } from "@/components/exam-editor/paper-only-editor";
import { storedContentForDisplayOrThrow } from "@/lib/exam-editor/core";
import { loadCanonicalExamDocument } from "@/lib/exam-document/load";
import type { PrintableVisualImage } from "@/lib/exam-document/visual-assets";

export default async function EditExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const exam = await (await getTeacherExamReadRepository()).getTeacherExamForEditing(id);
  if (!exam) notFound();
  const content = exam.content as unknown as StoredExamContent;
  const schemes = exam.marking_schemes as unknown as Array<{ content: StoredMarkingContent }>;
  let unsupported: string | null = null;
  if (exam.status === "paid" || exam.status === "downloaded") unsupported = "This exam is locked because it has already been paid for or downloaded.";
  else if (schemes?.length !== 1 && content.meta?.markingStatus !== "needs_attention") unsupported = "This exam does not have one compatible marking scheme.";
  else {
    try { if (schemes.length === 1) editableExamOrThrow(content, schemes[0].content); else storedContentForDisplayOrThrow(content); } catch (error) { unsupported = error instanceof Error ? error.message : "This historical exam cannot be edited safely."; }
  }
  let visualImages:Record<string,PrintableVisualImage>|undefined;
  let visualError:string|null=null;
  if (!unsupported && content.sections.some(section=>section.questions.some(question=>question.resources?.some(resource=>resource.payload.kind==="textbook_visual_evidence"||resource.payload.kind==="teacher_scan_visual_evidence"||resource.panels?.some(panel=>panel.payload.kind==="textbook_visual_evidence"||panel.payload.kind==="teacher_scan_visual_evidence"))))) {
    try { visualImages=(await loadCanonicalExamDocument(id,schemes.length === 1 ? "marking" : "student")).visualImages; }
    catch(error) { visualError=error instanceof Error?error.message:"The source visual could not be loaded for review."; }
  }
  return <div className="teacher-page flex flex-col gap-6">
    <div><Link href={`/teacher/exams/${id}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-foreground/65 hover:text-foreground md:min-h-0"><ArrowLeft size={16} aria-hidden="true" />Back to exam paper</Link><h2 className="mt-4 text-2xl font-bold text-foreground">Edit {exam.exam_type}</h2><p className="mt-1 text-sm text-foreground/65">Edit content only. Marks, order, curriculum, question type, and blueprint structure remain locked.</p></div>
    {visualError&&<div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{visualError}</div>}
    {unsupported ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">{unsupported}</div> : schemes.length === 1 ? <ExamEditor key={exam.revision} examId={exam.id} initialRevision={exam.revision} exam={content} marking={schemes[0].content} visualImages={visualImages} /> : <PaperOnlyEditor key={exam.revision} examId={exam.id} revision={exam.revision} exam={content} visualImages={visualImages} />}
  </div>;
}

"use server";
import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { teacherNotesContext } from "@/lib/teacher-notes/repository";
import { noteKey, putNote, readNote, deleteNote } from "@/lib/teacher-notes/storage";
import { validateUploadMetadata, hasPdfSignature, type UploadFileLike } from "@/lib/textbooks/validation";
import { extractPdfText } from "@/lib/textbooks/pdf";
import { chunkTextbookPages } from "@/lib/textbooks/chunking";
import { embedTexts } from "@/lib/textbooks/embeddings";
import { embeddingConfig } from "@/lib/textbooks/embedding-config";
import { UUID_PATTERN } from "@/lib/admin/validation";
export type NoteActionState = {
    ok: boolean;
    message: string;
} | undefined;
export async function listTeacherNotes() {
    const { repository } = await teacherNotesContext();
    return (await repository.list()).map(({ id, title, grade_id, subject_id, textbook_id, status, processing_error, page_count, chunk_count, topic_ids }) => ({ id, title, grade_id, subject_id, textbook_id, status, processing_error, page_count, chunk_count, topic_ids }));
}
export async function uploadTeacherNote(_state: NoteActionState, form: FormData): Promise<NoteActionState> {
    try {
        const { teacherId, repository } = await teacherNotesContext();
        const title = String(form.get('title') ?? '').trim(), gradeId = String(form.get('gradeId') ?? ''), subjectId = String(form.get('subjectId') ?? ''), textbookId = String(form.get('textbookId') ?? '') || null;
        const topicIds = [...new Set(form.getAll('topicId').map(String))];
        if (!title || title.length > 180 || ![gradeId, subjectId, ...topicIds, ...(textbookId ? [textbookId] : [])].every(x => UUID_PATTERN.test(x)) || topicIds.length > 200)
            throw new Error("Check the title and curriculum selections.");
        const file = form.get('pdf') as unknown as UploadFileLike | null;
        const invalid = validateUploadMetadata(file);
        if (invalid)
            throw new Error(invalid);
        const bytes = new Uint8Array(await file!.arrayBuffer());
        if (!hasPdfSignature(bytes))
            throw new Error("The file is not a valid PDF.");
        const id = randomUUID();
        await putNote(teacherId, id, bytes);
        try {
            await repository.create({ id, gradeId, subjectId, textbookId, title, key: noteKey(teacherId, id), hash: createHash('sha256').update(bytes).digest('hex'), size: bytes.length, topicIds });
        }
        catch {
            await deleteNote(teacherId, id);
            throw new Error("Could not save notes. Check that the textbook and topics match the class and subject.");
        }
        revalidatePath('/teacher/notes');
        return { ok: true, message: "PDF stored privately. Select Process to prepare it for assessment use." };
    }
    catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : "Upload failed." };
    }
}
export async function processTeacherNote(_state: NoteActionState, form: FormData): Promise<NoteActionState> {
    let claimed: Awaited<ReturnType<Awaited<ReturnType<typeof teacherNotesContext>>['repository']['claim']>> | undefined;
    let context: Awaited<ReturnType<typeof teacherNotesContext>> | undefined;
    let stage = 'extraction';
    try {
        context = await teacherNotesContext();
        claimed = await context.repository.claim(String(form.get('id') ?? ''));
        const extracted = await extractPdfText(await readNote(context.teacherId, claimed.document.id));
        const chunks = chunkTextbookPages(extracted.pages);
        if (!chunks.length)
            throw new Error("The PDF has no usable text. A text-readable PDF is required; OCR is not available.");
        stage = 'embedding';
        const config = embeddingConfig();
        const vectors: number[][] = [];
        for (let i = 0; i < chunks.length; i += 24) {
            await context.repository.assertLease(claimed.document.id, claimed.token);
            vectors.push(...await embedTexts(chunks.slice(i, i + 24).map(c => c.text), 'passage'));
        }
        stage = 'publication';
        await context.repository.publish(claimed.document, claimed.token, chunks, vectors, extracted.pageCount, config.identity);
        revalidatePath('/teacher/notes');
        return { ok: true, message: "Notes are ready for selection." };
    }
    catch (e) {
        const message = claimed ? (stage === 'extraction' ? 'PDF extraction failed. Supply a text-readable PDF; scanned PDFs require OCR, which is not available.' : stage === 'embedding' ? 'Embedding service unavailable or incompatible. Notes remain non-ready; retry when configured.' : 'Processing could not be published. Retry the document.') : e instanceof Error ? e.message : 'Processing failed.';
        if (context && claimed)
            await context.repository.fail(claimed.document.id, claimed.token, message);
        revalidatePath('/teacher/notes');
        return { ok: false, message };
    }
}
export async function withdrawTeacherNote(_state: NoteActionState, form: FormData): Promise<NoteActionState> {
    try {
        const { teacherId, repository } = await teacherNotesContext();
        const remove = form.get('mode') === 'delete';
        const doc = await repository.withdraw(String(form.get('id') ?? ''), remove);
        if (remove)
            await deleteNote(teacherId, doc.id);
        revalidatePath('/teacher/notes');
        return { ok: true, message: remove ? 'Notes deleted. Assessments requiring this source cannot be regenerated.' : 'Notes retired and unavailable for generation.' };
    }
    catch {
        return { ok: false, message: "Could not withdraw this document. If file cleanup failed, retry deletion." };
    }
}

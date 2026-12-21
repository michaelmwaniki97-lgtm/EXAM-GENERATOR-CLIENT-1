import "server-only";
import { randomUUID } from "node:crypto";
import { getCurrentIdentityContext } from "../identity-read";
import { getDatabaseBackendName } from "../db/config";
import { withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client";
import type { TextbookChunkDraft } from "../textbooks/chunking";
import { UUID_PATTERN } from "../admin/validation";
export type NoteDocument = {
    id: string;
    teacher_id: string;
    grade_id: string;
    subject_id: string;
    textbook_id: string | null;
    title: string;
    storage_key: string;
    content_sha256: string;
    status: string;
    revision: number;
    processing_error: string | null;
    page_count: number | null;
    chunk_count: number;
    embedding_identity: string | null;
    topic_ids: string[];
};
export async function teacherNotesContext() {
    if (getDatabaseBackendName() !== "postgres")
        throw new Error("Private teaching notes require the local PostgreSQL backend.");
    const identity = await getCurrentIdentityContext();
    if (!identity || await identity.repository.resolveRole() !== "teacher")
        throw new Error("Teacher access is required.");
    const teacher = await identity.repository.getTeacherIdentity();
    if (!teacher)
        throw new Error("Teacher access is required.");
    return { teacherId: teacher.id, userId: identity.user.id, repository: new NotesRepository(identity.user.id, teacher.id) };
}
export class NotesRepository {
    constructor(readonly userId: string, readonly teacherId: string) { }
    async list(ids?: string[]): Promise<NoteDocument[]> {
        if (ids && (ids.length > 8 || ids.some(id => !UUID_PATTERN.test(id))))
            throw new Error("Invalid note selection.");
        return withAuthenticatedTransaction(this.userId, async (c) => (await c.query<NoteDocument>(`select d.*, coalesce((select array_agg(topic_id::text) from public.teacher_note_topics where document_id=d.id),'{}') as topic_ids from public.teacher_note_documents d where d.teacher_id=$1::uuid and ($2::uuid[] is null or d.id=any($2::uuid[])) order by d.created_at desc limit 200`, [this.teacherId, ids ?? null])).rows);
    }
    async owned(id: string) {
        if (!UUID_PATTERN.test(id))
            throw new Error("Teaching material not found.");
        const doc = (await this.list([id]))[0];
        if (!doc)
            throw new Error("Teaching material not found.");
        return doc;
    }
    async create(input: {
        id: string;
        gradeId: string;
        subjectId: string;
        textbookId: string | null;
        title: string;
        key: string;
        hash: string;
        size: number;
        topicIds: string[];
    }) {
        await withTrustedTransaction(async (c) => {
            const valid = await c.query(`select 1 from public.strands where grade_id=$1::uuid and subject_id=$2::uuid and is_active limit 1`, [input.gradeId, input.subjectId]);
            if (!valid.rowCount)
                throw new Error("Choose a class and subject with active curriculum.");
            await c.query(`insert into public.teacher_note_documents(id,teacher_id,grade_id,subject_id,textbook_id,title,storage_key,content_sha256,file_size) values($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [input.id, this.teacherId, input.gradeId, input.subjectId, input.textbookId, input.title, input.key, input.hash, input.size]);
            for (const id of input.topicIds)
                await c.query(`insert into public.teacher_note_topics(document_id,teacher_id,topic_id) values($1,$2,$3)`, [input.id, this.teacherId, id]);
        });
    }
    async claim(id: string) {
        await this.owned(id);
        const token = randomUUID();
        return withTrustedTransaction(async (c) => {
            // Owner serialization bounds processing and upload work per teacher.
            await c.query('select id from public.teachers where id=$1 for update', [this.teacherId]);
            const busy = await c.query(`select 1 from public.teacher_note_documents where teacher_id=$1 and status='processing' and lease_expires_at>now()`, [this.teacherId]);
            if (busy.rowCount)
                throw new Error("A document is already processing. Please wait.");
            const r = await c.query<NoteDocument>(`update public.teacher_note_documents set status='processing',revision=revision+1,lease_token=$3,lease_expires_at=now()+interval '10 minutes',processing_error=null,updated_at=now() where id=$1 and teacher_id=$2 and (status in ('uploaded','failed') or (status='processing' and lease_expires_at<now())) returning *`, [id, this.teacherId, token]);
            if (!r.rowCount)
                throw new Error("This document cannot be processed in its current state.");
            return { document: r.rows[0], token };
        });
    }
    async assertLease(id: string, token: string) {
        const valid = await withAuthenticatedTransaction(this.userId, async (c) => (await c.query("select id from public.teacher_note_documents where id=$1 and teacher_id=$2 and lease_token=$3 and status='processing' and lease_expires_at>now()", [id, this.teacherId, token])).rowCount);
        if (!valid)
            throw new Error("Processing expired or material was withdrawn.");
    }
    async publish(doc: NoteDocument, token: string, chunks: TextbookChunkDraft[], vectors: number[][], pages: number, identity: string) {
        await withTrustedTransaction(async (c) => {
            const r = await c.query(`select id from public.teacher_note_documents where id=$1 and teacher_id=$2 and status='processing' and lease_token=$3 and lease_expires_at>now() for update`, [doc.id, this.teacherId, token]);
            if (!r.rowCount || !chunks.length || chunks.length !== vectors.length)
                throw new Error("Processing expired or document was withdrawn.");
            await c.query(`delete from public.teacher_note_chunks where document_id=$1 and teacher_id=$2`, [doc.id, this.teacherId]);
            for (let i = 0; i < chunks.length; i++) {
                const q = chunks[i];
                await c.query(`insert into public.teacher_note_chunks(document_id,teacher_id,revision,chunk_index,page_start,page_end,text,embedding) values($1,$2,$3,$4,$5,$6,$7,$8::extensions.vector)`, [doc.id, this.teacherId, doc.revision, q.chunkIndex, q.pageStart, q.pageEnd, q.text, `[${vectors[i].join(',')}]`]);
            }
            await c.query(`update public.teacher_note_documents set status='ready',page_count=$4,chunk_count=$5,embedding_identity=$6,lease_token=null,lease_expires_at=null,updated_at=now() where id=$1 and teacher_id=$2 and lease_token=$3`, [doc.id, this.teacherId, token, pages, chunks.length, identity]);
        });
    }
    async fail(id: string, token: string, message: string) {
        await withTrustedTransaction(async (c) => { await c.query(`update public.teacher_note_documents set status='failed',processing_error=$4,lease_token=null,lease_expires_at=null,updated_at=now() where id=$1 and teacher_id=$2 and lease_token=$3 and status='processing'`, [id, this.teacherId, token, message.slice(0, 300)]); });
    }
    async withdraw(id: string, remove: boolean) {
        const doc = await this.owned(id);
        await withTrustedTransaction(async (c) => {
            await c.query(`update public.teacher_note_documents set status=$3,retired_at=now(),deleted_at=case when $4 then now() else deleted_at end,lease_token=null,lease_expires_at=null,updated_at=now() where id=$1 and teacher_id=$2`, [id, this.teacherId, remove ? 'deleted' : 'retired', remove]);
            if (remove)
                await c.query(`delete from public.teacher_note_chunks where document_id=$1 and teacher_id=$2`, [id, this.teacherId]);
        });
        return doc;
    }
}

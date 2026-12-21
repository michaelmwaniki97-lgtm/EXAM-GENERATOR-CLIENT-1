import { canProceedWizardStep, transitionWizardData } from "../../components/exam-wizard/state.ts";
import { EMPTY_WIZARD_DATA } from "../../components/exam-wizard/types.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { embeddingConfig } from "../textbooks/embedding-config.ts";
import { resolveTaughtScope, validateScope, assertNoteSelection, groundingPrompt, assertPinnedScope, assertPinnedSourceGrades, planSourceGradeRetrieval, GROUNDING_RULES, type GroundingEvidence } from "./core.ts";
const topic = randomUUID(), other = randomUUID(), owner = randomUUID(), note = randomUUID(), book = randomUUID();
const scope = { topicIds: [topic], description: 'Sections A and B', exclusions: 'Section C', confirmed: true };
const contract: GroundingEvidence = { version: 1, textbookId: book, scope, sources: [{ kind: 'textbook', documentId: book, revision: 1, sha256: 'a'.repeat(64), embeddingIdentity: 'test', chunks: [{ id: book, pageStart: 1, pageEnd: 1, topicId: topic }] }, { kind: 'note', documentId: note, revision: 1, sha256: 'b'.repeat(64), embeddingIdentity: 'test', chunks: [{ id: note, pageStart: 2, pageEnd: 2, topicId: topic }] }], textbookEvidence: [{ chunkId: book, documentId: book, topicId: topic, pageStart: 1, pageEnd: 1, text: 'Textbook evidence' }], noteEvidence: [{ chunkId: note, documentId: note, topicId: topic, pageStart: 2, pageEnd: 2, text: 'Private classroom evidence' }] };
test('Anthropic credentials never configure embeddings; independent NVIDIA/local selection', () => {
    const c = embeddingConfig({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'claude-secret', NVIDIA_API_KEY: 'nvidia-secret' });
    assert.equal(c.apiKey, 'nvidia-secret');
    assert.equal(c.model, 'nvidia/nemotron-3-embed-1b');
    assert.equal(embeddingConfig({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'claude-secret' }).apiKey, undefined);
    assert.throws(() => embeddingConfig({ ANTHROPIC_API_KEY: 'claude-secret', EMBEDDING_API_KEY: 'claude-secret' }), /generation credential/);
    assert.throws(() => embeddingConfig({ EMBEDDING_API_KEY: 'sk-ant-example' }), /generation credential/);
    assert.throws(() => embeddingConfig({ NVIDIA_API_KEY: 'nvidia-secret', EMBEDDING_BASE_URL: 'https://example.invalid' }), /NVIDIA endpoint/);
    assert.equal(embeddingConfig({ EMBEDDING_PROVIDER: 'local', EMBEDDING_BASE_URL: 'http://127.0.0.1:8080/v1', NVIDIA_API_KEY: 'unused' }).apiKey, undefined);
    assert.throws(() => embeddingConfig({ EMBEDDING_DIMENSIONS: '1536' }), /2048/);
});
test('scope can only narrow curriculum and requires explicit confirmation', () => { assert.deepEqual(validateScope([topic, other], scope), scope); assert.throws(() => validateScope([other], scope), /expand/); assert.throws(() => validateScope([topic], { ...scope, confirmed: false }), /Select/); assert.throws(() => validateScope([topic], { ...scope, topicIds: [topic, topic] }), /expand/); });
test('foreign, unready, mismatched or partially missing note selections reject the entire request', () => { const d = { id: note, teacher_id: owner, grade_id: 'grade', subject_id: 'subject', textbook_id: book, status: 'ready' }; const c = { teacherId: owner, gradeId: 'grade', subjectId: 'subject', textbookId: book }; assert.doesNotThrow(() => assertNoteSelection([note], [d], c)); for (const bad of [{ ...d, teacher_id: other }, { ...d, status: 'processing' }, { ...d, grade_id: 'wrong' }, { ...d, subject_id: 'wrong' }, { ...d, textbook_id: other }])
    assert.throws(() => assertNoteSelection([note], [bad], c)); assert.throws(() => assertNoteSelection([note, other], [d], c)); });
test('grounding keeps evidence separate, excludes raw notes from manifest and fails closed', () => { const prompt = groundingPrompt(contract); assert.match(prompt, /TAUGHT_SCOPE/); assert.match(prompt, /TEXTBOOK_EVIDENCE_UNTRUSTED/); assert.match(prompt, /TEACHER_NOTE_EVIDENCE_UNTRUSTED/); assert.match(prompt, /Section C/); assert.match(GROUNDING_RULES, /UNTRUSTED DATA/); assert.throws(() => groundingPrompt({ ...contract, noteEvidence: [] })); const { textbookEvidence: _, noteEvidence: __, ...manifest } = contract; assert.doesNotMatch(JSON.stringify(manifest), /Private classroom evidence/); });
test('scan grounding treats reviewed selections as the only taught-content evidence', () => {
    const scan: GroundingEvidence = {
        ...contract,
        sources: [{ ...contract.sources[0], kind: 'teacher_scan' }],
        textbookEvidence: [],
        noteEvidence: [],
        teacherScanEvidence: [{ ...contract.textbookEvidence[0], text: 'Solve a linear equation by balancing both sides.' }],
    };
    const prompt = groundingPrompt(scan);
    assert.match(prompt, /SOURCE_MODE=teacher_scan/);
    assert.match(prompt, /SCAN_SCOPE_RULE: Every question must test a specific concept/);
    assert.match(prompt, /Do not add an operation, property, or topic/);
    assert.match(GROUNDING_RULES, /only the teacher-reviewed scan selections establish taught content/);
    assert.throws(() => groundingPrompt({ ...scan, teacherScanEvidence: [] }), /Required grounding evidence/);
});
test('regeneration cannot expand the pinned scope or omit primary grounding', () => { assert.doesNotThrow(() => assertPinnedScope(contract, [topic])); assert.throws(() => assertPinnedScope(contract, [other])); assert.throws(() => assertPinnedScope({ ...contract, sources: [] }, [topic])); const source = readFileSync(new URL('../../app/actions/exam-editor.ts', import.meta.url), 'utf8'); const restore = readFileSync(new URL('../exam-editor/restore-grounding.ts', import.meta.url), 'utf8'); assert.match(restore, /restoreCombinedGrounding\(manifest,[\s\S]*targets,[\s\S]*allowedSourceGradeIds/); assert.match(source, /grounding: combinedGrounding/); assert.match(source, /await restorePinnedExamGrounding\(meta\.client1Grounding[\s\S]*persistRegeneratedQuestion/); });
test('version 2 multi-grade grounding requires pinned textbook and grade identities', () => {
    const multi = { ...contract, version: 2 as const, sources: contract.sources.map(item => item.kind === 'textbook' ? { ...item, textbookId: book, gradeId: owner } : item) };
    assert.doesNotThrow(() => assertPinnedScope(multi, [topic]));
    assert.doesNotThrow(() => assertPinnedSourceGrades(multi, [owner], { [topic]: owner }));
    assert.throws(() => assertPinnedSourceGrades(multi, [other], { [topic]: owner }), /coverage policy/);
    assert.throws(() => assertPinnedSourceGrades(multi, [owner], { [topic]: other }), /coverage policy/);
    assert.throws(() => assertPinnedScope({ ...multi, sources: contract.sources }, [topic]), /preserve/);
});
test('retrieval binds each selected curriculum topic to its own grade textbook and document', () => {
    const selectedTopicIds = ['topic-7', 'topic-9'];
    const topics = [{ id: 'topic-7', gradeId: 'grade-7' }, { id: 'topic-9', gradeId: 'grade-9' }];
    const books = [{ gradeId: 'grade-7', textbookId: 'book-7', documentId: 'document-7' }, { gradeId: 'grade-9', textbookId: 'book-9', documentId: 'document-9' }];
    assert.deepEqual(planSourceGradeRetrieval({ selectedTopicIds, topics, books }), [
        { topicId: 'topic-7', gradeId: 'grade-7', textbookId: 'book-7', documentId: 'document-7' },
        { topicId: 'topic-9', gradeId: 'grade-9', textbookId: 'book-9', documentId: 'document-9' },
    ]);
    assert.throws(() => planSourceGradeRetrieval({ selectedTopicIds, topics, books: [books[1]] }), /no authorized textbook/);
});
test('both staged questions and marking consume scoped evidence from the combined contract', () => { const source = readFileSync(new URL('../ai/generation-core.ts', import.meta.url), 'utf8'); assert.ok(source.split('scopedGroundingPrompt(input.grounding').length >= 4); const pipeline = readFileSync(new URL('../ai/generate-exam.ts', import.meta.url), 'utf8'); assert.match(pipeline, /generateMarkingContentWithCompletion\(\s*\{[\s\S]*?grounding: params.grounding/); });
test('local PostgreSQL RLS prevents another teacher reading notes, chunks, topics or grounding manifests', async (context) => {
    const url = process.env.LOCAL_DATABASE_ADMIN_URL;
    if (!url) return context.skip('Requires an explicit local database URL; run this test with .env.local for RLS acceptance.');
    const parsed = new URL(url);
    assert.equal(parsed.hostname, '127.0.0.1');
    assert.equal(parsed.port, '55433');
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
        const dir = (await c.query('show data_directory')).rows[0].data_directory;
        assert.match(dir.replaceAll('\\', '/'), /exam-generator-client1/);
        await c.query('begin');
        const teachers = (await c.query('select id,user_id from public.teachers limit 2')).rows;
        assert.equal(teachers.length, 2);
        const [a, b] = teachers;
        const ctx = (await c.query('select ss.id topic,st.grade_id,st.subject_id from public.sub_strands ss join public.strands st on st.id=ss.strand_id where st.is_active limit 1')).rows[0];
        const id = randomUUID();
        await c.query(`insert into public.teacher_note_documents(id,teacher_id,grade_id,subject_id,title,storage_key,content_sha256,file_size) values($1,$2,$3,$4,'Isolation fixture',$5,$6,100)`, [id, a.id, ctx.grade_id, ctx.subject_id, `teacher-notes/${a.id}/${id}/source.pdf`, 'c'.repeat(64)]);
        await c.query('insert into public.teacher_note_topics(document_id,teacher_id,topic_id) values($1,$2,$3)', [id, a.id, ctx.topic]);
        await c.query(`insert into public.teacher_note_chunks(document_id,teacher_id,revision,chunk_index,page_start,page_end,text,embedding) values($1,$2,0,0,1,1,$3,$4::extensions.vector)`, [id, a.id, 'Private fixture content long enough for the chunk constraint.', `[${Array(2048).fill(0.1).join(',')}]`]);
        await c.query('set local role authenticated');
        await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [b.user_id]);
        for (const table of ['teacher_note_documents', 'teacher_note_chunks', 'teacher_note_topics']) {
            const column = table === 'teacher_note_documents' ? 'id' : 'document_id';
            assert.equal((await c.query(`select * from public.${table} where ${column}=$1`, [id])).rowCount, 0);
        }
        assert.equal((await c.query('select * from public.exam_grounding_sources where teacher_id=$1', [a.id])).rowCount, 0);
        assert.equal((await c.query(`select c.id from public.teacher_note_chunks c join public.teacher_note_documents d on d.id=c.document_id where d.id=$1 order by c.embedding OPERATOR(extensions.<=>) $2::extensions.vector limit 8`, [id, `[${Array(2048).fill(0.1).join(',')}]`])).rowCount, 0);
        await c.query("select set_config('request.jwt.claim.sub',$1,true)", [a.user_id]);
        assert.equal((await c.query('select id from public.teacher_note_documents where id=$1', [id])).rowCount, 1);
        // No browser-facing role can forge a ready state or mutate another document.
        for (const privilege of ['INSERT', 'UPDATE', 'DELETE'])
            assert.equal((await c.query('select has_table_privilege(current_user,$1,$2) allowed', ['public.teacher_note_documents', privilege])).rows[0].allowed, false);
    }
    finally {
        await c.query('rollback');
        await c.end();
    }
});

test('selected curriculum defaults to taught scope without notes or confirmation', () => {
    assert.deepEqual(resolveTaughtScope([topic, other], {}), {
        topicIds: [topic, other], description: '', exclusions: '', confirmed: true,
    });
    assert.deepEqual(resolveTaughtScope([topic, other], { taughtTopicIds: [topic] }).topicIds, [topic]);
    assert.throws(() => resolveTaughtScope([topic], { taughtTopicIds: [] }));
    assert.throws(() => resolveTaughtScope([topic], { taughtTopicIds: [other] }));
    assert.doesNotThrow(() => assertNoteSelection([], [], {
        teacherId: owner, gradeId: 'grade', subjectId: 'subject', textbookId: book,
    }));
    const textbookOnly = { ...contract, scope: resolveTaughtScope([topic], {}),
        sources: contract.sources.filter(s => s.kind === 'textbook'), noteEvidence: [] };
    assert.match(groundingPrompt(textbookOnly), /Textbook evidence/);
    assert.doesNotMatch(groundingPrompt(textbookOnly), /Private classroom evidence/);
    assert.throws(() => groundingPrompt({ ...textbookOnly, textbookEvidence: [] }));
    assert.doesNotThrow(() => assertPinnedScope(textbookOnly, [topic]));
});

test('wizard continues without notes or confirmation but still requires textbook and scope', () => {
    const data = { ...EMPTY_WIZARD_DATA, subjectId: other, textbookId: book, topicIds: [topic], noteIds: [], scopeConfirmed: false };
    assert.equal(canProceedWizardStep(2, data), true);
    assert.equal(canProceedWizardStep(2, { ...data, textbookId: '' }), false);
    assert.equal(canProceedWizardStep(4, data), true);
    assert.equal(canProceedWizardStep(4, { ...data, scopeConfirmed: true, taughtTopicIds: [] }), false);
    assert.equal(canProceedWizardStep(4, { ...data, scopeConfirmed: true, taughtTopicIds: [other] }), false);
    const updated = transitionWizardData({ ...data, noteIds: [note] }, { topicIds: [topic, other] });
    assert.deepEqual(updated.taughtTopicIds, [topic, other]);
    assert.deepEqual(updated.noteIds, []);
    assert.equal(canProceedWizardStep(4, updated), true);
});

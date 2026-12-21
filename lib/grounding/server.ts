import "server-only";
import { withTrustedTransaction, withAuthenticatedTransaction } from "../db/postgres-client";
import { teacherNotesContext } from "../teacher-notes/repository";
import { embeddingConfig } from "../textbooks/embedding-config";
import { embedTexts } from "../textbooks/embeddings";
import {
    detectBookTopics,
    type BookOutlineChunk,
} from "../textbooks/book-outline";
import {
    resolveBookPageRanges,
} from "../textbooks/book-scope";
import { retrieveTextbookEvidenceContext } from "../textbooks/retrieval";
import { allowDevelopmentTextbooks } from "../textbooks/publication-policy";
import type { SectionSourceInput } from "./section-assignments";
import type { RetrievedTextbookVisualEvidence } from "../textbooks/visual-evidence-retrieval-core";
import { validateScope, assertNoteSelection, assertPinnedScope, assertPinnedSourceGrades, planSourceGradeRetrieval, packGroundingEvidence, type TaughtScope, type GroundingManifest, type GroundingEvidence, type Evidence, type SourceManifest } from "./core";
const allowSamples = allowDevelopmentTextbooks;
export async function listGroundedTextbooks(subjectId: string, gradeId: string) {
    await teacherNotesContext();
    return withTrustedTransaction(async (c) => (await c.query<{
        id: string;
        name: string;
        publisher: string | null;
        development_only: boolean;
    }>(`select t.id,t.name,t.publisher,not bool_or(d.client1_authorized) as development_only from public.textbooks t join public.textbook_documents d on d.textbook_id=t.id where t.subject_id=$1 and t.grade_id=$2 and d.processing_status='ready' and (d.client1_authorized or $3) group by t.id,t.name,t.publisher order by t.name`, [subjectId, gradeId, allowSamples()])).rows);
}
type BookDocument = {
    id: string;
    name: string;
    content_sha256: string;
    embedding_model: string;
    embedding_dimension: number;
};
type Match = {
    id: string;
    text: string;
    page_start: number;
    page_end: number;
};
function evidence(rows: Match[], documentId: string, topicId: string, textbook?: { textbookId: string; gradeId: string }): Evidence[] { return rows.map(r => ({ chunkId: r.id, documentId, topicId, pageStart: r.page_start, pageEnd: r.page_end, text: r.text, ...(textbook ? { textbookId: textbook.textbookId, gradeId: textbook.gradeId } : {}) })); }
function source(kind: 'textbook' | 'note', id: string, revision: number, hash: string, identity: string, rows: Evidence[], textbook?: { textbookId: string; gradeId: string }): SourceManifest { return { kind, documentId: id, revision, sha256: hash, embeddingIdentity: identity, ...(textbook ? { textbookId: textbook.textbookId, gradeId: textbook.gradeId } : {}), chunks: rows.map(r => ({ id: r.chunkId, pageStart: r.pageStart, pageEnd: r.pageEnd, topicId: r.topicId })) }; }
async function containedApprovedPageRows(book: BookDocument & { textbookId: string }, pages: number[], config: ReturnType<typeof embeddingConfig>): Promise<Match[]> {
    return withTrustedTransaction(async (c) => (await c.query<Match>(`
            select distinct on (selected_page.page) c.id,c.text,c.page_start,c.page_end
            from unnest($3::integer[]) as selected_page(page)
            join public.textbook_chunks c on c.document_id=$1 and c.page_start<=selected_page.page and c.page_end>=selected_page.page
            join public.textbook_documents d on d.id=c.document_id
            where d.textbook_id=$2 and d.processing_status='ready' and (d.client1_authorized or $4)
              and d.content_sha256=$5 and d.embedding_model=$6 and d.embedding_dimension=$7
              and c.page_end-c.page_start<=40
              and not exists (select 1 from generate_series(c.page_start,c.page_end) as span(page) where not span.page=any($3::integer[]))
            order by selected_page.page, c.page_end-c.page_start, length(c.text) desc, c.chunk_index`,
            [book.id, book.textbookId, pages, allowSamples(), book.content_sha256, config.model, config.dimensions])).rows);
}
export async function checkTextbookPageReadiness(input: { textbookId: string; gradeId: string; subjectId: string; pages: number[]; bookTopicIds?: string[] }): Promise<{ ready: boolean; unavailablePages: number[] }> {
    await teacherNotesContext();
    const pages = [...new Set(input.pages)].sort((a, b) => a - b);
    if (!pages.length || pages.length > 40 || pages.some(page => !Number.isInteger(page) || page < 1 || page > 5000)) return { ready: false, unavailablePages: pages };
    const book = await withTrustedTransaction(async (c) => (await c.query<BookDocument>(`select d.id,t.name,d.content_sha256,d.embedding_model,d.embedding_dimension from public.textbook_documents d join public.textbooks t on t.id=d.textbook_id where t.id=$1 and t.grade_id=$2 and t.subject_id=$3 and d.processing_status='ready' and (d.client1_authorized or $4) order by d.processed_at desc limit 1`, [input.textbookId, input.gradeId, input.subjectId, allowSamples()])).rows[0]);
    if (!book) return { ready: false, unavailablePages: pages };
    const config = embeddingConfig();
    if (book.embedding_model !== config.model || book.embedding_dimension !== config.dimensions) return { ready: false, unavailablePages: pages };
    let allowedRanges: { pageStart: number; pageEnd: number }[] = [];
    if (input.bookTopicIds?.length) {
        const chunks = await withTrustedTransaction(async (c) => (await c.query<BookOutlineChunk>(`select text,page_start,page_end from public.textbook_chunks where document_id=$1::uuid order by chunk_index`, [book.id])).rows);
        allowedRanges = resolveBookPageRanges(detectBookTopics(chunks), input.bookTopicIds);
    }
    const outside = pages.filter(page => input.bookTopicIds?.length && !allowedRanges.some(range => range.pageStart <= page && page <= range.pageEnd));
    const eligible = pages.filter(page => !outside.includes(page));
    const rows = eligible.length ? await containedApprovedPageRows({ ...book, textbookId: input.textbookId }, eligible, config) : [];
    const covered = new Set(rows.flatMap(row => Array.from({ length: row.page_end - row.page_start + 1 }, (_, index) => row.page_start + index)));
    const unavailablePages = pages.filter(page => outside.includes(page) || !covered.has(page));
    return { ready: unavailablePages.length === 0, unavailablePages };
}
export async function prepareCombinedGrounding(input: {
    textbookId: string;
    gradeId: string;
    subjectId: string;
    sourceTextbooks?: { gradeId: string; textbookId: string }[];
    selectedIds: string[];
    bookTopicIds?: string[];
    scope: TaughtScope;
    noteIds: string[];
    sectionSourceAssignments?: readonly SectionSourceInput[];
    topics: {
        id: string;
        gradeId?: string;
        strandName: string;
        subStrandName: string;
        outcomes: string[];
    }[];
}) {
    const context = await teacherNotesContext();
    const scope = validateScope(input.selectedIds, input.scope);
    const notes = await context.repository.list(input.noteIds);
    assertNoteSelection(input.noteIds, notes, { ...input, teacherId: context.teacherId });
    const config = embeddingConfig();
    const selections = [{ gradeId: input.gradeId, textbookId: input.textbookId }, ...(input.sourceTextbooks ?? [])];
    if (new Set(selections.map(item => item.gradeId)).size !== selections.length || selections.some(item => !item.gradeId || !item.textbookId) || input.topics.some(topic => !selections.some(item => item.gradeId === (topic.gradeId ?? input.gradeId))))
        throw new Error("Every selected source grade needs one authorized textbook.");
    const books = new Map<string, BookDocument & { gradeId: string; textbookId: string }>();
    for (const selection of selections) {
        const book = await withTrustedTransaction(async (c) => (await c.query<BookDocument>(`select d.id,t.name,d.content_sha256,d.embedding_model,d.embedding_dimension from public.textbook_documents d join public.textbooks t on t.id=d.textbook_id where t.id=$1 and t.grade_id=$2 and t.subject_id=$3 and d.processing_status='ready' and (d.client1_authorized or $4) order by d.processed_at desc limit 1`, [selection.textbookId, selection.gradeId, input.subjectId, allowSamples()])).rows[0]);
        if (!book) throw new Error("Choose a ready authorized textbook for every selected source grade.");
        books.set(selection.gradeId, { ...book, ...selection });
    }
    if ([...books.values()].some(book => book.embedding_model !== config.model || book.embedding_dimension !== config.dimensions) || notes.some(n => n.embedding_identity !== config.identity))
        throw new Error("Source embeddings do not match the configured model. Reindex the source before generation.");
    const book = books.get(input.gradeId)!;
    const assignments = planSourceGradeRetrieval({ selectedTopicIds: scope.topicIds, topics: input.topics.map(topic => ({ id: topic.id, gradeId: topic.gradeId ?? input.gradeId })), books: [...books.values()].map(item => ({ gradeId: item.gradeId, textbookId: item.textbookId, documentId: item.id })) });

    const selectedBookNodeIds = [
        ...new Set(
            (input.bookTopicIds ?? [])
                .map(id => id.trim())
                .filter(Boolean)
        ),
    ];

    const bookPageRanges =
        selectedBookNodeIds.length
            ? await withTrustedTransaction(async (c) => {
                const outlineChunks =
                    (
                        await c.query<BookOutlineChunk>(
                            `select
                                text,
                                page_start,
                                page_end
                             from public.textbook_chunks
                             where document_id=$1::uuid
                             order by chunk_index`,
                            [book.id]
                        )
                    ).rows;

                return resolveBookPageRanges(
                    detectBookTopics(
                        outlineChunks
                    ),
                    selectedBookNodeIds
                );
            })
            : [];

    const pageScoped =
        bookPageRanges.length > 0;

    const pageStarts =
        bookPageRanges.map(
            range => range.pageStart
        );

    const pageEnds =
        bookPageRanges.map(
            range => range.pageEnd
        );

    // Section pages are teacher-selected evidence, not semantic-search hints.
    // Resolve them against the already authorized document before the top-K
    // retrieval result is packed, preserving exact chunk and page provenance.
    const requestedPages = new Map<string, Set<number>>();
    for (const assignment of input.sectionSourceAssignments ?? []) {
        for (const ref of [...(assignment.textbookPages ?? []), ...(assignment.questionSources ?? []).flatMap(question => question.textbookPages ?? [])]) {
            const pages = requestedPages.get(ref.textbookId) ?? new Set<number>();
            pages.add(ref.page);
            requestedPages.set(ref.textbookId, pages);
        }
    }
    for (const [textbookId, pages] of requestedPages) {
        const selectedBook = [...books.values()].find(item => item.textbookId === textbookId);
        if (!selectedBook || pages.size > 40 || [...pages].some(page => !Number.isInteger(page) || page < 1 || selectedBook.gradeId === input.gradeId && pageScoped && !bookPageRanges.some(range => range.pageStart <= page && range.pageEnd >= page)))
            throw new Error("Assigned textbook pages must be in an authorized selected source and taught book scope.");
    }

    for (const n of notes)
        if (n.topic_ids.length && !n.topic_ids.some(id => scope.topicIds.includes(id)))
            throw new Error("A selected note is outside the confirmed taught scope. Remove or revise it.");
    const textbookEvidence: Evidence[] = [], noteEvidence: Evidence[] = [];
    const assignedEvidence: Evidence[] = [];
    for (const selectedBook of books.values()) {
        const pages = [...(requestedPages.get(selectedBook.textbookId) ?? [])].sort((a, b) => a - b);
        if (!pages.length) continue;
        const rows = await containedApprovedPageRows(selectedBook, pages, config);
        const covered = new Set(rows.flatMap(row => Array.from({ length: row.page_end - row.page_start + 1 }, (_, index) => row.page_start + index)));
        const missing = pages.find(page => !covered.has(page));
        if (missing !== undefined) throw new Error(`Assigned page ${missing} has no authorized, fully contained source text. Include the excerpt's complete page range or choose another page.`);
        assignedEvidence.push(...evidence(rows, selectedBook.id, scope.topicIds[0], selectedBook));
    }
    const textbookVisualEvidence: RetrievedTextbookVisualEvidence[] = [];
    for (const id of scope.topicIds) {
        const topic = input.topics.find(t => t.id === id);
        if (!topic)
            throw new Error("Taught curriculum is unavailable.");
        const assignment = assignments.find(item => item.topicId === id)!;
        const sourceBook = books.get(assignment.gradeId);
        if (!sourceBook) throw new Error("The selected curriculum has no authorized textbook for its source grade.");
        const query = [topic.strandName, topic.subStrandName, ...topic.outcomes, `Taught: ${scope.description}`, `Exclude: ${scope.exclusions}`].join('\n');
        const vector = `[${(await embedTexts([query], 'query'))[0].join(',')}]`;
        const rows = await withTrustedTransaction(async (c) =>
            (await c.query<Match>(
                `select c.id,c.text,c.page_start,c.page_end
                 from public.textbook_chunks c
                 join public.textbook_documents d on d.id=c.document_id
                 where c.textbook_id=$1
                   and d.id=$2
                   and d.processing_status='ready'
                   and (d.client1_authorized or $4)
                   and (
                     $6::boolean = false
                     or exists (
                       select 1
                       from unnest(
                         $7::integer[],
                         $8::integer[]
                       ) as selected_range(
                         page_start,
                         page_end
                       )
                       where
                         c.page_start <= selected_range.page_end
                         and selected_range.page_start <= c.page_end
                     )
                   )
                 order by
                   case
                     when position(lower($5) in lower(c.text)) > 0 then 0
                     else 1
                   end,
                   c.embedding OPERATOR(extensions.<=>) $3::extensions.vector
                 limit 3`,
                [
                    sourceBook.textbookId,
                    sourceBook.id,
                    vector,
                    allowSamples(),
                    topic.subStrandName,
                    sourceBook.gradeId === input.gradeId && pageScoped,
                    sourceBook.gradeId === input.gradeId ? pageStarts : [],
                    sourceBook.gradeId === input.gradeId ? pageEnds : [],
                ]
            )).rows
        );
        if (!rows.length)
            throw new Error(`The selected textbook has no indexed content available for ${topic.subStrandName}.`);
        textbookEvidence.push(...evidence(rows, sourceBook.id, id, sourceBook));
        const visualResult = await retrieveTextbookEvidenceContext({
            textbookId: sourceBook.textbookId,
            documentId: sourceBook.id,
            curriculumIds: [id],
            query,
            limit: 1,
            visualLimit: 4,
            ...(sourceBook.gradeId === input.gradeId && bookPageRanges.length ? { pageRanges: bookPageRanges } : {}),
            ...(sourceBook.gradeId === input.gradeId && selectedBookNodeIds.length ? { hierarchyIds: selectedBookNodeIds } : {}),
        });
        textbookVisualEvidence.push(...visualResult.visuals);
        if (sourceBook.gradeId !== input.gradeId) continue;
        for (const note of notes) {
            const matches = await withAuthenticatedTransaction(context.userId, async (c) => (await c.query<Match>(`select c.id,c.text,c.page_start,c.page_end from public.teacher_note_chunks c join public.teacher_note_documents d on d.id=c.document_id and d.teacher_id=c.teacher_id where d.teacher_id=$1 and d.id=$2 and d.status='ready' and d.grade_id=$3 and d.subject_id=$4 and (d.textbook_id is null or d.textbook_id=$5) and c.revision=d.revision and (not exists(select 1 from public.teacher_note_topics nt where nt.document_id=d.id) or exists(select 1 from public.teacher_note_topics nt where nt.document_id=d.id and nt.topic_id=$6)) and 1-(c.embedding OPERATOR(extensions.<=>) $7::extensions.vector)>=0.35 order by c.embedding OPERATOR(extensions.<=>) $7::extensions.vector limit 1`, [context.teacherId, note.id, input.gradeId, input.subjectId, input.textbookId, id, vector])).rows);
            noteEvidence.push(...evidence(matches, note.id, id));
        }
    }
    for (const n of notes)
        if (!noteEvidence.some(e => e.documentId === n.id))
            throw new Error("Selected notes have no usable evidence. Remove or revise them before generating.");
    const packed = packGroundingEvidence([...assignedEvidence, ...textbookEvidence], noteEvidence);
    if (assignedEvidence.some(item => !packed.textbookEvidence.some(packedItem => packedItem.documentId === item.documentId && packedItem.chunkId === item.chunkId))) throw new Error("Assigned textbook pages exceed the bounded source budget. Select fewer pages or shorter excerpts.");
    if (!packed.textbookEvidence.length) throw new Error("No bounded textbook evidence is available for the selected scope.");
    if (scope.topicIds.some(id => !packed.textbookEvidence.some(item => item.topicId === id))) throw new Error("The selected scope exceeds the bounded textbook evidence budget. Select fewer areas.");
    const sources = [...[...books.values()].filter(item => packed.textbookEvidence.some(evidence => evidence.documentId === item.id)).map(item => source('textbook', item.id, 1, item.content_sha256, config.identity, packed.textbookEvidence.filter(evidence => evidence.documentId === item.id), { textbookId: item.textbookId, gradeId: item.gradeId })), ...notes.filter(n => packed.noteEvidence.some(e => e.documentId === n.id)).map(n => source('note', n.id, n.revision, n.content_sha256, config.identity, packed.noteEvidence.filter(e => e.documentId === n.id)))];
    const manifest: GroundingManifest = { version: selections.length > 1 ? 2 : 1, textbookId: input.textbookId, scope, sources };
    const visuals = [...new Map(textbookVisualEvidence.map(visual => [`${visual.documentId}:${visual.visualRegionId}`, visual])).values()];
    return { textbookName: [...books.values()].map(item => item.name).join("; "), manifest, contract: { ...manifest, textbookEvidence: packed.textbookEvidence, noteEvidence: packed.noteEvidence, textbookVisualEvidence: visuals } satisfies GroundingEvidence, textbookContext: { textbookId: input.textbookId, chunks: packed.textbookEvidence, visuals } };
}
export async function restoreCombinedGrounding(manifest: GroundingManifest, context: {
    gradeId: string;
    subjectId: string;
    targets: string[];
    allowedSourceGradeIds?: readonly string[];
    sourceGradeByCurriculumId?: Readonly<Record<string, string>>;
}) {
    assertPinnedScope(manifest, context.targets);
    assertPinnedSourceGrades(manifest, context.allowedSourceGradeIds ?? [context.gradeId], context.sourceGradeByCurriculumId);
    const owner = await teacherNotesContext();
    const config = embeddingConfig();
    const noteIds = manifest.sources.filter(s => s.kind === 'note').map(s => s.documentId);
    const notes = await owner.repository.list(noteIds);
    assertNoteSelection(noteIds, notes, { teacherId: owner.teacherId, gradeId: context.gradeId, subjectId: context.subjectId, textbookId: manifest.textbookId });
    const textbookEvidence: Evidence[] = [], noteEvidence: Evidence[] = [];
    for (const s of manifest.sources) {
        if (s.embeddingIdentity !== config.identity)
            throw new Error("The original embedding configuration changed.");
        let rows: Match[];
        if (s.kind === 'note') {
            const n = notes.find(n => n.id === s.documentId)!;
            if (n.revision !== s.revision || n.content_sha256 !== s.sha256)
                throw new Error("The original note revision is unavailable.");
            rows = await withAuthenticatedTransaction(owner.userId, async (c) => (await c.query<Match>(`select id,text,page_start,page_end from public.teacher_note_chunks where teacher_id=$1 and document_id=$2 and revision=$3 and id=any($4::uuid[])`, [owner.teacherId, s.documentId, s.revision, s.chunks.map(c => c.id)])).rows);
        }
        else {
            rows = await withTrustedTransaction(async (c) => (await c.query<Match>(`select c.id,c.text,c.page_start,c.page_end from public.textbook_chunks c join public.textbook_documents d on d.id=c.document_id join public.textbooks t on t.id=d.textbook_id where d.id=$1 and d.content_sha256=$2 and d.processing_status='ready' and t.id=$3 and t.grade_id=$4 and t.subject_id=$5 and (d.client1_authorized or $6) and c.id=any($7::uuid[]) and d.embedding_model=$8 and d.embedding_dimension=$9`, [s.documentId, s.sha256, s.textbookId ?? manifest.textbookId, s.gradeId ?? context.gradeId, context.subjectId, allowSamples(), s.chunks.map(c => c.id), config.model, config.dimensions])).rows);
        }
        for (const chunk of s.chunks) {
            const row = rows.find(r => r.id === chunk.id);
            if (!row)
                throw new Error("Pinned source evidence is no longer available.");
            (s.kind === 'note' ? noteEvidence : textbookEvidence).push(...evidence([row], s.documentId, chunk.topicId, s.kind === 'textbook' ? { textbookId: s.textbookId ?? manifest.textbookId, gradeId: s.gradeId ?? context.gradeId } : undefined));
        }
    }
    const visuals: RetrievedTextbookVisualEvidence[] = [];
    for (const textbookSource of manifest.sources.filter(source => source.kind === "textbook")) {
        const chunks = textbookEvidence.filter(item => item.documentId === textbookSource.documentId);
        if (!chunks.length) continue;
        const retrieved = await retrieveTextbookEvidenceContext({
            textbookId: textbookSource.textbookId ?? manifest.textbookId,
            documentId: textbookSource.documentId,
            curriculumIds: [...new Set(chunks.map(item => item.topicId))],
            query: chunks.map(item => item.text).join(" ").slice(0, 8_000),
            limit: 1,
            visualLimit: 4,
            pageRanges: chunks.map(item => ({ pageStart: item.pageStart, pageEnd: item.pageEnd })),
        });
        visuals.push(...retrieved.visuals);
    }
    return { ...manifest, textbookEvidence, noteEvidence, textbookVisualEvidence: visuals } satisfies GroundingEvidence;
}

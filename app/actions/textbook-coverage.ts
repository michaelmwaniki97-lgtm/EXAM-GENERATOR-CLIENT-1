"use server";

import { getCurriculumReadRepository } from "@/lib/curriculum-read";
import type { WizardStrand } from "@/lib/curriculum-read/contracts";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { embedTexts } from "@/lib/textbooks/embeddings";
import { embeddingConfig } from "@/lib/textbooks/embedding-config";
import { canEmbedDuringTopicBrowse } from "@/lib/textbooks/browse-policy";
import { textbookCoversTopic } from "@/lib/textbooks/coverage";
import {
  selectCurriculumMappings,
  type CurriculumMappingCandidate,
} from "@/lib/textbooks/curriculum-mapping";
import {
  detectBookTopics,
  isUsableTeacherBookOutline,
  type BookOutlineChunk,
} from "@/lib/textbooks/book-outline";
import { hasUsableDocumentHierarchy, type DocumentHierarchyNode } from "@/lib/textbooks/document-hierarchy";
import { allowDevelopmentTextbooks } from "@/lib/textbooks/publication-policy";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const allowSamples = allowDevelopmentTextbooks;

type Candidate = {
  text: string;
  page_start: number;
  page_end: number;
  similarity: number;
};

export type BookSubtopicOption = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  curriculumIds: string[];
  subtopics: BookSubtopicOption[];
};

export type BookTopicOption = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  curriculumIds: string[];
  subtopics: BookSubtopicOption[];
};

export type TextbookTopicSelection = {
  mode: "book" | "kicd";
  strands: WizardStrand[];
  bookTopics: BookTopicOption[];
};

function storedOutline(value: unknown): DocumentHierarchyNode[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as { nodes?: unknown }).nodes)) return [];
  const nodes = (value as { nodes: unknown[] }).nodes;
  const read = (raw: unknown): DocumentHierarchyNode | null => {
    if (!raw || typeof raw !== "object") return null;
    const item = raw as Partial<DocumentHierarchyNode>;
    if (typeof item.id !== "string" || typeof item.name !== "string" || !Number.isInteger(item.pageStart) || !Number.isInteger(item.pageEnd) || typeof item.accepted !== "boolean" || typeof item.confidence !== "number") return null;
    return { id: item.id, name: item.name, depth: typeof item.depth === "number" ? item.depth : 1, pageStart: item.pageStart as number, pageEnd: item.pageEnd as number, confidence: item.confidence, accepted: item.accepted, reason: typeof item.reason === "string" ? item.reason : "stored outline", evidence: Array.isArray(item.evidence) ? item.evidence : [], children: Array.isArray(item.children) ? item.children.map(read).filter((node): node is DocumentHierarchyNode => node !== null) : [] };
  };
  return nodes.map(read).filter((node): node is DocumentHierarchyNode => node !== null);
}

function bookNodes(nodes: readonly DocumentHierarchyNode[]): BookTopicOption[] {
  return nodes.filter(node => node.accepted || node.children.length > 0).map(node => ({
    id: node.id, name: node.name, pageStart: node.pageStart, pageEnd: node.pageEnd, curriculumIds: [],
    subtopics: bookNodes(node.children),
  }));
}

const STRONG_SEMANTIC_MATCH = 0.24;
const GOOD_SEMANTIC_MATCH = 0.20;
const SUPPORTING_MATCH = 0.18;

export async function listTextbookCoveredCurriculum(
  gradeId: string,
  subjectId: string,
  textbookId: string
): Promise<
  | { data: TextbookTopicSelection; error: null }
  | { data: null; error: string }
> {
  if (
    !UUID_PATTERN.test(gradeId) ||
    !UUID_PATTERN.test(subjectId)
  ) {
    return {
      data: null,
      error: "Invalid curriculum context.",
    };
  }

  let hierarchy: WizardStrand[] = [];

  try {
    const curriculum = await getCurriculumReadRepository();
    hierarchy = await curriculum.listActiveHierarchy(
      gradeId,
      subjectId
    );

    // No selected/usable textbook: ordinary KICD fallback.
    if (!textbookId || !UUID_PATTERN.test(textbookId)) {
      return {
        data: {
          mode: "kicd",
          strands: hierarchy,
          bookTopics: [],
        },
        error: null,
      };
    }

    const topicIds = hierarchy.flatMap((strand) =>
      strand.sub_strands.map((subStrand) => subStrand.id)
    );

    const document = await withTrustedTransaction(async (client) => {
      const result = await client.query<{ id: string; outline_metadata: unknown }>(
        `
        select d.id, d.outline_metadata
        from public.textbook_documents d
        join public.textbooks t
          on t.id = d.textbook_id
        where t.id = $1::uuid
          and t.grade_id = $2::uuid
          and t.subject_id = $3::uuid
          and d.processing_status = 'ready'
          and (d.client1_authorized or $4)
        order by d.processed_at desc
        limit 1
        `,
        [textbookId, gradeId, subjectId, allowSamples()]
      );

      return result.rows[0] ?? null;
    });

    if (!document) {
      return {
        data: {
          mode: "kicd",
          strands: hierarchy,
          bookTopics: [],
        },
        error: null,
      };
    }

    const persistedHierarchy = storedOutline(document.outline_metadata);
    if (hasUsableDocumentHierarchy(persistedHierarchy)) {
      // Stored document outlines contain page hierarchy but no reviewed
      // book-leaf → KICD links. Showing those leaves as selectable when an
      // active curriculum exists produces zero valid topic IDs and traps the
      // wizard. Use the canonical curriculum until such links are available.
      if (topicIds.length > 0) return { data: { mode: "kicd", strands: hierarchy, bookTopics: [] }, error: null };
      return { data: { mode: "book", strands: hierarchy, bookTopics: bookNodes(persistedHierarchy) }, error: null };
    }

    const chunks = await withTrustedTransaction(async (client) => {
      const result = await client.query<BookOutlineChunk>(
        `
        select c.text, c.page_start, c.page_end
        from public.textbook_chunks c
        where c.document_id = $1::uuid
        order by c.chunk_index
        `,
        [document.id]
      );

      return result.rows;
    });

    const detected = detectBookTopics(chunks);

    // Only expose book-derived scope when the outline is
    // sufficiently trustworthy and teacher-selectable.
    // Coarse or structurally weak outlines fall back to
    // canonical KICD instead of being shown as book truth.
    if (!isUsableTeacherBookOutline(detected)) {
      return {
        data: {
          mode: "kicd",
          strands: hierarchy,
          bookTopics: [],
        },
        error: null,
      };
    }

    /*
     * A verified textbook outline is teacher-facing source evidence in its
     * own right.  KICD mapping is deliberately optional here: Senior School
     * contexts can have a ready authorized book before their curriculum rows
     * have been loaded.  Keep the hierarchy visible with empty hidden mapping
     * ids instead of silently replacing it with another grade's curriculum.
     */
    if (!topicIds.length) {
      return {
        data: {
          mode: "book",
          strands: hierarchy,
          bookTopics: detected.map((topic) => ({
            ...topic,
            curriculumIds: [],
            subtopics: topic.subtopics.map((subtopic) => ({
              ...subtopic,
              curriculumIds: [],
              subtopics: [],
            })),
          })),
        },
        error: null,
      };
    }

    // Browsing topics must never silently spend credits in any environment.
    // A loopback embedding service may perform optional semantic mapping;
    // otherwise retain the canonical KICD hierarchy.
    if (!canEmbedDuringTopicBrowse(embeddingConfig().provider)) {
      return { data: { mode: "kicd", strands: hierarchy, bookTopics: [] }, error: null };
    }

    const topics = await curriculum.getSelectionTopics(topicIds);

    const queries = topics.map((topic) =>
      [
        topic.strands?.name ?? "",
        topic.name,
        ...topic.learning_outcomes.map(
          (outcome) => outcome.description
        ),
      ]
        .filter(Boolean)
        .join("\n")
    );

    const embeddings = await embedTexts(queries, "query");

    const mapped = detected.map((topic) => ({
      ...topic,
      curriculumIds: [] as string[],
      subtopics: topic.subtopics.map((subtopic) => ({
        ...subtopic,
        curriculumIds: [] as string[],
        subtopics: [],
      })),
    }));

    type MappableBookNode = {
      id: string;
      pageStart: number;
      pageEnd: number;
      curriculumIds: string[];
    };

    /*
     * Only the nodes the teacher can actually select
     * participate directly in curriculum mapping.
     *
     * A topic with children is represented by its children.
     * A topic without children is itself selectable.
     */
    const selectableNodes =
      mapped.flatMap<MappableBookNode>((bookTopic) =>
        bookTopic.subtopics.length > 0
          ? bookTopic.subtopics
          : [bookTopic]
      );

    const candidatesByNode =
      new Map<
        string,
        CurriculumMappingCandidate[]
      >(
        selectableNodes.map((node) => [
          node.id,
          [],
        ])
      );

    const nodeIds =
      selectableNodes.map((node) => node.id);

    const nodePageStarts =
      selectableNodes.map(
        (node) => node.pageStart
      );

    const nodePageEnds =
      selectableNodes.map(
        (node) => node.pageEnd
      );

    await withTrustedTransaction(async (client) => {
      for (
        let index = 0;
        index < topics.length;
        index += 1
      ) {
        const topic = topics[index];
        const vector =
          `[${embeddings[index].join(",")}]`;

        /*
         * Score this KICD area LOCALLY against every
         * selectable book leaf.
         *
         * Each leaf gets only its own overlapping pages.
         * This is the same page-boundary principle used by
         * generation-time RAG.
         */
        const result = await client.query<
          Candidate & {
            node_id: string;
          }
        >(
          `
          with ranges as (
            select *
            from unnest(
              $3::text[],
              $4::integer[],
              $5::integer[]
            ) as r(
              node_id,
              page_start,
              page_end
            )
          ),
          ranked as (
            select
              r.node_id,
              c.text,
              c.page_start,
              c.page_end,
              (
                1 -
                (
                  c.embedding
                  OPERATOR(extensions.<=>)
                  $2::extensions.vector
                )
              )::float8 as similarity,
              row_number() over (
                partition by r.node_id
                order by
                  c.embedding
                  OPERATOR(extensions.<=>)
                  $2::extensions.vector
              ) as evidence_rank
            from ranges r
            join public.textbook_chunks c
              on c.document_id = $1::uuid
             and c.page_start <= r.page_end
             and r.page_start <= c.page_end
          )
          select
            node_id,
            text,
            page_start,
            page_end,
            similarity
          from ranked
          where evidence_rank <= 2
          `,
          [
            document.id,
            vector,
            nodeIds,
            nodePageStarts,
            nodePageEnds,
          ]
        );

        if (!result.rows.length) {
          continue;
        }

        const topicBest = Math.max(
          ...result.rows
            .map(
              (row) =>
                Number(row.similarity)
            )
            .filter(Number.isFinite)
        );

        if (!Number.isFinite(topicBest)) {
          continue;
        }

        const byNode =
          new Map<string, Candidate[]>();

        for (const row of result.rows) {
          const list =
            byNode.get(row.node_id) ?? [];

          list.push(row);
          byNode.set(row.node_id, list);
        }

        for (const [
          nodeId,
          local,
        ] of byNode) {
          const scores = local
            .map(
              (candidate) =>
                Number(candidate.similarity)
            )
            .filter(Number.isFinite)
            .sort((a, b) => b - a);

          const best =
            scores[0] ?? -1;

          if (!Number.isFinite(best)) {
            continue;
          }

          const lexical = textbookCoversTopic(
            {
              strandName:
                topic.strands?.name ?? "",
              subStrandName: topic.name,
              outcomes:
                topic.learning_outcomes.map(
                  (outcome) =>
                    outcome.description
                ),
            },
            local.map(
              (candidate) =>
                candidate.text
            )
          );

          /*
           * Keep only candidates with at least lexical
           * support or the existing semantic support floor.
           * Final acceptance happens competitively after
           * every KICD area has been scored for this leaf.
           */
          if (
            !lexical &&
            best < SUPPORTING_MATCH
          ) {
            continue;
          }

          candidatesByNode
            .get(nodeId)
            ?.push({
              curriculumId: topic.id,
              score: best,
              lexical,
              topicBest,
            });
        }
      }
    });

    /*
     * Competition now happens BOOK LEAF → KICD,
     * instead of independently allowing every KICD
     * topic to attach itself to the same leaf.
     */
    for (const node of selectableNodes) {
      node.curriculumIds =
        selectCurriculumMappings(
          candidatesByNode.get(node.id) ?? [],
          {
            strong:
              STRONG_SEMANTIC_MATCH,
            good:
              GOOD_SEMANTIC_MATCH,
            supporting:
              SUPPORTING_MATCH,
            maxMappings: 3,
          }
        );
    }

    const bookTopics: BookTopicOption[] =
      mapped.map((bookTopic) => {
          const subtopics =
            bookTopic.subtopics.map(
              (subtopic) => ({
                ...subtopic,
                curriculumIds: [
                  ...new Set(
                    subtopic.curriculumIds
                  ),
                ],
              })
            );

          /*
           * For a parent with children, its mapping is only
           * the union of DIRECT child mappings.
           *
           * Children NEVER inherit the parent's curriculum.
           */
          const curriculumIds =
            subtopics.length > 0
              ? [
                  ...new Set(
                    subtopics.flatMap(
                      (subtopic) =>
                        subtopic.curriculumIds
                    )
                  ),
                ]
              : [
                  ...new Set(
                    bookTopic.curriculumIds
                  ),
                ];

        return {
            ...bookTopic,
            curriculumIds,
            subtopics,
        };
      });

    return {
      data: {
        mode: "book",
        // Keep KICD hierarchy available invisibly for notes,
        // review and generation validation.
        strands: hierarchy,
        bookTopics,
      },
      error: null,
    };
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[Textbook Topics] failed", error);
    }

    // Semantic book-to-curriculum mapping is an enhancement of the
    // canonical hierarchy, not a replacement for it. If that optional
    // mapping path is temporarily unavailable after the hierarchy loaded,
    // keep the teacher within the authorized textbook workflow using the
    // existing KICD topic selection.
    if (hierarchy.length > 0) {
      return {
        data: {
          mode: "kicd",
          strands: hierarchy,
          bookTopics: [],
        },
        error: null,
      };
    }

    return {
      data: null,
      error: "Could not determine topics for this textbook.",
    };
  }
}

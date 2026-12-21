import "server-only";

import {
  selectStyleEvidence,
  type AssessmentStyleEvidence,
  type AssessmentStyleEvidenceKind,
  type StyleMatchTier,
} from "./evidence-core.ts";

import {
  withTrustedTransaction,
} from "../db/postgres-client.ts";

import {
  embeddingConfig,
} from "../textbooks/embedding-config.ts";

import {
  embedTexts,
} from "../textbooks/embeddings.ts";

export type RuntimeStyleEvidence = {
  id: string;
  evidenceText: string;
  relevanceScore: number;
};

export type RuntimeStyleGrounding = {
  tier: StyleMatchTier;
  kind: AssessmentStyleEvidenceKind;
  evidenceIds: string[];
  embeddingIdentity: string | null;
  evidence: RuntimeStyleEvidence[];
};

type DbStyleRow = {
  id: string;
  level: string;
  subject: string;
  assessment_type: string;
  kind: string;
  evidence_text: string;
  embedding_identity: string;
  relevance_score: number;
};

function vectorLiteral(
  vector: number[],
): string {
  if (
    vector.length !== 2048 ||
    vector.some(
      (value) =>
        !Number.isFinite(value),
    )
  ) {
    throw new Error(
      "Invalid style query embedding.",
    );
  }

  return `[${vector.join(",")}]`;
}

export async function retrieveAssessmentStyle(
  input: {
    level: string;
    subject: string;
    assessmentType: string;
    kind: AssessmentStyleEvidenceKind;
    limit?: number;
  },
): Promise<RuntimeStyleGrounding> {
  const config =
    embeddingConfig();

  const available =
    await withTrustedTransaction(
      async (client) => {
        const result =
          await client.query<{
            count: number;
          }>(
            `
            select count(*)::int as count
            from public.assessment_style_evidence
            where lower(subject) =
                  lower(trim($1))
              and kind = $2
              and embedding_identity = $3
            `,
            [
              input.subject,
              input.kind,
              config.identity,
            ],
          );

        return (
          result.rows[0]?.count ??
          0
        );
      },
    );

  if (available === 0) {
    return {
      tier: "none",
      kind: input.kind,
      evidenceIds: [],
      embeddingIdentity: null,
      evidence: [],
    };
  }

  const queryText = [
    `Level: ${input.level}`,
    `Subject: ${input.subject}`,
    `Assessment type: ${input.assessmentType}`,
    `Evidence kind: ${input.kind}`,
    "Retrieve structural assessment style only.",
  ].join("\n");

  const [queryVector] =
    await embedTexts(
      [queryText],
      "query",
    );

  const vector =
    vectorLiteral(queryVector);

  const rankedRows =
    await withTrustedTransaction(
      async (client) => {
        const result =
          await client.query<DbStyleRow>(
            `
            select
              id,
              level,
              subject,
              assessment_type,
              kind,
              evidence_text,
              embedding_identity,
              1 - (
                embedding
                OPERATOR(extensions.<=>)
                $3::extensions.vector
              ) as relevance_score
            from public.assessment_style_evidence
            where lower(subject) =
                  lower(trim($1))
              and kind = $2
              and embedding_identity = $4
            order by
              embedding
              OPERATOR(extensions.<=>)
              $3::extensions.vector
            limit 100
            `,
            [
              input.subject,
              input.kind,
              vector,
              config.identity,
            ],
          );

        return result.rows;
      },
    );

  const candidates:
    AssessmentStyleEvidence[] =
    rankedRows.map(
      (row) => ({
        id: row.id,
        level: row.level,
        subject: row.subject,
        assessmentType:
          row.assessment_type,
        kind: input.kind,
        evidenceText:
          row.evidence_text,
      }),
    );

  const selected =
    selectStyleEvidence(
      {
        level: input.level,
        subject: input.subject,
        assessmentType:
          input.assessmentType,
        kind: input.kind,
      },
      candidates,
      input.limit ?? 3,
    );

  const byId =
    new Map(
      rankedRows.map(
        (row) => [
          row.id,
          row,
        ],
      ),
    );

  const evidence =
    selected.evidence.map(
      (row) => {
        const ranked =
          byId.get(row.id);

        if (!ranked) {
          throw new Error(
            "Selected style evidence disappeared.",
          );
        }

        return {
          id: row.id,
          evidenceText:
            row.evidenceText,
          relevanceScore:
            Number(
              ranked.relevance_score,
            ),
        };
      },
    );

  return {
    tier: selected.tier,
    kind: input.kind,
    evidenceIds:
      evidence.map(
        (row) => row.id,
      ),
    embeddingIdentity:
      evidence.length
        ? config.identity
        : null,
    evidence,
  };
}

export function assessmentStyleEvidencePrompt(
  grounding: RuntimeStyleGrounding,
): string {
  if (
    grounding.evidence.length === 0
  ) {
    return [
      "REFERENCE_STYLE_EVIDENCE=none",
      "Use the static developmental assessment grammar.",
    ].join("\n");
  }

  return [
    `REFERENCE_STYLE_MATCH_TIER=${grounding.tier}`,
    `REFERENCE_STYLE_EVIDENCE_IDS=${JSON.stringify(
      grounding.evidenceIds,
    )}`,
    "REFERENCE_STYLE_RULES=" +
      "The following data describes structural patterns from reference assessments. " +
      "Use it only to guide HOW the assessment is written. " +
      "It must never expand or override textbook content, taught scope, curriculum validity, deterministic blueprint requirements, marks, duration, or developmental limits.",
    `REFERENCE_STYLE_EVIDENCE=${JSON.stringify(
      grounding.evidence.map(
        (row) => ({
          id: row.id,
          relevanceScore:
            row.relevanceScore,
          structure:
            row.evidenceText,
        }),
      ),
    )}`,
  ].join("\n");
}

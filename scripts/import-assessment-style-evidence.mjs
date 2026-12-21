import { readFile } from "node:fs/promises";
import path from "node:path";

import { withTrustedTransaction } from "../lib/db/postgres-client.ts";
import { embeddingConfig } from "../lib/textbooks/embedding-config.ts";
import { embedTexts } from "../lib/textbooks/embeddings.ts";

const ROOT = process.cwd();

const DATA_FILE = path.join(
  ROOT,
  "tmp",
  "assessment-style-curated-v1",
  "style-evidence-curated.json",
);

const MANIFEST_FILE = path.join(
  ROOT,
  "tmp",
  "assessment-style-curated-v1",
  "manifest.json",
);

const APPLY =
  process.argv.includes("--apply");

const VERSION =
  "assessment-style-curated-v1";

const BATCH_SIZE = 24;

function parseJson(text) {
  return JSON.parse(
    text.replace(/^\uFEFF/, ""),
  );
}

function assertString(
  value,
  name,
  min = 1,
  max = 5000,
) {
  if (
    typeof value !== "string" ||
    value.length < min ||
    value.length > max
  ) {
    throw new Error(
      `Invalid ${name}.`,
    );
  }

  return value;
}

function validate(row, index) {
  if (
    !row ||
    typeof row !== "object"
  ) {
    throw new Error(
      `Row ${index} is not an object.`,
    );
  }

  if (
    !/^style_[0-9a-f]{24}$/.test(
      row.id,
    )
  ) {
    throw new Error(
      `Row ${index} has invalid id.`,
    );
  }

  if (
    !/^[0-9a-f]{64}$/.test(
      row.contentSha256,
    )
  ) {
    throw new Error(
      `Row ${index} has invalid SHA-256.`,
    );
  }

  if (
    ![
      "question_paper",
      "marking_scheme",
    ].includes(row.kind)
  ) {
    throw new Error(
      `Row ${index} has invalid kind.`,
    );
  }

  if (
    !["school", "kcse"].includes(
      row.sourceFamily,
    )
  ) {
    throw new Error(
      `Row ${index} has invalid source family.`,
    );
  }

  assertString(
    row.level,
    `row ${index} level`,
    3,
    40,
  );

  assertString(
    row.subject,
    `row ${index} subject`,
    2,
    100,
  );

  assertString(
    row.assessmentType,
    `row ${index} assessmentType`,
    2,
    60,
  );

  assertString(
    row.evidenceText,
    `row ${index} evidenceText`,
    40,
    5000,
  );

  if (
    !row.features ||
    typeof row.features !== "object" ||
    Array.isArray(row.features)
  ) {
    throw new Error(
      `Row ${index} has invalid features.`,
    );
  }

  if (
    row.kind === "question_paper"
  ) {
    const f = row.features;

    if (
      Number(f.itemCount) < 3 ||
      Number(f.promptWords?.count) < 3 ||
      Number(f.wordCount) < 50
    ) {
      throw new Error(
        `Curated question paper ${row.id} failed the quality gate.`,
      );
    }
  }

  return row;
}

function vectorLiteral(vector) {
  if (
    !Array.isArray(vector) ||
    vector.length !== 2048 ||
    vector.some(
      (value) =>
        !Number.isFinite(value),
    )
  ) {
    throw new Error(
      "Invalid embedding vector.",
    );
  }

  return `[${vector.join(",")}]`;
}

const evidence =
  parseJson(
    await readFile(
      DATA_FILE,
      "utf8",
    ),
  );

const manifest =
  parseJson(
    await readFile(
      MANIFEST_FILE,
      "utf8",
    ),
  );

if (!Array.isArray(evidence)) {
  throw new Error(
    "Curated evidence must be an array.",
  );
}

const rows =
  evidence.map(validate);

const ids =
  new Set(
    rows.map((row) => row.id),
  );

if (ids.size !== rows.length) {
  throw new Error(
    "Duplicate style evidence IDs.",
  );
}

if (
  manifest.TotalEvidenceRecords != null &&
  Number(
    manifest.TotalEvidenceRecords,
  ) !== rows.length
) {
  throw new Error(
    "Manifest count does not match curated evidence.",
  );
}

const questionCount =
  rows.filter(
    (row) =>
      row.kind ===
      "question_paper",
  ).length;

const markingCount =
  rows.filter(
    (row) =>
      row.kind ===
      "marking_scheme",
  ).length;

console.log({
  mode: APPLY
    ? "apply"
    : "dry-run",
  records: rows.length,
  questionPapers:
    questionCount,
  markingSchemes:
    markingCount,
  version: VERSION,
});

if (!APPLY) {
  console.log(
    "STYLE IMPORT DRY RUN CLEAN ✅",
  );

  process.exit(0);
}

const config =
  embeddingConfig();

const vectors = [];

for (
  let offset = 0;
  offset < rows.length;
  offset += BATCH_SIZE
) {
  const batch =
    rows.slice(
      offset,
      offset + BATCH_SIZE,
    );

  console.log(
    `Embedding ${
      offset + 1
    }-${
      offset + batch.length
    } of ${rows.length}`,
  );

  const batchVectors =
    await embedTexts(
      batch.map(
        (row) =>
          row.evidenceText,
      ),
      "passage",
    );

  vectors.push(
    ...batchVectors,
  );
}

if (
  vectors.length !==
  rows.length
) {
  throw new Error(
    "Embedding count mismatch.",
  );
}

await withTrustedTransaction(
  async (client) => {
    for (
      let index = 0;
      index < rows.length;
      index++
    ) {
      const row =
        rows[index];

      const embedding =
        vectorLiteral(
          vectors[index],
        );

      await client.query(
        `
        insert into public.assessment_style_evidence (
          id,
          level,
          subject,
          assessment_type,
          kind,
          source_family,
          source_year,
          paper,
          source_sha256,
          extractor_version,
          evidence_text,
          features,
          embedding_model,
          embedding_identity,
          embedding_dimension,
          embedding,
          updated_at
        )
        values (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11,
          $12::jsonb,
          $13,
          $14,
          $15,
          $16::extensions.vector,
          now()
        )
        on conflict (id)
        do update set
          level = excluded.level,
          subject = excluded.subject,
          assessment_type =
            excluded.assessment_type,
          kind = excluded.kind,
          source_family =
            excluded.source_family,
          source_year =
            excluded.source_year,
          paper = excluded.paper,
          source_sha256 =
            excluded.source_sha256,
          extractor_version =
            excluded.extractor_version,
          evidence_text =
            excluded.evidence_text,
          features =
            excluded.features,
          embedding_model =
            excluded.embedding_model,
          embedding_identity =
            excluded.embedding_identity,
          embedding_dimension =
            excluded.embedding_dimension,
          embedding =
            excluded.embedding,
          updated_at = now()
        `,
        [
          row.id,
          row.level,
          row.subject,
          row.assessmentType,
          row.kind,
          row.sourceFamily,
          row.year ?? null,
          row.paper ?? null,
          row.contentSha256,
          VERSION,
          row.evidenceText,
          JSON.stringify(
            row.features,
          ),
          config.model,
          config.identity,
          config.dimensions,
          embedding,
        ],
      );
    }

    const importedIds =
      rows.map(
        (row) => row.id,
      );

    await client.query(
      `
      delete from public.assessment_style_evidence
      where extractor_version = $1
        and not (
          id = any($2::text[])
        )
      `,
      [
        VERSION,
        importedIds,
      ],
    );
  },
);

const verification =
  await withTrustedTransaction(
    async (client) => {
      const counts =
        await client.query(
          `
          select
            count(*)::int as total,
            count(*) filter (
              where kind='question_paper'
            )::int as question_papers,
            count(*) filter (
              where kind='marking_scheme'
            )::int as marking_schemes,
            count(*) filter (
              where embedding_dimension=2048
            )::int as vectors_2048
          from public.assessment_style_evidence
          where extractor_version=$1
          `,
          [VERSION],
        );

      return counts.rows[0];
    },
  );

console.log(
  "\n=== STYLE DB VERIFY ===",
);

console.log(
  verification,
);

if (
  verification.total !==
    rows.length ||
  verification.vectors_2048 !==
    rows.length
) {
  throw new Error(
    "Database verification failed.",
  );
}

console.log(
  "\nASSESSMENT STYLE EVIDENCE IMPORT CLEAN ✅",
);

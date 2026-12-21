import fs from "node:fs";
import path from "node:path";
import pg from "pg";

import {
  validateCurriculumDocument
} from "./validate-curriculum-data.mjs";

import {
  buildCurriculumImportPlan
} from "./lib/curriculum-import-plan.mjs";

const APPLY =
  process.argv.includes("--apply");

const candidatePath =
  path.resolve(
    "curriculum/official/grade-10-core-mathematics.json"
  );

const connectionString =
  process.env.LOCAL_DATABASE_ADMIN_URL ??
  process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "No LOCAL_DATABASE_ADMIN_URL or DATABASE_URL found."
  );
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function getContextForeignKey(client) {
  const result = await client.query(`
    select
      ccu.table_schema as foreign_schema,
      ccu.table_name as foreign_table,
      ccu.column_name as foreign_column
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.constraint_schema = kcu.constraint_schema
    join information_schema.constraint_column_usage ccu
      on ccu.constraint_name = tc.constraint_name
     and ccu.constraint_schema = tc.constraint_schema
    where tc.constraint_type = 'FOREIGN KEY'
      and tc.table_schema = 'public'
      and tc.table_name = 'strands'
      and kcu.column_name = 'context_id'
    limit 1
  `);

  return result.rows[0] ?? null;
}

async function main() {
  console.log(
    "=== TARGETED GRADE 10 CORE MATHEMATICS IMPORT ==="
  );

  console.log(
    APPLY
      ? "MODE: APPLY"
      : "MODE: DRY RUN"
  );

  assert(
    fs.existsSync(candidatePath),
    `Candidate missing: ${candidatePath}`
  );

  const document =
    JSON.parse(
      fs.readFileSync(
        candidatePath,
        "utf8"
      )
    );

  const errors =
    validateCurriculumDocument(
      document
    );

  assert(
    errors.length === 0,
    "Candidate validation failed:\n" +
      errors.join("\n")
  );

  const client =
    new pg.Client({
      connectionString
    });

  await client.connect();

  try {
    const [
      subjectsResult,
      gradesResult
    ] = await Promise.all([
      client.query(`
        select id, name
        from public.subjects
        order by name
      `),

      client.query(`
        select id, name
        from public.grades
        order by sort_order, name
      `)
    ]);

    const plan =
      buildCurriculumImportPlan({
        entries: [
          {
            file: candidatePath,
            document
          }
        ],

        unavailableRecords: [],

        liveSubjects:
          subjectsResult.rows,

        liveGrades:
          gradesResult.rows,

        preconditions: {
          target:
            "grade-10-core-mathematics",

          generated_at:
            new Date().toISOString()
        }
      });

    assert(
      plan.contexts.length === 1,
      "Expected exactly 1 context."
    );

    assert(
      plan.strands.length === 3,
      "Expected exactly 3 strands."
    );

    assert(
      plan.sub_strands.length === 9,
      "Expected exactly 9 sub-strands."
    );

    const grade10 =
      gradesResult.rows.find(
        (row) =>
          row.name === "Grade 10"
      );

    const legacySubject =
      subjectsResult.rows.find(
        (row) =>
          row.name === "Mathematics"
      );

    const coreSubject =
      subjectsResult.rows.find(
        (row) =>
          row.name === "Core Mathematics"
      );

    assert(
      grade10,
      "Grade 10 missing."
    );

    assert(
      legacySubject,
      "Legacy Mathematics missing."
    );

    assert(
      coreSubject,
      "Core Mathematics missing."
    );

    const state =
      await client.query(
        `
          select
            sub.name as subject,
            count(
              distinct st.id
            ) filter (
              where st.is_active = true
            )::int as active_strands,

            count(
              distinct tb.id
            )::int as textbooks,

            count(
              distinct e.id
            )::int as exams

          from public.subjects sub

          left join public.strands st
            on st.subject_id = sub.id
           and st.grade_id = $1::uuid

          left join public.textbooks tb
            on tb.subject_id = sub.id
           and tb.grade_id = $1::uuid

          left join public.exams e
            on e.subject_id = sub.id
           and e.grade_id = $1::uuid

          where sub.id in (
            $2::uuid,
            $3::uuid
          )

          group by
            sub.id,
            sub.name

          order by sub.name
        `,
        [
          grade10.id,
          legacySubject.id,
          coreSubject.id
        ]
      );

    console.log(
      "\n=== CURRENT STATE ==="
    );

    console.table(
      state.rows
    );

    const legacy =
      state.rows.find(
        (row) =>
          row.subject === "Mathematics"
      );

    const core =
      state.rows.find(
        (row) =>
          row.subject ===
          "Core Mathematics"
      );

    assert(
      legacy,
      "Legacy Mathematics state missing."
    );

    assert(
      core,
      "Core Mathematics state missing."
    );

    /*
      Accept either:

      BEFORE:
        legacy active = 5
        legacy textbooks = 1
        legacy exams = 0
        core active = 0
        core textbooks = 0

      or already-applied:
        legacy active = 0
        legacy textbooks = 0
        core active = 3
        core textbooks = 1
    */

    const baselineState =
      Number(
        legacy.active_strands
      ) === 5 &&
      Number(
        legacy.textbooks
      ) === 1 &&
      Number(
        legacy.exams
      ) === 0 &&
      Number(
        core.active_strands
      ) === 0 &&
      Number(
        core.textbooks
      ) === 0 &&
      Number(
        core.exams
      ) === 0;

    const appliedState =
      Number(
        legacy.active_strands
      ) === 0 &&
      Number(
        legacy.textbooks
      ) === 0 &&
      Number(
        core.active_strands
      ) === 3 &&
      Number(
        core.textbooks
      ) === 1 &&
      Number(
        core.exams
      ) === 0;

    assert(
      baselineState ||
      appliedState,
      "Safety stop: Grade 10 Mathematics state differs from the verified preflight."
    );

    const contextFk =
      await getContextForeignKey(
        client
      );

    console.log(
      "\n=== CONTEXT FK ==="
    );

    console.log(
      contextFk ??
      "No strands.context_id foreign key."
    );

    const contextColumns =
      await client.query(`
        select
          column_name,
          is_nullable,
          column_default
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'curriculum_contexts'
        order by ordinal_position
      `);

    console.log(
      "\n=== CURRICULUM CONTEXT TABLE ==="
    );

    if (
      contextColumns.rows.length
    ) {
      console.table(
        contextColumns.rows
      );
    } else {
      console.log(
        "No public.curriculum_contexts table."
      );
    }

    console.log(
      "\n=== PLANNED SWAP ==="
    );

    console.log({
      deactivateLegacyStrands:
        Number(
          legacy.active_strands
        ),

      moveTextbooks:
        Number(
          legacy.textbooks
        ),

      activateCoreStrands:
        plan.strands.length,

      createCoreSubStrands:
        plan.sub_strands.length,

      examsToMove:
        Number(
          legacy.exams
        )
    });

    if (!APPLY) {
      console.log(
        "\nDRY RUN COMPLETE - DATABASE UNCHANGED."
      );

      return;
    }

    const textbookId =
      "edf28cbc-b8ad-4b14-9408-c937f2beb16e";

    // -------------------------------------------------------
    // Backup affected DB rows BEFORE writes
    // -------------------------------------------------------

    const teacherNotesTable =
      await client.query(
        `
          select exists (
            select 1
            from information_schema.tables
            where table_schema = 'public'
              and table_name = 'teacher_note_documents'
          ) as exists
        `
      );

    const hasTeacherNotes =
      teacherNotesTable.rows[0]?.exists === true;

    const strandBackup =
      await client.query(
        `
          select *
          from public.strands
          where grade_id = $1::uuid
            and subject_id in (
              $2::uuid,
              $3::uuid
            )
          order by subject_id, sort_order, id
        `,
        [
          grade10.id,
          legacySubject.id,
          coreSubject.id
        ]
      );

    const subStrandBackup =
      await client.query(
        `
          select ss.*
          from public.sub_strands ss
          join public.strands st
            on st.id = ss.strand_id
          where st.grade_id = $1::uuid
            and st.subject_id in (
              $2::uuid,
              $3::uuid
            )
          order by ss.strand_id, ss.sort_order, ss.id
        `,
        [
          grade10.id,
          legacySubject.id,
          coreSubject.id
        ]
      );

    const outcomeBackup =
      await client.query(
        `
          select lo.*
          from public.learning_outcomes lo
          join public.sub_strands ss
            on ss.id = lo.sub_strand_id
          join public.strands st
            on st.id = ss.strand_id
          where st.grade_id = $1::uuid
            and st.subject_id in (
              $2::uuid,
              $3::uuid
            )
          order by lo.sub_strand_id, lo.sort_order, lo.id
        `,
        [
          grade10.id,
          legacySubject.id,
          coreSubject.id
        ]
      );

    const objectiveBackup =
      await client.query(
        `
          select so.*
          from public.strand_objectives so
          join public.strands st
            on st.id = so.strand_id
          where st.grade_id = $1::uuid
            and st.subject_id in (
              $2::uuid,
              $3::uuid
            )
          order by so.strand_id, so.sort_order, so.id
        `,
        [
          grade10.id,
          legacySubject.id,
          coreSubject.id
        ]
      );

    const textbookBackup =
      await client.query(
        `
          select *
          from public.textbooks
          where id = $1::uuid
        `,
        [textbookId]
      );

    let teacherNoteBackup = [];

    if (hasTeacherNotes) {
      const result =
        await client.query(
          `
            select *
            from public.teacher_note_documents
            where textbook_id = $1::uuid
          `,
          [textbookId]
        );

      teacherNoteBackup =
        result.rows;
    }

    const backupDirectory =
      "tmp/curriculum-backups";

    fs.mkdirSync(
      backupDirectory,
      {
        recursive: true
      }
    );

    const backupPath =
      backupDirectory +
      "/grade10-core-math-db-before-" +
      Date.now() +
      ".json";

    fs.writeFileSync(
      backupPath,
      JSON.stringify(
        {
          createdAt:
            new Date().toISOString(),

          grade:
            grade10,

          legacySubject,
          coreSubject,

          strands:
            strandBackup.rows,

          subStrands:
            subStrandBackup.rows,

          learningOutcomes:
            outcomeBackup.rows,

          strandObjectives:
            objectiveBackup.rows,

          textbooks:
            textbookBackup.rows,

          teacherNoteDocuments:
            teacherNoteBackup
        },
        null,
        2
      ),
      "utf8"
    );

    console.log(
      "\nBackup written:",
      backupPath
    );

    // -------------------------------------------------------
    // Atomic targeted swap
    // -------------------------------------------------------

    await client.query("BEGIN");

    try {
      const exams =
        await client.query(
          `
            select count(*)::int as count
            from public.exams
            where grade_id = $1::uuid
              and subject_id = $2::uuid
          `,
          [
            grade10.id,
            legacySubject.id
          ]
        );

      assert(
        Number(
          exams.rows[0]?.count ?? 0
        ) === 0,
        "Safety stop: Grade 10 Mathematics now has exams."
      );

      // Retire the approximate Grade 10 Mathematics
      // curriculum without deleting its historical rows.
      const deactivated =
        await client.query(
          `
            update public.strands
            set is_active = false
            where grade_id = $1::uuid
              and subject_id = $2::uuid
              and is_active = true
            returning id
          `,
          [
            grade10.id,
            legacySubject.id
          ]
        );

      if (baselineState) {
        assert(
          deactivated.rowCount === 5,
          "Expected exactly 5 legacy Mathematics strands to deactivate."
        );
      }

      // Insert/update the official KICD Core Mathematics
      // strands generated by the verified curriculum planner.
      for (const row of plan.strands) {
        await client.query(
          `
            insert into public.strands (
              id,
              grade_id,
              subject_id,
              name,
              sort_order,
              source_code,
              verification_status,
              outcome_status,
              source_ref,
              source_metadata,
              is_active
            )
            values (
              $1::uuid,
              $2::uuid,
              $3::uuid,
              $4,
              $5,
              $6,
              $7,
              $8,
              $9,
              $10::jsonb,
              true
            )
            on conflict (id)
            do update set
              grade_id =
                excluded.grade_id,

              subject_id =
                excluded.subject_id,

              name =
                excluded.name,

              sort_order =
                excluded.sort_order,

              source_code =
                excluded.source_code,

              verification_status =
                excluded.verification_status,

              outcome_status =
                excluded.outcome_status,

              source_ref =
                excluded.source_ref,

              source_metadata =
                excluded.source_metadata,

              is_active = true
          `,
          [
            row.id,
            row.grade_id,
            row.subject_id,
            row.name,
            row.sort_order,
            row.source_code,
            row.verification_status,
            row.outcome_status,
            row.source_ref,
            JSON.stringify(
              row.source_metadata ?? {}
            )
          ]
        );
      }

      // Insert/update official KICD sub-strands.
      for (
        const row
        of plan.sub_strands
      ) {
        await client.query(
          `
            insert into public.sub_strands (
              id,
              strand_id,
              name,
              sort_order,
              source_code,
              verification_status,
              outcome_status,
              source_ref,
              source_metadata
            )
            values (
              $1::uuid,
              $2::uuid,
              $3,
              $4,
              $5,
              $6,
              $7,
              $8,
              $9::jsonb
            )
            on conflict (id)
            do update set
              strand_id =
                excluded.strand_id,

              name =
                excluded.name,

              sort_order =
                excluded.sort_order,

              source_code =
                excluded.source_code,

              verification_status =
                excluded.verification_status,

              outcome_status =
                excluded.outcome_status,

              source_ref =
                excluded.source_ref,

              source_metadata =
                excluded.source_metadata
          `,
          [
            row.id,
            row.strand_id,
            row.name,
            row.sort_order,
            row.source_code,
            row.verification_status,
            row.outcome_status,
            row.source_ref,
            JSON.stringify(
              row.source_metadata ?? {}
            )
          ]
        );
      }

      // Move the already-ingested Grade 10 maths book
      // from the legacy generic subject to Core Mathematics.
      const movedTextbook =
        await client.query(
          `
            update public.textbooks
            set subject_id = $1::uuid
            where id = $2::uuid
              and grade_id = $3::uuid
              and subject_id in (
                $4::uuid,
                $1::uuid
              )
            returning id, subject_id
          `,
          [
            coreSubject.id,
            textbookId,
            grade10.id,
            legacySubject.id
          ]
        );

      assert(
        movedTextbook.rowCount === 1,
        "Expected exactly one Grade 10 maths textbook to move."
      );

      // Teacher notes carry their own subject_id,
      // so keep them consistent if any exist.
      let movedTeacherNotes = 0;

      if (hasTeacherNotes) {
        const result =
          await client.query(
            `
              update public.teacher_note_documents
              set subject_id = $1::uuid
              where textbook_id = $2::uuid
                and grade_id = $3::uuid
                and subject_id in (
                  $4::uuid,
                  $1::uuid
                )
            `,
            [
              coreSubject.id,
              textbookId,
              grade10.id,
              legacySubject.id
            ]
          );

        movedTeacherNotes =
          result.rowCount;
      }

      // -----------------------------------------------------
      // Verification BEFORE COMMIT
      // -----------------------------------------------------

      const legacyCheck =
        await client.query(
          `
            select count(*)::int as count
            from public.strands
            where grade_id = $1::uuid
              and subject_id = $2::uuid
              and is_active = true
          `,
          [
            grade10.id,
            legacySubject.id
          ]
        );

      assert(
        Number(
          legacyCheck.rows[0]?.count
        ) === 0,
        "Legacy Grade 10 Mathematics is still active."
      );

      const coreCheck =
        await client.query(
          `
            select
              count(
                distinct st.id
              )::int as strands,

              count(
                distinct ss.id
              )::int as sub_strands,

              bool_and(
                st.verification_status =
                  'verified_official'
              ) as strands_verified,

              bool_and(
                st.source_ref =
                  'curriculum/official/grade-10-core-mathematics.json'
              ) as strands_sourced,

              bool_and(
                ss.verification_status =
                  'verified_official'
              ) as sub_strands_verified

            from public.strands st

            left join public.sub_strands ss
              on ss.strand_id = st.id

            where st.grade_id = $1::uuid
              and st.subject_id = $2::uuid
              and st.is_active = true
          `,
          [
            grade10.id,
            coreSubject.id
          ]
        );

      const verified =
        coreCheck.rows[0];

      assert(
        Number(
          verified.strands
        ) === 3,
        "Expected 3 active Core Mathematics strands."
      );

      assert(
        Number(
          verified.sub_strands
        ) === 9,
        "Expected 9 Core Mathematics sub-strands."
      );

      assert(
        verified.strands_verified === true,
        "Core Mathematics strands are not all verified_official."
      );

      assert(
        verified.strands_sourced === true,
        "Core Mathematics strand source_ref mismatch."
      );

      assert(
        verified.sub_strands_verified === true,
        "Core Mathematics sub-strands are not all verified_official."
      );

      const textbookCheck =
        await client.query(
          `
            select
              tb.id,
              sub.name as subject
            from public.textbooks tb
            join public.subjects sub
              on sub.id = tb.subject_id
            where tb.id = $1::uuid
          `,
          [textbookId]
        );

      assert(
        textbookCheck.rows.length === 1 &&
        textbookCheck.rows[0].subject ===
          "Core Mathematics",
        "Textbook subject migration failed."
      );

      if (hasTeacherNotes) {
        const mismatchedNotes =
          await client.query(
            `
              select count(*)::int as count
              from public.teacher_note_documents
              where textbook_id = $1::uuid
                and subject_id <> $2::uuid
            `,
            [
              textbookId,
              coreSubject.id
            ]
          );

        assert(
          Number(
            mismatchedNotes.rows[0]?.count
          ) === 0,
          "Teacher-note subject references are inconsistent."
        );
      }

      await client.query("COMMIT");

      console.log(
        "\n=== TARGETED IMPORT COMPLETE ==="
      );

      console.log({
        legacyStrandsDeactivated:
          deactivated.rowCount,

        officialStrands:
          Number(
            verified.strands
          ),

        officialSubStrands:
          Number(
            verified.sub_strands
          ),

        textbookMoved:
          movedTextbook.rowCount,

        teacherNotesRemapped:
          movedTeacherNotes,

        backup:
          backupPath
      });

    } catch (error) {
      await client.query(
        "ROLLBACK"
      );

      throw error;
    }

  } finally {
    await client.end();
  }
}

main().catch(
  (error) => {
    console.error(
      "\nTARGETED IMPORT FAILED."
    );

    console.error(
      error instanceof Error
        ? error.stack ??
          error.message
        : error
    );

    process.exitCode = 1;
  }
);

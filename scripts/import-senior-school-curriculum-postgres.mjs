import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import pg from "pg";

import { validateCurriculumDocument } from "./validate-curriculum-data.mjs";
import { buildCurriculumImportPlan } from "./lib/curriculum-import-plan.mjs";

const { Client } = pg;
const SENIOR_GRADES = new Set(["Grade 10", "Grade 11", "Grade 12"]);
const APPLY = process.argv.includes("--apply");
const fileIndex = process.argv.indexOf("--file");
const file = fileIndex === -1 ? undefined : process.argv[fileIndex + 1];

function assert(value, message) {
  if (!value) throw new Error(message);
}

function normalized(value) {
  return String(value).trim().toLocaleLowerCase("en");
}

function isLocal(connectionString) {
  const host = new URL(connectionString).hostname.replace(/^\[|\]$/g, "");
  return new Set(["localhost", "127.0.0.1", "::1"]).has(normalized(host));
}

async function columns(client, table) {
  const { rows } = await client.query(
    `select a.attname as name
       from pg_catalog.pg_attribute a
       join pg_catalog.pg_class c on c.oid = a.attrelid
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = $1
        and a.attnum > 0 and not a.attisdropped`,
    [table],
  );
  return new Set(rows.map((row) => row.name));
}

async function requireSchema(client) {
  const strands = await columns(client, "strands");
  const required = [
    "id", "grade_id", "subject_id", "name", "sort_order", "source_code",
    "verification_status", "outcome_status", "source_ref", "source_metadata",
    "is_active", "curriculum_import_id",
  ];
  assert(!strands.has("context_id"), "Safety stop: this importer requires Client1 schema without strands.context_id.");
  assert(required.every((name) => strands.has(name)), "strands is missing verified-curriculum import columns.");
  const subStrands = await columns(client, "sub_strands");
  assert(["id", "strand_id", "name", "sort_order", "source_code", "verification_status", "outcome_status", "source_ref", "source_metadata", "curriculum_import_id"].every((name) => subStrands.has(name)), "sub_strands is missing verified-curriculum import columns.");
  assert((await columns(client, "curriculum_imports")).has("id"), "curriculum_imports migration has not been applied.");
}

async function getExactContext(client, document) {
  const [{ rows: grades }, { rows: subjects }] = await Promise.all([
    client.query("select id, name from public.grades where lower(name) = lower($1)", [document.grade]),
    client.query("select id, name from public.subjects where lower(name) = lower($1)", [document.subject]),
  ]);
  assert(grades.length === 1, `Expected one live grade named ${document.grade}.`);
  assert(subjects.length === 1, `Expected one live subject named ${document.subject}.`);
  return { grade: grades[0], subject: subjects[0] };
}

async function writeBackup(client, target, context) {
  const { rows: strands } = await client.query(
    "select * from public.strands where grade_id = $1 and subject_id = $2 order by id",
    [context.grade.id, context.subject.id],
  );
  const { rows: subStrands } = await client.query(
    `select ss.* from public.sub_strands ss join public.strands s on s.id = ss.strand_id
      where s.grade_id = $1 and s.subject_id = $2 order by ss.id`,
    [context.grade.id, context.subject.id],
  );
  const directory = path.resolve("tmp/curriculum-backups");
  await mkdir(directory, { recursive: true });
  const backup = path.join(directory, `${target.grade.toLowerCase().replaceAll(" ", "-")}-${target.subject.toLowerCase().replaceAll(" ", "-")}-${Date.now()}.json`);
  await writeFile(backup, JSON.stringify({ createdAt: new Date().toISOString(), context, strands, subStrands }, null, 2));
  return backup;
}

async function main() {
  assert(file, "Usage: node --env-file=.env.local scripts/import-senior-school-curriculum-postgres.mjs --file <json> [--apply]");
  const candidate = path.resolve(file);
  const document = JSON.parse(await readFile(candidate, "utf8"));
  const errors = validateCurriculumDocument(document);
  assert(errors.length === 0, `Candidate validation failed:\n${errors.join("\n")}`);
  assert(document.educationSystem === "CBC" && SENIOR_GRADES.has(document.grade), "Only CBC Grades 10-12 candidates may be imported.");
  const connectionString = process.env.LOCAL_DATABASE_ADMIN_URL?.trim() || process.env.DATABASE_URL?.trim();
  assert(connectionString, "LOCAL_DATABASE_ADMIN_URL or DATABASE_URL is required.");
  assert(isLocal(connectionString), "Safety stop: senior-school importer only writes to a local database.");

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await requireSchema(client);
    const context = await getExactContext(client, document);
    const plan = buildCurriculumImportPlan({
      entries: [{ file: candidate, document }], unavailableRecords: [],
      liveSubjects: [context.subject], liveGrades: [context.grade],
      preconditions: { target: `${document.grade}/${document.subject}` },
    });
    assert(plan.strands.length === document.strands.length, "Planner strand count mismatch.");
    assert(plan.sub_strands.length === document.strands.reduce((count, strand) => count + strand.subStrands.length, 0), "Planner sub-strand count mismatch.");
    console.log(JSON.stringify({ mode: APPLY ? "apply" : "dry-run", grade: document.grade, subject: document.subject, strands: plan.strands.length, subStrands: plan.sub_strands.length, source: document.source.officialDocument }, null, 2));
    if (!APPLY) return;

    const backup = await writeBackup(client, document, context);
    await client.query("begin");
    try {
      const { rows: activeVerified } = await client.query(
        `select id from public.strands where grade_id = $1 and subject_id = $2 and is_active
           and verification_status <> 'unverified' and source_ref <> $3`,
        [context.grade.id, context.subject.id, plan.strands[0].source_ref],
      );
      assert(activeVerified.length === 0, "Safety stop: a different active verified hierarchy already exists for this grade and subject.");
      const { rows: imports } = await client.query(
        `insert into public.curriculum_imports (dataset_version, dataset_hash, status, expected_counts, source_manifest)
         values ($1, $2, 'running', $3::jsonb, $4::jsonb)
         on conflict (dataset_hash) do update set status = 'running'
         returning id`,
        [plan.dataset_version, plan.dataset_hash, JSON.stringify(plan.expected_counts), JSON.stringify(plan.source_manifest)],
      );
      const importId = imports[0].id;
      await client.query(
        `update public.strands set is_active = false, curriculum_import_id = $3
          where grade_id = $1 and subject_id = $2 and is_active and verification_status = 'unverified'`,
        [context.grade.id, context.subject.id, importId],
      );
      for (const strand of plan.strands) {
        await client.query(
          `insert into public.strands (id, grade_id, subject_id, name, sort_order, source_code, verification_status, outcome_status, source_ref, source_metadata, is_active, curriculum_import_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,true,$11)
           on conflict (id) do update set name=excluded.name, sort_order=excluded.sort_order, source_code=excluded.source_code, verification_status=excluded.verification_status, outcome_status=excluded.outcome_status, source_ref=excluded.source_ref, source_metadata=excluded.source_metadata, is_active=true, curriculum_import_id=excluded.curriculum_import_id`,
          [strand.id, strand.grade_id, strand.subject_id, strand.name, strand.sort_order, strand.source_code, strand.verification_status, strand.outcome_status, strand.source_ref, JSON.stringify(strand.source_metadata), importId],
        );
      }
      for (const subStrand of plan.sub_strands) {
        await client.query(
          `insert into public.sub_strands (id, strand_id, name, sort_order, source_code, verification_status, outcome_status, source_ref, source_metadata, curriculum_import_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
           on conflict (id) do update set name=excluded.name, sort_order=excluded.sort_order, source_code=excluded.source_code, verification_status=excluded.verification_status, outcome_status=excluded.outcome_status, source_ref=excluded.source_ref, source_metadata=excluded.source_metadata, curriculum_import_id=excluded.curriculum_import_id`,
          [subStrand.id, subStrand.strand_id, subStrand.name, subStrand.sort_order, subStrand.source_code, subStrand.verification_status, subStrand.outcome_status, subStrand.source_ref, JSON.stringify(subStrand.source_metadata), importId],
        );
      }
      const { rows: verification } = await client.query(
        `select count(distinct s.id)::int as strands, count(ss.id)::int as sub_strands,
                count(*) filter (where s.verification_status = 'unverified')::int as unverified
           from public.strands s left join public.sub_strands ss on ss.strand_id = s.id
          where s.grade_id = $1 and s.subject_id = $2 and s.is_active and s.source_ref = $3`,
        [context.grade.id, context.subject.id, plan.strands[0].source_ref],
      );
      const result = verification[0];
      assert(result.strands === plan.strands.length && result.sub_strands === plan.sub_strands.length && result.unverified === 0, "Post-import count/source verification failed.");
      await client.query("update public.curriculum_imports set status = 'complete', completed_at = now(), summary = $2::jsonb where id = $1", [importId, JSON.stringify({ backup, strands: result.strands, sub_strands: result.sub_strands, active_unverified: 0 })]);
      await client.query("commit");
      console.log(JSON.stringify({ imported: true, backup, ...result }, null, 2));
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  } finally { await client.end(); }
}

main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const connectionString = process.env.LOCAL_DATABASE_ADMIN_URL;
if (!connectionString) throw new Error("The explicit loopback development catalogue URL is required.");
const target = new URL(connectionString);
if (target.hostname !== "127.0.0.1" || target.port !== "55433") throw new Error("This audit reads only the loopback development database.");

async function candidateFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory()
    ? candidateFiles(path.join(directory, entry.name))
    : entry.name.endsWith(".json") ? [path.join(directory, entry.name)] : []))).flat();
}

const candidates = new Map();
for (const filename of await candidateFiles(path.resolve("curriculum/official"))) {
  const item = JSON.parse(await readFile(filename, "utf8"));
  const grade = item.grade ?? item.form;
  if (typeof item.subject !== "string" || typeof grade !== "string") continue;
  candidates.set(`${item.subject}|${grade}`, path.relative(process.cwd(), filename).replaceAll("\\", "/"));
}

const client = new pg.Client({ connectionString: target.toString() });
await client.connect();
let subjects, curricula, documents;
try {
  await client.query("begin transaction read only");
  subjects = (await client.query("select name from public.subjects order by name")).rows.map(row => row.name);
  curricula = (await client.query(`
    select su.name as subject, gr.name as grade,
      count(distinct st.id) filter (where st.is_active) as active_strands,
      count(distinct ss.id) filter (where st.is_active) as active_substrands
    from public.strands st
    join public.subjects su on su.id = st.subject_id
    join public.grades gr on gr.id = st.grade_id
    left join public.sub_strands ss on ss.strand_id = st.id
    group by su.name, gr.name
  `)).rows;
  documents = (await client.query(`
    select su.name as subject, gr.name as grade,
      count(distinct t.id) as textbook_count,
      count(distinct d.id) filter (where d.processing_status = 'ready') as ready_document_count
    from public.textbooks t
    join public.subjects su on su.id = t.subject_id
    join public.grades gr on gr.id = t.grade_id
    left join public.textbook_documents d on d.textbook_id = t.id
    group by su.name, gr.name
  `)).rows;
  await client.query("commit");
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}

const curriculumByKey = new Map(curricula.map(item => [`${item.subject}|${item.grade}`, item]));
const documentsByKey = new Map(documents.map(item => [`${item.subject}|${item.grade}`, item]));
const keys = new Set([...candidates.keys(), ...curriculumByKey.keys(), ...documentsByKey.keys()]);
for (const subject of subjects) if (![...keys].some(key => key.startsWith(`${subject}|`))) keys.add(`${subject}|Unmapped`);
const rows = [...keys].sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map(key => {
  const [subject, grade] = key.split("|");
  const candidate = candidates.get(key) ?? "";
  const curriculum = curriculumByKey.get(key);
  const document = documentsByKey.get(key);
  const activeStrands = Number(curriculum?.active_strands ?? 0);
  const activeSubstrands = Number(curriculum?.active_substrands ?? 0);
  const readyDocuments = Number(document?.ready_document_count ?? 0);
  const status = !candidate && !activeStrands ? grade === "Unmapped" ? "CATALOGUE_ONLY" : "NO_ACTIVE_CURRICULUM"
    : !activeSubstrands ? "CURRICULUM_NOT_LIVE"
    : !readyDocuments ? "CURRICULUM_LIVE_NO_READY_TEXTBOOK"
    : "CURRICULUM_LIVE_READY_DOCUMENT";
  return { subject, grade, localCandidate: candidate, activeStrands, activeSubstrands, textbookCount: Number(document?.textbook_count ?? 0), readyDocuments, status };
});
const columns = ["subject", "grade", "localCandidate", "activeStrands", "activeSubstrands", "textbookCount", "readyDocuments", "status"];
const csv = [columns.join(","), ...rows.map(row => columns.map(column => `"${String(row[column]).replaceAll('"', '""')}"`).join(","))].join("\n") + "\n";
const destination = path.resolve("docs/ASSESSMENT_4B_LIVE_COVERAGE_2026-10-13.csv");
await writeFile(destination, csv);
process.stdout.write(JSON.stringify({ catalogueSubjects: subjects.length, localCandidates: candidates.size, rows: rows.length, statuses: Object.fromEntries([...new Set(rows.map(row => row.status))].map(status => [status, rows.filter(row => row.status === status).length])), destination }) + "\n");

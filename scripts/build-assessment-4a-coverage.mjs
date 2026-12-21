import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const root = path.resolve("curriculum/official");
const destination = path.resolve("docs/ASSESSMENT_4A_CONFIGURED_COVERAGE_2026-10-13.csv");
const database = process.env.LOCAL_DATABASE_ADMIN_URL;
if (!database) throw new Error("Explicit local catalogue URL is required.");
const target = new URL(database);
if (target.hostname !== "127.0.0.1" || target.port !== "55433") throw new Error("Only the loopback development catalogue can be read.");

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const results = await Promise.all(entries.map(entry => entry.isDirectory()
    ? files(path.join(directory, entry.name))
    : entry.name.endsWith(".json") ? [path.join(directory, entry.name)] : []));
  return results.flat();
}

const client = new pg.Client({ connectionString: target.toString() });
await client.connect();
let catalogue;
try {
  catalogue = (await client.query("select name from public.subjects order by name")).rows.map(row => row.name);
} finally {
  await client.end();
}

const kjsea = new Map([
  ["English", "901/1 blocked; 901/2 written practice"],
  ["Kiswahili", "902/1 blocked; 902/2 written practice"],
  ["Mathematics", "903 written practice"],
  ["Integrated Science", "905/1 and 905/2 written practice"],
  ["Agriculture", "906/1 written practice; 906/2 project gated"],
  ["Social Studies", "907 written practice"],
  ["Christian Religious Education", "908 written practice"],
  ["Islamic Religious Education", "909 written practice"],
  ["Hindu Religious Education", "910 written practice"],
  ["Creative Arts", "911/2 written practice via verified Creative Arts and Sports alias; 911/1 project gated"],
  ["Pre-Technical Studies", "912/1 written practice; 912/2 project gated"],
]);
const kpsea = new Map([
  ["Mathematics", "school MCQ practice; official item/mark contract gated"],
  ["English", "school MCQ practice; official item/mark contract gated"],
  ["Kiswahili", "school MCQ practice; official item/mark contract gated"],
  ["Science and Technology", "Integrated Science official-name crosswalk gated"],
  ["Creative Arts", "combined Creative Arts and Social Studies crosswalk gated"],
  ["Social Studies", "combined Creative Arts and Social Studies crosswalk gated"],
]);
const kcse = new Map([
  ["English", "101/1; 101/2; 101/3"], ["Kiswahili", "102/1; 102/2; 102/3"],
  ["Mathematics", "121/1; 121/2"], ["Biology", "231/1; 231/2; 231/3"],
  ["Physics", "232/1; 232/2; 232/3"], ["Chemistry", "233/1; 233/2; 233/3"],
  ["Christian Religious Education", "313/1; 313/2"],
]);

const candidates = [];
for (const filename of await files(root)) {
  const item = JSON.parse(await readFile(filename, "utf8"));
  const grade = item.grade ?? item.form;
  if (!item.subject || !grade) continue;
  const level = grade.startsWith("Form") ? "Legacy Secondary"
    : Number(grade.replace(/\D/g, "")) <= 3 ? "Lower Primary"
    : Number(grade.replace(/\D/g, "")) <= 6 ? "Upper Primary"
    : Number(grade.replace(/\D/g, "")) <= 9 ? "Junior School" : "Senior School";
  const national = grade === "Grade 6" ? "KPSEA" : grade === "Grade 9" ? "KJSEA" : grade === "Form 4" ? "KCSE" : grade.startsWith("Grade") ? "SBA where sourced" : "KCSE-style school mock only";
  const component = grade === "Grade 6" ? kpsea.get(item.subject) ?? "national format unverified"
    : grade === "Grade 9" ? kjsea.get(item.subject) ?? "no exact configured KJSEA component"
    : grade === "Form 4" ? kcse.get(item.subject) ?? "2026 code/format not activated"
    : grade.startsWith("Form") ? "teacher-configured school assessment" : "teacher-configured written assessment";
  const activation = grade === "Grade 6" && kpsea.has(item.subject) ? (kpsea.get(item.subject).startsWith("school") ? "school-practice" : "official-gated")
    : grade === "Grade 9" && kjsea.has(item.subject) ? "written-practice-with-stated-gates"
    : grade === "Form 4" && kcse.has(item.subject) ? "identity-only-school-mock" : "school-written-only";
  candidates.push({ grade, level, subject: item.subject, curriculum: item.educationSystem, localMetadataStatus: item.verificationStatus, localSource: path.relative(process.cwd(), filename).replaceAll("\\", "/"), sourceUrl: item.source?.officialDocument ?? item.source?.archiveDocument ?? item.source?.officialLandingPage ?? "", national, component, activation, remaining: grade === "Grade 9" && item.subject === "Creative Arts" ? "Verify each selected textbook uses the KICD Creative Arts and Sports design; project task inaccessible" : "Local curriculum candidate is not proof of live import, textbook coverage or official paper rules" });
}
const represented = new Set(candidates.map(item => item.subject));
for (const subject of catalogue.filter(name => !represented.has(name))) candidates.push({ grade: "Unmapped", level: "Catalogue only", subject, curriculum: "Unknown", localMetadataStatus: "no local grade-subject candidate", localSource: "", sourceUrl: "", national: "not assigned", component: "none", activation: "catalogue-only", remaining: "Map to an official grade-specific curriculum design before generation" });
for (const grade of ["PP1", "PP2"]) candidates.push({ grade, level: "Pre-Primary", subject: "No configured subject-grade mapping", curriculum: "CBC", localMetadataStatus: "no local candidate", localSource: "", sourceUrl: "https://kicd.ac.ke/cbc-materials/curriculum-designs/regular-curriculum-designs/", national: "school formative only", component: "task contract unavailable", activation: "generation-disabled", remaining: "Pre-primary age-appropriate and response contracts" });

candidates.sort((a, b) => a.grade.localeCompare(b.grade, "en", { numeric: true }) || a.subject.localeCompare(b.subject));
const columns = ["grade", "level", "subject", "curriculum", "localMetadataStatus", "localSource", "sourceUrl", "national", "component", "activation", "remaining"];
const escape = value => `"${String(value ?? "").replaceAll('"', '""')}"`;
await writeFile(destination, [columns.join(","), ...candidates.map(row => columns.map(column => escape(row[column])).join(","))].join("\n") + "\n");
process.stdout.write(JSON.stringify({ catalogueSubjects: catalogue.length, localCandidateRows: candidates.length - catalogue.filter(name => !represented.has(name)).length - 2, catalogueOnlySubjects: catalogue.filter(name => !represented.has(name)).length, matrixRows: candidates.length, destination }) + "\n");

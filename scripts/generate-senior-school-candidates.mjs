import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const packArgument = process.argv.indexOf("--pack");
const packFile = packArgument === -1 ? undefined : process.argv[packArgument + 1];
const ROOT = path.resolve("curriculum/official");
const LANDING_PAGES = {
  "Grade 10": "https://kicd.ac.ke/cbc-materials/curriculum-designs/grade-ten/",
  "Grade 11": "https://kicd.ac.ke/cbc-materials/curriculum-designs/grade-eleven/",
  "Grade 12": "https://kicd.ac.ke/cbc-materials/curriculum-designs/grade-twelve/",
};

function slug(value) {
  return value.toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function sourceVersion(title) {
  const match = title.match(/(?:january|february|march|april|may|june|july|august|september|october|november|december)[^0-9]*20\d\d/i);
  if (!match) throw new Error(`No revision/date in official source title: ${title}`);
  return match[0].replace(/\s+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function hasConfirmationMarker(context) {
  return JSON.stringify(context).includes("NEEDS_CONFIRMATION");
}

function hierarchyIsComplete(context) {
  return context.strands?.length > 0 && context.strands.every(
    (strand) => strand.code && strand.name && strand.subStrands?.length > 0 && strand.subStrands.every((subStrand) => subStrand.code && subStrand.name),
  );
}

if (!packFile) throw new Error("Usage: node scripts/generate-senior-school-candidates.mjs --pack <pack.json>");
const [pack, unavailable] = await Promise.all([
  readFile(path.resolve(packFile), "utf8").then(JSON.parse),
  readFile("curriculum/source-unavailable/senior-school.json", "utf8").then(JSON.parse),
]);
const sources = new Map(unavailable.records.map((record) => [`${record.grade}|${record.subject}`, record]));
const report = { created: [], skipped: [] };

for (const context of pack.contexts) {
  const key = `${context.grade}|${context.subject}`;
  if (key === "Grade 10|Core Mathematics") continue;
  const source = sources.get(key);
  const eligible = context.status === "hierarchy_extracted" && !hasConfirmationMarker(context) && hierarchyIsComplete(context) && source;
  if (!eligible) {
    report.skipped.push({ grade: context.grade, subject: context.subject, status: context.status, sourceFound: Boolean(source), hierarchyComplete: hierarchyIsComplete(context), confirmationRequired: hasConfirmationMarker(context) });
    continue;
  }
  const file = path.join(ROOT, `grade-${context.grade.slice(6)}-${slug(context.subject)}.json`);
  const document = {
    schemaVersion: 1,
    educationSystem: "CBC",
    grade: context.grade,
    subject: context.subject,
    verificationStatus: "hierarchy_verified_not_imported",
    applicationStatus: "provisional_seed_preserved",
    outcomeStatus: "source_required",
    source: {
      authority: "Kenya Institute of Curriculum Development",
      title: source.title,
      version: sourceVersion(source.title),
      officialLandingPage: LANDING_PAGES[context.grade],
      officialDocument: source.url,
    },
    strands: context.strands.map((strand, strandIndex) => ({
      order: strandIndex + 1,
      code: strand.code,
      name: strand.name,
      subStrands: strand.subStrands.map((subStrand, subStrandIndex) => ({ order: subStrandIndex + 1, code: subStrand.code, name: subStrand.name })),
    })),
  };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(document, null, 2)}\n`);
  report.created.push(file.replaceAll("\\", "/"));
}
console.log(JSON.stringify(report, null, 2));

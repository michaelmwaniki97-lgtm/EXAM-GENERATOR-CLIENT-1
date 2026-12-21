import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolveApplicableAssessmentComponents } from "../lib/assessment/rules.ts";

function readCsv(path) {
  const [header, ...lines] = readFileSync(path, "utf8").trimEnd().split(/\r?\n/);
  const parse = (line) => [...line.matchAll(/(?:^|,)"((?:[^"]|"")*)"/g)]
    .map((match) => match[1].replaceAll('""', '"'));
  const fields = header.split(",");
  return lines.map((line) => Object.fromEntries(parse(line).map((value, index) => [fields[index], value])));
}

const live = readCsv("docs/ASSESSMENT_4B_LIVE_COVERAGE_2026-10-13.csv");
const coverage = readCsv("docs/ASSESSMENT_STRUCTURE_COVERAGE_2026-10-13.csv");
const gaps = readCsv("docs/ASSESSMENT_4B_CATALOGUE_GAPS_2026-10-13.csv");

test("MCQ matrix separates verified KJSEA rules, school practice, and unknown official components", () => {
  const row = (system, code) => coverage.find(item => item.assessmentSystem === system && item.paperCode === code);
  const mathematics = row("KJSEA school practice", "903");
  assert.deepEqual([mathematics.mcqApplicability, mathematics.mcqEvidence, mathematics.mcqItemCounts, mathematics.mcqSectionMarks, mathematics.mcqItemMarks, mathematics.mcqResponseMedia], ["REQUIRED", "VERIFIED_OFFICIAL", "20", "20", "1", "omr"]);
  assert.equal(mathematics.mcqOfficialOptionCount, "unknown");
  assert.equal(row("KJSEA school practice", "901/2").mcqApplicability, "PROHIBITED");
  assert.equal(row("KJSEA school practice", "901/1").mcqItemCounts, "unknown; unknown; unknown; unknown");
  assert.equal(row("KCSE-style school mock", "121/1").mcqApplicability, "UNVERIFIED");
  const kpsea = coverage.find(item => item.assessmentSystem === "KPSEA" && item.subject === "Mathematics");
  assert.deepEqual([kpsea.mcqApplicability, kpsea.mcqEvidence, kpsea.mcqOfficialOptionCount, kpsea.mcqSchoolOptionCount], ["REQUIRED", "SCHOOL_DEFINED", "unknown", "4"]);
  const schoolChoices = coverage.filter(item => item.assessmentSystem === "SCHOOL_CUSTOM" && item.paperCode === "school-mcq");
  assert.equal(schoolChoices.length, live.length);
  assert.ok(schoolChoices.every(item => item.mcqApplicability === "ALLOWED" && item.mcqEvidence === "SCHOOL_DEFINED" && item.mcqResponseMedia === "answer_sheet"));
  assert.ok(coverage.every(item => ["REQUIRED", "ALLOWED", "PROHIBITED", "UNVERIFIED"].includes(item.mcqApplicability)));
  assert.ok(coverage.every(item => item.pdfValidationStatus && item.academicQualityStatus));
  assert.match(schoolChoices[0].pdfValidationStatus, /representative offline candidate and marking PDFs/);
  assert.match(row("KCSE-style school mock", "121/1").academicQualityStatus, /unverified/i);
});

test("coverage matrix represents every local subject-grade pair without activating unimplemented school response modes", () => {
  const schoolPairs = new Set(coverage.filter((row) => row.assessmentSystem === "SCHOOL_CUSTOM")
    .map((row) => `${row.grade}|${row.subject}`));
  assert.deepEqual(schoolPairs, new Set(live.map((row) => `${row.grade}|${row.subject}`)));
  assert.equal(coverage.some((row) => row.assessmentSystem === "SCHOOL_CUSTOM"
    && /^(?:cbc-project|cbc-performance|cbc-sba-observation)$/.test(row.paperCode)), false);
  const practical = coverage.find(row => row.grade === "Grade 8" && row.subject === "Integrated Science" && row.paperCode.endsWith("-practical"));
  assert.match(practical.wizardAvailability, /^disabled:/);
  assert.match(practical.remainingBlocker, /written calculation relabeled as practical/);
});

test("national component audit stays aligned with canonical KJSEA and KCSE identities and activation", () => {
  for (const [grade, assessmentSystem, assessmentType, examStructure, educationSystem, level] of [
    ["Grade 9", "KJSEA school practice", "kjsea_practice", "kjsea_style", "CBC", "Junior School"],
    ["Form 4", "KCSE-style school mock", "mock", "kcse_style", "8-4-4", "Secondary"],
  ]) {
    const subjects = new Set([
      ...live.filter((row) => row.grade === grade).map((row) => row.subject),
      ...coverage.filter((row) => row.grade === grade && row.assessmentSystem === assessmentSystem).map((row) => row.subject),
    ]);
    for (const subject of subjects) {
      const canonical = resolveApplicableAssessmentComponents({ educationSystem, level, gradeName: grade, subjectName: subject }, assessmentType, examStructure);
      const audited = coverage.filter((row) => row.grade === grade && row.subject === subject && row.assessmentSystem === assessmentSystem);
      // The inventory also records public KNEC identities that are deliberately
      // absent from the generation registry (projects and KSL media components).
      const offered = audited.filter((row) => row.wizardAvailability !== "not offered");
      assert.deepEqual(new Set(offered.map((row) => row.paperCode)), new Set(canonical.map((entry) => entry.component.paperCode)), `${grade} ${subject} offered paper identities`);
      for (const row of audited) {
        const entry = canonical.find((item) => item.component.paperCode === row.paperCode);
        if (row.wizardAvailability === "not offered") {
          assert.equal(entry, undefined, `${row.paperCode} remains unavailable`);
          continue;
        }
        assert.ok(entry, `${row.paperCode} is registered`);
        if (row.wizardAvailability === "active school practice") assert.equal(entry.activationStatus, "ACTIVE", `${row.paperCode} activation`);
        if (row.wizardAvailability === "research-only; cannot generate") assert.equal(entry.activationStatus, "RESEARCH", `${row.paperCode} gate`);
      }
    }
  }
});

test("catalogue gaps distinguish inaccessible published designs from unverified aliases", () => {
  assert.equal(gaps.length, 25);
  for (const subject of ["Computer Studies", "Geography", "History & Citizenship"]) {
    const gap = gaps.find((row) => row.subject === subject);
    assert.equal(gap?.classification, "PUBLISHED_DESIGN_SOURCE_UNAVAILABLE", subject);
    assert.match(gap.publishedDesigns, /Grade 10: .*https:\/\/drive\.google\.com\/file\//);
    assert.match(gap.publishedDesigns, /Grade 12: .*https:\/\/drive\.google\.com\/file\//);
  }
  for (const subject of ["Indigenous Languages", "Mandarin Chinese"]) {
    const gap = gaps.find((row) => row.subject === subject);
    assert.equal(gap?.classification, "POSSIBLE_ALIAS_UNVERIFIED", subject);
    assert.equal(gap.publishedDesigns, "", subject);
  }
});

test("2026 KNEC primary and junior SBA projects are inventoried but remain disabled without portal tasks", () => {
  const projects = coverage.filter((row) => row.assessmentSystem === "KNEC SBA project/performance");
  assert.deepEqual(new Set(projects.map((row) => `${row.grade}|${row.subject}`)), new Set([
    "Grade 3|Integrated Learning Assessment",
    ...["Grade 7", "Grade 8"].flatMap((grade) => ["Agriculture", "Creative Arts and Sports", "Integrated Science"].map((subject) => `${grade}|${subject}`)),
  ]));
  assert.ok(projects.every((row) => row.classification === "UNSUPPORTED" && row.wizardAvailability === "official SBA disabled; no national task generated"));
});

test("KPSEA inventory includes the timetable's signed-language paper without enabling unsupported media", () => {
  const papers = coverage.filter((row) => row.assessmentSystem === "KPSEA");
  assert.deepEqual(new Set(papers.map((row) => row.subject)), new Set([
    "Mathematics", "English", "Kiswahili", "Integrated Science", "Creative Arts & Social Studies", "Kenyan Sign Language",
  ]));
  const signed = papers.find((row) => row.subject === "Kenyan Sign Language");
  assert.equal(signed.classification, "UNSUPPORTED");
  assert.equal(signed.wizardAvailability, "not offered");
  assert.match(signed.structureStatus, /60-minute duration verified/);
});

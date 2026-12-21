import test from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { renderCompetencyTaskPdf, renderSbaLearnerReportPdf } from "./competency-pdf.tsx";
import { createSbaRecord, recordSbaEvidence, scoreSbaRecord } from "./sba-record.ts";
import type { CompetencyTask, CompetencyTaskAuthorization } from "./competency-task.ts";

export const task: CompetencyTask = {
  version: 1, source: "teacher_defined", educationSystem: "CBC",
  grade: 8, stage: "junior_school", learningAreaId: "integrated-science",
  learningAreaName: "Integrated Science", method: "experiment",
  outcomes: [{ id: "outcome-1", text: "Record and interpret temperature changes.",
    curriculum: { strandId: "strand-8", subStrandId: "sub-8", sourceGrade: 8,
      sourceGradeId: "grade-8", sourceRef: "Synthetic teacher-selected outcome",
      verificationStatus: "unverified" } }],
  competencies: [], evidenceRequirements: [{ id: "table-1", label: "Measurement record",
    medium: "recording_table", collector: "learner", criterionIds: ["measure", "interpret"] }],
  assessment: {
    version: 1, category: "EXPERIMENT", title: "Water cooling",
    candidateTask: "Measure the change in warm water temperature.",
    evidenceInstructions: ["Show your completed measurement table to the teacher."],
    teacherGuidance: "Check measurements against the available equipment.",
    criteria: [
      { id: "measure", label: "Accurate measurements", observableEvidence: "Readings with units",
        maxMarks: 6, levels: [
          { score: 0, descriptor: "No usable readings" },
          { score: 3, descriptor: "Some readings with units" },
          { score: 6, descriptor: "Complete readings with units" },
        ] },
      { id: "interpret", label: "Interpret the trend", observableEvidence: "Trend from readings",
        maxMarks: 4, levels: [
          { score: 0, descriptor: "No trend identified" },
          { score: 2, descriptor: "Trend partly explained" },
          { score: 4, descriptor: "Trend fully explained from readings" },
        ] },
    ], totalMarks: 10,
  },
  laboratory: {
    version: 1, kind: "laboratory_measurement", subject: "Integrated Science",
    title: "Water cooling", candidateInstructions: "Measure warm water temperature.",
    materials: ["Thermometer", "Beaker", "Stopwatch"],
    safetyInstructions: ["Use warm water supplied by the teacher."],
    procedure: ["Record the starting temperature.", "Record readings at one-minute intervals."],
    recording: { columns: ["Time (min)", "Temperature (C)"], blankRows: 6 },
    interpretationPrompts: ["Describe the change using your readings."],
    interpretationResponseLines: 8,
    teacherPreparation: ["Check the water temperature before class."],
    expectedObservations: ["Temperature generally decreases over time."],
    rubric: [
      { id: "measure", criterion: "Measurements", observableEvidence: "Readings with units", marks: 6 },
      { id: "interpret", criterion: "Interpretation", observableEvidence: "Trend from readings", marks: 4 },
    ], totalMarks: 10, teacherSafetyConfirmed: true,
  },
};
export const authorization: CompetencyTaskAuthorization = {
  grade: 8, learningAreaId: task.learningAreaId, learningAreaName: task.learningAreaName,
  outcomes: task.outcomes, methods: ["experiment"],
};
async function textOf(buffer: Buffer) {
  const pdf = await getDocument({ data: new Uint8Array(buffer),
    standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
  }
  return pages;
}

async function assertHeaderDoesNotOverlap(buffer: Buffer, title: string, firstBodyText: string) {
  const pdf = await getDocument({ data: new Uint8Array(buffer),
    standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
  const items = (await (await pdf.getPage(1)).getTextContent()).items
    .filter((item): item is Extract<typeof item, { str: string }> => "str" in item);
  const heading = items.find(item => item.str === title);
  const subtitle = items.find(item => item.str.startsWith(`Grade ${task.grade} |`));
  const body = items.find(item => item.str.startsWith(firstBodyText));
  assert.ok(heading && subtitle && body, "PDF header and first body item must be present");
  assert.ok(heading.transform[5] - subtitle.transform[5] >= heading.height + 2,
    "title and grade line must not overlap");
  assert.ok(subtitle.transform[5] - body.transform[5] >= subtitle.height + 6,
    "grade line and body must not overlap");
}

test("CBC laboratory candidate and assessor PDFs preserve recording space and teacher separation", async () => {
  const candidate = await renderCompetencyTaskPdf(task, authorization, "candidate");
  const assessor = await renderCompetencyTaskPdf(task, authorization, "assessor");
  assert.equal(candidate.subarray(0, 4).toString(), "%PDF");
  assert.equal(assessor.subarray(0, 4).toString(), "%PDF");
  const candidatePages = await textOf(candidate);
  const assessorPages = await textOf(assessor);
  const learnerText = candidatePages.join(" ");
  const assessorText = assessorPages.join(" ");
  assert.match(learnerText, /TEACHER-DEFINED CBC\/CBE SCHOOL TASK/);
  assert.match(learnerText, /Record your results/);
  assert.match(learnerText, /Temperature \(C\)/);
  assert.match(learnerText, /Use warm water supplied by the teacher/);
  assert.doesNotMatch(learnerText, /Check the water temperature before class|Temperature generally decreases|Some readings with units/);
  assert.match(assessorText, /Check the water temperature before class/);
  assert.match(assessorText, /Temperature generally decreases/);
  assert.match(assessorText, /Some readings with units/);
  assert.doesNotMatch(assessorText, /Learner name:|Record your results/);
  assert.match(learnerText, /Page 1 of 2/);
  assert.match(assessorText, /Page 1 of 1/);
  assert.ok(candidatePages.length <= 2);
  assert.ok(assessorPages.length <= 2);
  await assertHeaderDoesNotOverlap(candidate, task.assessment.title, "Learner name:");
  await assertHeaderDoesNotOverlap(assessor, task.assessment.title, "Selected curriculum and provenance");
});

test("scored SBA learner report PDF preserves marks and feedback without private assessor detail", async () => {
  const taskWithPrivatePhoto: CompetencyTask = {
    ...task,
    evidenceRequirements: [...task.evidenceRequirements, {
      id: "private-photo", label: "Optional teacher photo", medium: "photo",
      collector: "teacher", optional: true, criterionIds: ["measure"],
    }],
  };
  const draft = createSbaRecord("task-1", "learner-1");
  const observed = recordSbaEvidence(taskWithPrivatePhoto, authorization, draft, 1, {
    id: "measurement-1", requirementId: "table-1", medium: "recording_table",
    collector: "learner", note: "Six readings were recorded in class.",
    privateAssetId: null, recordedAt: "2026-10-18T09:00:00.000Z",
  });
  const withPhoto = recordSbaEvidence(taskWithPrivatePhoto, authorization, observed, 2, {
    id: "photo-1", requirementId: "private-photo", medium: "photo",
    collector: "teacher", note: "PRIVATE PHOTO NOTE MUST STAY IN RECORD",
    privateAssetId: "private-asset-1", recordedAt: "2026-10-18T09:05:00.000Z",
  });
  const scored = scoreSbaRecord(taskWithPrivatePhoto, authorization, withPhoto, 3, [
    { criterionId: "measure", awardedMarks: 3, evidenceRefs: ["measurement-1"],
      feedback: "Some readings included units; check the remaining entries." },
    { criterionId: "interpret", awardedMarks: 2, evidenceRefs: ["measurement-1"],
      feedback: "The trend was identified; explain it using your readings." },
  ], "Repeat the measurements and describe the overall change.");
  const buffer = await renderSbaLearnerReportPdf(taskWithPrivatePhoto, authorization, scored, "Learner 01");
  assert.equal(buffer.subarray(0, 4).toString(), "%PDF");
  const pages = await textOf(buffer);
  const rendered = pages.join(" ");
  assert.equal(pages.length, 1);
  assert.match(rendered, /Learner 01/);
  assert.match(rendered, /5 of 10 marks/);
  assert.match(rendered, /Accurate measurements.*3 \/ 6/);
  assert.match(rendered, /Repeat the measurements/);
  assert.doesNotMatch(rendered, /measurement-1|photo-1|private-asset-1|PRIVATE PHOTO NOTE|privateAssetId|Check the water temperature before class|Temperature generally decreases|Some readings with units/);
  await assertHeaderDoesNotOverlap(buffer, task.assessment.title, "Learner: Learner 01");
  if (process.env.CLIENT1_WRITE_SBA_PDF_SAMPLE === "1") {
    const directory = join(process.cwd(), "output", "pdf");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "cbc-school-sba-learner-report-sample.pdf"), buffer);
  }
});

test("SBA school headers support long names and contained logos without leaking assessor content", async () => {
  const canvas = createCanvas(240, 60);
  const context = canvas.getContext("2d");
  context.fillStyle = "#123b58";
  context.fillRect(0, 0, 240, 60);
  const branding = { snapshot: {
    version: 1 as const, enabled: true,
    schoolName: "The Community Learning and Scientific Inquiry Academy of Kenya — Senior School Campus",
    motto: "Observe, explain, improve", address: "Nairobi, Kenya",
    contactDetails: "Office: 0700 000 000", badgeId: "00000000-0000-4000-8000-000000000001",
    badgeMime: "image/png" as const,
  }, badgeDataUri: `data:image/png;base64,${canvas.toBuffer("image/png").toString("base64")}` };
  const candidate = await renderCompetencyTaskPdf(task, authorization, "candidate", branding);
  const assessor = await renderCompetencyTaskPdf(task, authorization, "assessor", branding);
  const defaultCandidate = await renderCompetencyTaskPdf(task, authorization, "candidate");
  const learnerText = (await textOf(candidate)).join(" ");
  const assessorText = (await textOf(assessor)).join(" ");
  const defaultText = (await textOf(defaultCandidate)).join(" ");
  assert.match(learnerText, /COMMUNITY LEARNING AND SCIENTIFIC INQUIRY ACADEMY/);
  assert.match(learnerText, /Office: 0700 000 000/);
  assert.doesNotMatch(learnerText, /Check measurements against the available equipment/);
  assert.match(assessorText, /Check measurements against the available equipment/);
  assert.match(defaultText, /School-based assessment/i);
  assert.doesNotMatch(defaultText, /COMMUNITY LEARNING AND SCIENTIFIC INQUIRY ACADEMY/);
  const candidatePages = await textOf(candidate);
  assert.ok(candidatePages.length <= 2, "the long branded lab task should use at most two pages");
  assert.ok(candidatePages.some(page => page.includes("Record your results") && page.includes("Time (min)")),
    "the recording heading and table must stay on one page");
  if (process.env.CLIENT1_WRITE_SBA_PDF_SAMPLE === "1") {
    const directory = join(process.cwd(), "output", "pdf");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "cbc-school-sba-long-brand-candidate.pdf"), candidate);
    await writeFile(join(directory, "cbc-school-sba-long-brand-assessor.pdf"), assessor);
    await writeFile(join(directory, "cbc-school-sba-no-logo-candidate.pdf"), defaultCandidate);
  }
});

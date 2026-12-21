import { readFileSync, writeFileSync } from "node:fs";
import { resolveAssessmentRules, resolveApplicableAssessmentComponents, resolveTeacherDefinedCbcComponents, type AssessmentContext } from "../lib/assessment/rules.ts";
import { resolveAssessmentProfile } from "../lib/assessment/profiles.ts";
import { resolveMcqContracts, type McqContract } from "../lib/assessment/mcq-contract.ts";

type Row = Record<string, string>;
const livePath = "docs/ASSESSMENT_4B_LIVE_COVERAGE_2026-10-13.csv";
const outputPath = "docs/ASSESSMENT_STRUCTURE_COVERAGE_2026-10-13.csv";
const subjectOutputPath = "docs/ASSESSMENT_4B_SUBJECT_RELIABILITY_2026-10-13.csv";
const gapOutputPath = "docs/ASSESSMENT_4B_CATALOGUE_GAPS_2026-10-13.csv";
const fields = ["curriculum", "grade", "subject", "assessmentSystem", "yearVersion", "assessmentType", "paperComponent", "paperCode", "officialEvidence", "classification", "structureStatus", "markingRubricStatus", "wizardAvailability", "automatedTest", "pdfValidationStatus", "academicQualityStatus", "localCurriculumStatus", "remainingBlocker", "mcqApplicability", "mcqEvidence", "mcqSections", "mcqItemCounts", "mcqSectionMarks", "mcqItemMarks", "mcqOfficialOptionCount", "mcqSchoolOptionCount", "mcqResponseMedia", "mcqSource"];

function parseCsv(input: string): Row[] {
  const lines = input.trimEnd().split(/\r?\n/);
  const cells = (line: string): string[] => {
    const values: string[] = []; let cell = ""; let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const char = line[index];
      if (char === '"') { if (quoted && line[index + 1] === '"') { cell += '"'; index++; } else quoted = !quoted; }
      else if (char === "," && !quoted) { values.push(cell); cell = ""; }
      else cell += char;
    }
    values.push(cell); return values;
  };
  const headers = cells(lines.shift() ?? "");
  return lines.filter(Boolean).map(line => Object.fromEntries(cells(line).map((cell, index) => [headers[index], cell])));
}
const live = parseCsv(readFileSync(livePath, "utf8"));
const unavailableDesigns = JSON.parse(readFileSync("curriculum/source-unavailable/senior-school.json", "utf8")) as {
  records: Array<{ grade: string; subject: string; title: string; url: string }>;
};
const byPair = new Map(live.map(row => [`${row.grade}|${row.subject}`, row]));
const rows: Row[] = [];
const add = (row: Row) => rows.push(Object.fromEntries(fields.map(field => [field, row[field] ?? (field === "pdfValidationStatus" ? /both PDFs|both candidate and marking PDFs/i.test(row.automatedTest ?? "") ? "representative offline candidate and marking PDFs" : "component PDF not verified by this matrix fixture" : field === "academicQualityStatus" ? "unverified: deterministic structure tests do not establish subject accuracy" : "")])));
const contextFor = (grade: string, subject: string): AssessmentContext => ({
  educationSystem: grade.startsWith("Form") ? "8-4-4" : "CBC",
  level: grade.startsWith("Form") ? "Secondary" : `Grade ${Number(grade.replace(/\D/g, "")) <= 3 ? "Lower Primary" : Number(grade.replace(/\D/g, "")) <= 6 ? "Upper Primary" : Number(grade.replace(/\D/g, "")) <= 9 ? "Junior School" : "Senior School"}`.replace(/^Grade /, ""),
  gradeName: grade, subjectName: subject,
});
const curriculumFor = (grade: string) => grade.startsWith("Form") ? "8-4-4" : "CBC/CBE";
const liveStatus = (grade: string, subject: string) => byPair.get(`${grade}|${subject}`)?.status ?? "NO_LOCAL_SUBJECT_GRADE_MAPPING";
const ready = (status: string) => status === "CURRICULUM_LIVE_READY_DOCUMENT";

// Every live/catalogued pair is represented for each canonical school assessment type.
for (const item of live) {
  const context = contextFor(item.grade, item.subject);
  const types = resolveAssessmentRules(context).allowedAssessmentTypes.filter(type => type.id !== "kjsea_practice" && type.id !== "kpsea_practice");
  for (const type of types) add({
    curriculum: curriculumFor(item.grade), grade: item.grade, subject: item.subject,
    assessmentSystem: "SCHOOL_CUSTOM", yearVersion: "teacher-selected, 2026 runtime", assessmentType: type.id,
    paperComponent: "Teacher-defined written assessment", paperCode: "school-written",
    officialEvidence: "School/teacher-defined; no KNEC paper identity or fixed national format asserted",
    classification: "NOT APPLICABLE", structureStatus: "Canonical teacher-selected blueprint; subject-specific national structure not claimed",
    markingRubricStatus: "Point/numerical/rubric validation and candidate/marking PDF pipeline",
    wizardAvailability: item.status === "CATALOGUE_ONLY" || item.status === "NO_ACTIVE_CURRICULUM" || item.status === "CURRICULUM_NOT_LIVE" ? "blocked by curriculum preflight" : "school mode selectable; generation requires source authorization",
    automatedTest: item.localCandidate ? "all 151 local candidate blueprints; one full pipeline per 26 candidate subjects" : "no local candidate full-pipeline fixture",
    localCurriculumStatus: item.status,
    remainingBlocker: ready(item.status) ? "Academic output and licensed source still require teacher review" : "No ready authorized textbook at this pair, or curriculum import/mapping missing; inspect live status",
  });
  for (const component of resolveTeacherDefinedCbcComponents(context,"custom").filter(component=>component.category !== "WRITTEN")) add({
    curriculum:curriculumFor(item.grade), grade:item.grade, subject:item.subject, assessmentSystem:"SCHOOL_CUSTOM", yearVersion:"teacher-selected, 2026 runtime", assessmentType:"custom/assignment", paperComponent:component.label, paperCode:component.id,
    officialEvidence:"Teacher-defined category; no KNEC task or national rubric asserted", classification:"NOT APPLICABLE",
    structureStatus:component.category === "PRACTICAL" ? "Practical category gated: candidate action, evidence, apparatus, rubric and response surface require a distinct task contract" : component.category === "SBA_WRITTEN" ? "Teacher-defined written SBA tool; not a national task" : "Teacher-defined task category; full nonwritten evidence capture and assessor workflow not verified",
    markingRubricStatus:component.category === "PRACTICAL" ? "Practical rubric engine exists but a teacher-defined task and response contract is not yet validated" : "Generic rubric support; subject-specific and official scoring not verified", wizardAvailability:item.status === "CATALOGUE_ONLY" || item.status === "NO_ACTIVE_CURRICULUM" || item.status === "CURRICULUM_NOT_LIVE" ? "blocked by curriculum preflight" : component.category === "PRACTICAL" ? "disabled: task/response contract required" : "teacher-defined category selectable; teacher review required",
    automatedTest:component.category === "PRACTICAL" ? "catalogue gate and practical preflight tests; no accepted teacher-defined practical PDF fixture" : component.category === "SBA_WRITTEN" ? "catalogue plus Grade 10 Biology SBA written blueprint, editor, marking and both PDFs" : "catalogue and selected blueprint tests", localCurriculumStatus:item.status,
    remainingBlocker:component.category === "PRACTICAL" ? "Visual offline review showed a written calculation relabeled as practical; build distinct candidate task, apparatus/materials, observed evidence, safety and rubric contract before activation" : "Complete category-specific response, evidence, safety and rubric contracts before claiming full pipeline reliability",
  });
  add({
    curriculum:curriculumFor(item.grade), grade:item.grade, subject:item.subject, assessmentSystem:"SCHOOL_CUSTOM", yearVersion:"teacher-selected, 2026 runtime", assessmentType:"custom", paperComponent:"Teacher-selected school MCQ written assessment", paperCode:"school-mcq",
    officialEvidence:"School/teacher-defined one-mark MCQ configuration; four options and answer sheet are school conventions, not KNEC requirements", classification:"NOT APPLICABLE",
    structureStatus:"One to 100 compulsory one-mark objective items when explicitly selected by the teacher; no national paper identity", markingRubricStatus:"Per-item answer key and option uniqueness validated; distractor academic quality requires teacher review",
    wizardAvailability:item.status === "CATALOGUE_ONLY" || item.status === "NO_ACTIVE_CURRICULUM" || item.status === "CURRICULUM_NOT_LIVE" ? "blocked by curriculum preflight" : "school MCQ choice selectable; source authorization required",
    automatedTest:"Grade 6 English and Grade 8 Integrated Science full offline generation, marking, editor and both PDFs; other pairs structural only", localCurriculumStatus:item.status,
    remainingBlocker:"Academic correctness of question, key and distractors requires subject review; ready authorized source varies by grade/subject",
  });
}

// Public 2026 KNEC KJSEA Regulations Table 1 contains 19 distinct components.
const kjsea: Array<[string,string,string,"active"|"blocked"|"project"|"access"]> = [
  ["English","901/1","Language","blocked"],["English","901/2","Composition and Literary Analysis","active"],
  ["Kiswahili","902/1","Lugha","blocked"],["Kiswahili","902/2","Insha and Literature","active"],
  ["Mathematics","903","Mathematics","active"],
  ["Kenyan Sign Language","904/1","Receptive Skills","access"],["Kenyan Sign Language","904/2","Expressive Skills","access"],
  ["Integrated Science","905/1","Written Paper","active"],["Integrated Science","905/2","Written Practical Skills","active"],
  ["Agriculture","906/1","Written Paper","active"],["Agriculture","906/2","Practical Project","project"],
  ["Social Studies","907","Social Studies","active"],["Christian Religious Education","908","CRE","active"],
  ["Islamic Religious Education","909","IRE","active"],["Hindu Religious Education","910","HRE","active"],
  ["Creative Arts","911/1","Integrated Project","project"],["Creative Arts","911/2","Creative Arts and Sports Written","active"],
  ["Pre-Technical Studies","912/1","Written Paper","active"],["Pre-Technical Studies","912/2","Project","project"],
];
for (const [subject, code, name, status] of kjsea) {
  const runtime = resolveApplicableAssessmentComponents(contextFor("Grade 9", subject), "kjsea_practice", "kjsea_style").find(entry => entry.component.paperCode === code);
  const sourceStatus = liveStatus("Grade 9", subject);
  add({ curriculum:"CBC/CBE", grade:"Grade 9", subject, assessmentSystem:"KJSEA school practice", yearVersion:"2026", assessmentType:"kjsea_practice", paperComponent:name, paperCode:code,
    officialEvidence:"KNEC KJSEA Regulations 2026 Table 1 pp. 5-7; https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf",
    classification:status === "active" ? "VERIFIED BUT INCOMPLETE" : status === "project" || status === "access" ? "UNSUPPORTED" : "VERIFIED BUT INCOMPLETE",
    structureStatus:status === "active" ? "Published section marks/duration and known counts implemented for school practice; full item/stimulus contract unverified" : status === "blocked" ? "MCQ section marks known; passage-to-item graph and option count incomplete" : status === "project" ? "Identity, marks and schedule known; portal task unavailable" : "Section marks known; accessible media/response contract unavailable",
    markingRubricStatus:status === "active" ? "Canonical school-practice marking validated; official KNEC scoring guide not claimed" : "Official task/scoring or media rubric unavailable",
    wizardAvailability:runtime?.activationStatus === "ACTIVE" ? "active school practice" : runtime ? "research-only; cannot generate" : "not offered",
    automatedTest:status === "active" ? "mock generation, marking, editor and both PDFs" : "component gate/applicability tests only",
    localCurriculumStatus:sourceStatus,
    remainingBlocker:status === "active" ? "Official option count, some Section B item distributions and scoring detail unverified; live source coverage varies" : status === "blocked" ? "Verify full language stimulus/item mapping before activation" : status === "project" ? "KNEC authenticated CBA task and scoring guide required" : "Accessible source media, responses and scoring contract required",
  });
}

const kpsea: Array<[string,string,number,"practice"|"crosswalk"|"access"]> = [["Mathematics","Mathematics",80,"practice"],["English","English",60,"practice"],["Kiswahili","Kiswahili",60,"practice"],["Integrated Science","Integrated Science",100,"crosswalk"],["Creative Arts & Social Studies","Creative Arts & Social Studies",100,"crosswalk"],["Kenyan Sign Language","Kenyan Sign Language",60,"access"]];
for (const [subject, code, duration, status] of kpsea) add({ curriculum:"CBC/CBE", grade:"Grade 6", subject, assessmentSystem:"KPSEA", yearVersion:"2026", assessmentType:"kpsea_practice", paperComponent:`${subject} (${duration} min)`, paperCode:code,
  officialEvidence:"KNEC 2026 KPSEA timetable and 2025 KPSEA/KJSEA user guide §§11.4-11.5; https://www.knec.ac.ke/wp-content/uploads/2026/02/2026-KPSEA-TIMETABLE.pdf",
  classification:status === "practice" ? "OFFICIAL REQUIREMENT UNVERIFIED" : "UNSUPPORTED", structureStatus:status === "practice" ? "School-configured MCQ count/marks; official counts unknown" : status === "access" ? "2026 timetable identity and 60-minute duration verified; signed-language media and response contract unavailable" : "Combined or renamed national subject lacks verified local curriculum crosswalk",
  markingRubricStatus:status === "practice" ? "School MCQ key validated; KNEC key/OMR not reproduced" : "Not implemented", wizardAvailability:status === "practice" ? "school practice only" : "not offered",
  automatedTest:status === "practice" ? "representative mock provider to both PDFs" : "negative applicability tests", localCurriculumStatus:liveStatus("Grade 6", subject),
  remainingBlocker:status === "access" ? "Obtain verified accessible source media, response, item count and scoring contract" : "Retrieve official item/mark and subject crosswalk contract; public KPSEA regulation attachment was inaccessible on 13 October 2026",
});

// The 23 April circular identifies the assessed learning areas, but actual
// project/performance tasks and scoring guides are served through KNEC CBA.
const primaryJuniorProjects: Array<[string, string]> = [
  ["Grade 3", "Integrated Learning Assessment"],
  ...["Grade 7", "Grade 8"].flatMap(grade => ["Agriculture", "Creative Arts and Sports", "Integrated Science"].map(subject => [grade, subject] as [string, string])),
];
for (const [grade, subject] of primaryJuniorProjects) add({ curriculum:"CBC/CBE", grade, subject, assessmentSystem:"KNEC SBA project/performance", yearVersion:"2026 circular, 23 April 2026", assessmentType:"SBA project/performance", paperComponent:`${subject} project or performance task`, paperCode:"KNEC CBA portal task unavailable",
  officialEvidence:"KNEC 2026 Grades 3, 7, 8 and SNE project/performance guidelines §9, 23 April 2026; https://www.knec.ac.ke/wp-content/uploads/2026/04/Guidelines-and-schedule-for-Grades-378-and-SNE-Projects.pdf",
  classification:"UNSUPPORTED", structureStatus:"Grade and assessed learning area verified; actual task, evidence and response contract held in authenticated CBA portal", markingRubricStatus:"KNEC scoring guide unavailable; teacher assessor and score upload required", wizardAvailability:"official SBA disabled; no national task generated", automatedTest:"audit identity and unavailability regression only", localCurriculumStatus:liveStatus(grade,subject),
  remainingBlocker:"Obtain authorized KNEC CBA task, materials, safety and scoring guide; Grade 3 subject and Creative Arts and Sports local identity crosswalk unresolved",
});

for (const subject of ["Mathematics","English","Kiswahili","Chemistry","Biology","Physics","Christian Religious Education"]) {
  const components = resolveApplicableAssessmentComponents(contextFor("Form 4",subject),"mock","kcse_style");
  for (const {component} of components) add({ curriculum:"8-4-4", grade:"Form 4", subject, assessmentSystem:"KCSE-style school mock", yearVersion:"2026 identity; section format unresolved", assessmentType:"mock", paperComponent:component.officialLabel, paperCode:component.paperCode,
    officialEvidence:"KNEC 2026 KCSE timetable, 19 February 2026; https://www.knec.ac.ke/wp-content/uploads/2026/02/2026-KCSE-Timetable.pdf; 2024 KCSE regulations §24 labels its structure 2006 format",
    classification:"OFFICIAL REQUIREMENT UNVERIFIED", structureStatus:"2026 identity and duration known; fixed 2026 marks/sections/choice not enforced", markingRubricStatus:component.deliveryMode === "PRACTICAL" ? "Teacher-only practical rubric cannot reproduce KNEC apparatus/scoring" : "School-derived marking; national scheme not claimed",
    wizardAvailability:"research identity selectable for school mock only", automatedTest:component.paperCode === "233/1" ? "full offline fixture; identity tests" : "component identity/duration tests only", localCurriculumStatus:liveStatus("Form 4",subject),
    remainingBlocker:"Verify applicability of §24 historical 2006 format to 2026 and obtain current paper/scoring contract",
  });
}
for (const item of live.filter(row => /^Grade (10|11|12)$/.test(row.grade))) add({ curriculum:"CBC/CBE", grade:item.grade, subject:item.subject, assessmentSystem:"Senior School SBA", yearVersion:item.grade === "Grade 10" ? "2026 Grade 10 schedule; task version unavailable" : "2026 Grade 10 schedule does not establish this grade's assessment year", assessmentType:"SBA", paperComponent:"Subject-specific written/project/practical/performance task", paperCode:"KNEC CBA portal task unavailable",
  officialEvidence:"KNEC Grade 10 vocational SBA schedule, June 2026; https://www.knec.ac.ke/wp-content/uploads/2026/06/Schedule-Instructions-for-2026-Grade-10-Vocational-SBAs.pdf",
  classification:item.grade === "Grade 10" ? "OFFICIAL REQUIREMENT UNVERIFIED" : "NOT APPLICABLE", structureStatus:item.grade === "Grade 10" ? "2026 schedule and portal administration known; subject task contract unavailable" : "Grade 11/12 applicability in 2026 not established by Grade 10 schedule", markingRubricStatus:"KNEC portal rubric unavailable; teacher-defined school tools only", wizardAvailability:"official SBA disabled; teacher-defined school category may be offered", automatedTest:"no official task fixture", localCurriculumStatus:item.status,
  remainingBlocker:"Need KNEC-authorized subject task and scoring guide, year applicability and renderer; ICT/PE school-only distinction per 2026 circular",
});

rows.sort((a,b) => a.curriculum.localeCompare(b.curriculum) || a.grade.localeCompare(b.grade,undefined,{numeric:true}) || a.subject.localeCompare(b.subject) || a.assessmentSystem.localeCompare(b.assessmentSystem) || a.paperCode.localeCompare(b.paperCode));
for (const row of rows) {
  let contracts: McqContract[] | null = null;
  if (row.assessmentSystem === "KJSEA school practice") {
    const component = resolveApplicableAssessmentComponents(contextFor(row.grade, row.subject), "kjsea_practice", "kjsea_style").find(entry => entry.component.paperCode === row.paperCode)?.component;
    if (component) contracts = resolveMcqContracts(resolveAssessmentProfile({ ...contextFor(row.grade, row.subject), assessmentType: "kjsea_practice", examStructure: "kjsea_style", component, requestedMarks: 100, requestedDurationMinutes: 100 }));
  } else if (row.assessmentSystem === "KPSEA" && row.wizardAvailability === "school practice only") {
    contracts = resolveMcqContracts(resolveAssessmentProfile({ ...contextFor(row.grade, row.subject), assessmentType: "kpsea_practice", examStructure: "standard", component: null, requestedMarks: 30, requestedDurationMinutes: Number(row.paperComponent.match(/\((\d+) min\)/)?.[1]) }));
  } else if (row.assessmentSystem === "SCHOOL_CUSTOM") {
    const profile = resolveAssessmentProfile({ ...contextFor(row.grade, row.subject), assessmentType: "custom", examStructure: "standard", component: null, requestedMarks: 30, requestedDurationMinutes: 45, schoolMcqMode: row.paperCode === "school-mcq" ? "mcq" : "written" });
    contracts = resolveMcqContracts(profile);
  }
  const applicability = contracts?.[0]?.applicability ?? "UNVERIFIED";
  row.mcqApplicability = applicability;
  row.mcqEvidence = contracts?.[0]?.evidence ?? "OFFICIAL_UNVERIFIED";
  row.mcqSections = contracts?.map(item => item.sectionId).filter(Boolean).join("; ") ?? "";
  row.mcqItemCounts = contracts?.map(item => item.itemCount ?? "unknown").join("; ") ?? "";
  row.mcqSectionMarks = contracts?.map(item => item.sectionMarks ?? "unknown").join("; ") ?? "";
  row.mcqItemMarks = contracts?.map(item => item.itemMarks ?? "unknown").join("; ") ?? "";
  row.mcqOfficialOptionCount = contracts?.map(item => item.officialOptionCount ?? "unknown").join("; ") ?? "unknown";
  row.mcqSchoolOptionCount = contracts?.map(item => item.generationOptionCount ?? "none").join("; ") ?? "";
  row.mcqResponseMedia = contracts?.map(item => item.responseMedia ?? "unknown").join("; ") ?? "";
  row.mcqSource = contracts?.[0]?.sourceUrl ?? (applicability === "UNVERIFIED" ? "No verified component-level MCQ contract" : "School-defined profile");
}
const csv = [fields.join(","), ...rows.map(row => fields.map(field => `"${row[field].replaceAll('"','""')}"`).join(","))].join("\n") + "\n";
writeFileSync(outputPath,csv);
const subjectFields = ["subject","configuredGrades","localCandidateGrades","liveCurriculumGrades","readyDocumentGrades","nationalComponents","nationalStatus","mcqCoverageByComponent","offlineStructuralFixture","academicQualityStatus","remainingBlocker"];
const subjectRows = [...new Set(live.map(row => row.subject))].sort().map(subject => {
  const pairs = live.filter(row => row.subject === subject);
  const national = rows.filter(row => row.subject === subject && row.assessmentSystem !== "SCHOOL_CUSTOM");
  const candidates = pairs.filter(row => row.localCandidate);
  const active = pairs.filter(row => Number(row.activeSubstrands) > 0);
  const readyPairs = pairs.filter(row => ready(row.status));
  return { subject, configuredGrades:pairs.map(row => row.grade).join("; "), localCandidateGrades:candidates.map(row => row.grade).join("; "), liveCurriculumGrades:active.map(row => row.grade).join("; "), readyDocumentGrades:readyPairs.map(row => row.grade).join("; "), nationalComponents:national.filter(row => row.assessmentSystem !== "Senior School SBA").map(row => `${row.paperCode} (${row.assessmentSystem})`).join("; "), nationalStatus:[...new Set(national.map(row => row.classification))].join("; ") || "NOT APPLICABLE", mcqCoverageByComponent:["School default: PROHIBITED (SCHOOL_DEFINED)", "Teacher-selected school MCQ: ALLOWED (SCHOOL_DEFINED)", ...national.filter(row => row.assessmentSystem !== "Senior School SBA").map(row => `${row.paperCode}: ${row.mcqApplicability} (${row.mcqEvidence})`)].join("; "), offlineStructuralFixture:candidates.length ? "all candidate blueprints; one full pipeline representative for this subject" : "no local candidate fixture", academicQualityStatus:"UNVERIFIED: deterministic fixtures establish structural contracts, not subject accuracy", remainingBlocker:readyPairs.length ? "Ready local document does not prove complete grade/subject coverage or academic quality" : "No ready authorized local textbook document; live curriculum or candidate gaps may also apply" };
});
writeFileSync(subjectOutputPath,[subjectFields.join(","),...subjectRows.map(row=>subjectFields.map(field=>`"${row[field as keyof typeof row].replaceAll('"','""')}"`).join(","))].join("\n")+"\n");
const gapFields = ["subject","liveGradeRows","classification","publishedDesigns","possibleCrosswalkEvidence","nextStep"];
const gapRows = subjectRows.filter(row => !row.localCandidateGrades).map(row => {
  const pairRows = live.filter(item => item.subject === row.subject);
  const metadataOnly = pairRows.some(item => item.status === "NO_ACTIVE_CURRICULUM");
  const listedDesigns = unavailableDesigns.records.filter(item => item.subject === row.subject);
  const possibleAlias = row.subject === "Indigenous Languages" || row.subject === "Mandarin Chinese";
  const possibleCrosswalkEvidence = row.subject === "Indigenous Languages" ? "Local Grade 9 Indigenous Language candidate cites a KICD document titled Indigenous Languages Grade 9; database subject identity is not verified"
    : row.subject === "Mandarin Chinese" ? "Local Grade 9 Mandarin candidate cites a KICD document titled Mandarin Grade 9; expanded catalogue name may be distinct"
    : "No verified grade-specific local candidate or alias mapping";
  return { subject:row.subject, liveGradeRows:pairRows.map(item=>`${item.grade}:${item.status}`).join("; "),
    classification:listedDesigns.length ? "PUBLISHED_DESIGN_SOURCE_UNAVAILABLE" : possibleAlias ? "POSSIBLE_ALIAS_UNVERIFIED" : metadataOnly ? "METADATA_ONLY_NO_ACTIVE_CURRICULUM" : "CATALOGUE_ONLY_NO_LOCAL_CANDIDATE",
    publishedDesigns:listedDesigns.map(item=>`${item.grade}: ${item.title} (${item.url})`).join("; "), possibleCrosswalkEvidence,
    nextStep:listedDesigns.length ? "Obtain the KICD design content through an authorized accessible source, then import exact grade strands with provenance; the listed title alone is insufficient" : "Check the exact KICD design, grade, curriculum, subject ID and live strands before any import or alias; do not reuse another subject's curriculum by name alone" };
});
writeFileSync(gapOutputPath,[gapFields.join(","),...gapRows.map(row=>gapFields.map(field=>`"${row[field as keyof typeof row].replaceAll('"','""')}"`).join(","))].join("\n")+"\n");
const counts = Object.fromEntries([...new Set(rows.map(row => row.classification))].map(status => [status,rows.filter(row => row.classification === status).length]));
process.stdout.write(JSON.stringify({ rows:rows.length, subjects:subjectRows.length, catalogueGaps:gapRows.length, localPairs:live.length, kjsea:kjsea.length, kpsea:kpsea.length, kcse:rows.filter(row => row.assessmentSystem === "KCSE-style school mock").length, counts, outputPath, subjectOutputPath, gapOutputPath }) + "\n");

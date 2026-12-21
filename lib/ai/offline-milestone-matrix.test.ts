import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import test from "node:test";
import { getSchoolAssessmentType, resolveAssessmentRules, resolveTeacherDefinedCbcComponents, type AssessmentContext, type ExamStructure, type SchoolAssessmentTypeId } from "../assessment/rules.ts";
import { resolveAssessmentProfile } from "../assessment/profiles.ts";
import { describeMcqBlueprintViolations } from "../assessment/mcq-contract.ts";
import { buildExamBlueprint } from "../blueprint/engine.ts";
import type { BlueprintCurriculumNode, BlueprintInput } from "../blueprint/types.ts";
import { describeStructuralViolations, generateQuestionContentWithCompletion, generateMarkingContentWithCompletion, projectBlueprint, type GeneratedExam } from "./generation-core.ts";
import { applyEditableChanges, editableExamOrThrow, validateCanonicalStructure } from "../exam-editor/core.ts";
import { buildExamDocument } from "../exam-document/model.ts";
import { renderExamPdf } from "../exam-document/pdf.tsx";
import { persistGeneratedExamCore } from "./persistence-core.ts";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

type Case = { name: string; file: string; system: "CBC" | "8-4-4"; level: string; grade: string; subject: string; mode: SchoolAssessmentTypeId; structure: ExamStructure; componentCode?: string; teacherWritten?: boolean; teacherCategory?: "WRITTEN" | "SBA_WRITTEN"; schoolMcqMode?: "mcq" | "mixed"; schoolMcqCount?: number; marks: number; minutes: number };

const cases: Case[] = [
  { name: "Grade 6 written school assessment", file: "grade-6/mathematics.json", system: "CBC", level: "Upper Primary", grade: "Grade 6", subject: "Mathematics", mode: "cat", structure: "standard", marks: 30, minutes: 45 },
  { name: "Grade 6 English teacher-selected school MCQ", file: "grade-6/english.json", system: "CBC", level: "Upper Primary", grade: "Grade 6", subject: "English", mode: "cat", structure: "standard", schoolMcqMode: "mcq", marks: 20, minutes: 35 },
  { name: "Grade 8 Integrated Science teacher-selected school MCQ", file: "grade-8/integrated-science.json", system: "CBC", level: "Junior School", grade: "Grade 8", subject: "Integrated Science", mode: "cat", structure: "standard", schoolMcqMode: "mcq", marks: 20, minutes: 35 },
  { name: "Grade 8 Integrated Science teacher-selected mixed paper", file: "grade-8/integrated-science.json", system: "CBC", level: "Junior School", grade: "Grade 8", subject: "Integrated Science", mode: "cat", structure: "standard", schoolMcqMode: "mixed", schoolMcqCount: 8, marks: 20, minutes: 35 },
  { name: "Grade 6 KPSEA school MCQ practice", file: "grade-6/mathematics.json", system: "CBC", level: "Upper Primary", grade: "Grade 6", subject: "Mathematics", mode: "kpsea_practice", structure: "standard", marks: 30, minutes: 80 },
  { name: "Grade 9 KJSEA Mathematics 903 practice", file: "grade-9/mathematics.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Mathematics", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "903", marks: 100, minutes: 120 },
  { name: "Grade 9 KJSEA English 901/2 practice", file: "grade-9/english.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "English", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "901/2", marks: 50, minutes: 105 },
  { name: "Grade 9 KJSEA Kiswahili 902/2 practice", file: "grade-9/kiswahili.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Kiswahili", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "902/2", marks: 50, minutes: 105 },
  { name: "Grade 9 KJSEA Integrated Science 905/1 practice", file: "grade-9/integrated-science.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Integrated Science", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "905/1", marks: 70, minutes: 100 },
  { name: "Grade 9 KJSEA Integrated Science 905/2 written practical practice", file: "grade-9/integrated-science.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Integrated Science", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "905/2", marks: 30, minutes: 60 },
  { name: "Grade 9 KJSEA Social Studies 907 practice", file: "grade-9/social-studies.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Social Studies", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "907", marks: 100, minutes: 90 },
  { name: "Grade 9 KJSEA CRE 908 practice", file: "grade-9/christian-religious-education.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Christian Religious Education", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "908", marks: 100, minutes: 90 },
  { name: "Grade 9 KJSEA Agriculture 906/1 practice", file: "grade-9/agriculture.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Agriculture", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "906/1", marks: 70, minutes: 100 },
  { name: "Grade 9 KJSEA IRE 909 practice", file: "grade-9/islamic-religious-education.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Islamic Religious Education", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "909", marks: 100, minutes: 90 },
  { name: "Grade 9 KJSEA HRE 910 practice", file: "grade-9/hindu-religious-education.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Hindu Religious Education", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "910", marks: 100, minutes: 90 },
  { name: "Grade 9 KJSEA Creative Arts and Sports 911/2 practice", file: "grade-9/creative-arts.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Creative Arts", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "911/2", marks: 100, minutes: 100 },
  { name: "Grade 9 KJSEA Pre-Technical 912/1 practice", file: "grade-9/pre-technical-studies.json", system: "CBC", level: "Junior School", grade: "Grade 9", subject: "Pre-Technical Studies", mode: "kjsea_practice", structure: "kjsea_style", componentCode: "912/1", marks: 80, minutes: 100 },
  { name: "Grade 10 teacher customized CBC written", file: "grade-10-core-mathematics.json", system: "CBC", level: "Senior School", grade: "Grade 10", subject: "Core Mathematics", mode: "cat", structure: "standard", teacherWritten: true, marks: 30, minutes: 45 },
  { name: "Grade 11 teacher customized CBC written", file: "grade-11-core-mathematics.json", system: "CBC", level: "Senior School", grade: "Grade 11", subject: "Core Mathematics", mode: "cat", structure: "standard", teacherWritten: true, marks: 30, minutes: 45 },
  { name: "Grade 10 Biology teacher-defined SBA written tool", file: "grade-10-biology.json", system: "CBC", level: "Senior School", grade: "Grade 10", subject: "Biology", mode: "assignment", structure: "standard", teacherCategory: "SBA_WRITTEN", marks: 30, minutes: 45 },
  { name: "Form 4 legacy KCSE Chemistry 233/1 school mock", file: "form-4/chemistry.json", system: "8-4-4", level: "Secondary", grade: "Form 4", subject: "Chemistry", mode: "mock", structure: "kcse_style", componentCode: "233/1", marks: 80, minutes: 120 },
];

function localCurriculumCandidates(directory = new URL("../../curriculum/official/", import.meta.url), prefix = ""): Case[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory()) return localCurriculumCandidates(new URL(`${entry.name}/`, directory), `${relative}/`);
    if (!entry.name.endsWith(".json")) return [];
    const candidate = JSON.parse(readFileSync(new URL(entry.name, directory), "utf8"));
    const grade = candidate.grade ?? candidate.form;
    if (typeof grade !== "string" || typeof candidate.subject !== "string") return [];
    const year = Number(grade.replace(/\D/g, ""));
    const system = grade.startsWith("Form") ? "8-4-4" : "CBC";
    const level = system === "8-4-4" ? "Secondary" : year <= 3 ? "Lower Primary" : year <= 6 ? "Upper Primary" : year <= 9 ? "Junior School" : "Senior School";
    return [{ name: `${grade} ${candidate.subject} school-written inventory`, file: relative, system, level, grade, subject: candidate.subject, mode: "cat", structure: "standard", teacherWritten: level === "Senior School", marks: 20, minutes: 30 } satisfies Case];
  });
}

const inventoryCases = localCurriculumCandidates().sort((a, b) => a.grade.localeCompare(b.grade, "en", { numeric: true }) || a.subject.localeCompare(b.subject));
const gradePreference = (grade: string) => grade === "Grade 9" ? 100 : grade === "Grade 6" ? 90 : grade === "Grade 10" ? 80 : grade === "Grade 11" ? 75 : grade === "Form 4" ? 70 : grade === "Grade 8" ? 60 : grade === "Grade 7" ? 55 : Number(grade.replace(/\D/g, ""));
const representativeBySubject = new Map<string, Case>();
for (const item of [...inventoryCases].sort((a, b) => gradePreference(b.grade) - gradePreference(a.grade))) {
  if (!representativeBySubject.has(item.subject)) representativeBySubject.set(item.subject, item);
}
const representativeSubjects = [...representativeBySubject.values()].sort((a, b) => a.subject.localeCompare(b.subject));

function curriculumFromLocalCandidate(config: Case): BlueprintCurriculumNode[] {
  const source = JSON.parse(readFileSync(new URL(`../../curriculum/official/${config.file}`, import.meta.url), "utf8"));
  assert.equal(source.subject, config.subject);
  const gradeId = config.grade.toLowerCase().replace(" ", "-");
  const subjectId = config.subject.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  const parents = source.strands ?? source.topics;
  return parents.slice(0, 3).flatMap((parent: { name: string; order: number; subStrands?: Array<{ name: string; order: number }>; subTopics?: Array<{ name: string; order: number }> }, parentIndex: number) => {
    const children = parent.subStrands ?? parent.subTopics ?? [{ name: parent.name, order: 1 }];
    return children.slice(0, 2).map((child, childIndex) => ({
      curriculumId: `${gradeId}-${subjectId}-${parentIndex}-${childIndex}`,
      parentId: `${gradeId}-${subjectId}-${parentIndex}`,
      parentName: parent.name,
      name: child.name,
      parentSortOrder: parent.order ?? parentIndex + 1,
      sortOrder: child.order ?? childIndex + 1,
      gradeId,
      subjectId,
      isActive: true,
      verificationStatus: "verified_official" as const,
      sourceRef: source.source.officialDocument ?? source.source.archiveDocument,
      outcomesAvailable: config.system === "8-4-4",
    }));
  });
}

function wizardBlueprintInput(config: Case): BlueprintInput {
  const context: AssessmentContext = { educationSystem: config.system, level: config.level, gradeName: config.grade, subjectName: config.subject };
  const rules = resolveAssessmentRules(context, config.mode, config.structure);
  const assessmentType = getSchoolAssessmentType(config.mode)!;
  const teacherComponents = resolveTeacherDefinedCbcComponents(context, config.mode);
  const component = config.teacherWritten || config.teacherCategory
    ? teacherComponents.find(item => item.category === (config.teacherCategory ?? "WRITTEN")) ?? null
    : config.componentCode
      ? rules.officialComponentRule?.components.find(item => item.paperCode === config.componentCode) ?? null
      : null;
  if (config.componentCode || config.teacherWritten || config.teacherCategory) assert.ok(component, `${config.name}: component unavailable`);
  return {
    educationSystem: config.system,
    educationLevel: config.level,
    gradeId: config.grade.toLowerCase().replace(" ", "-"),
    gradeName: config.grade,
    subjectId: config.subject.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
    subjectName: config.subject,
    assessmentType,
    examStructure: config.structure,
    allowedExamStructures: rules.allowedExamStructures,
    component,
    allowedComponentIds: [...(rules.officialComponentRule?.verificationStatus === "VERIFIED" ? rules.officialComponentRule.components.map(item => item.id) : []), ...teacherComponents.map(item => item.id)],
    assessmentProfile: resolveAssessmentProfile({ educationSystem: config.system, level: config.level, gradeName: config.grade, subjectName: config.subject, assessmentType: config.mode, examStructure: config.structure, component, requestedMarks: config.marks, requestedDurationMinutes: config.minutes, schoolMcqMode: config.schoolMcqMode, schoolMcqCount: config.schoolMcqCount }),
    totalMarks: config.marks,
    durationMinutes: config.minutes,
    difficulty: "medium",
    curriculum: curriculumFromLocalCandidate(config),
    seed: `offline-${config.file}`,
  };
}

for (const config of cases) {
  test(`${config.name}: wizard selection compiles a deterministic canonical blueprint from local curriculum evidence`, () => {
    const input = wizardBlueprintInput(config);
    const first = buildExamBlueprint(input);
    const second = buildExamBlueprint(input);
    assert.deepEqual(first, second);
    assert.equal(first.totalMarks, config.marks);
    assert.equal(first.durationMinutes, config.minutes);
    assert.equal(first.questionSlots.reduce((total, slot) => total + slot.targetMarks, 0), config.marks);
    assert.equal(first.validation.isValid, true);
    assert.ok(first.questionSlots.length > 0);
    assert.ok(first.questionSlots.every(slot => slot.curriculumTargetIds.every(id => input.curriculum.some(node => node.curriculumId === id))));
    if (config.teacherWritten || config.teacherCategory) assert.equal(first.component?.source, "teacher_defined");
    if (config.teacherCategory) assert.equal(first.component?.category, config.teacherCategory);
    if (config.componentCode) assert.equal(first.component?.paperCode, config.componentCode);
  });
}

test("every local subject-grade curriculum candidate is inventoried and compiles a school-written blueprint", () => {
  const csv = readFileSync(new URL("../../docs/ASSESSMENT_4A_CONFIGURED_COVERAGE_2026-10-13.csv", import.meta.url), "utf8");
  const catalogueNames = new Set(csv.split(/\r?\n/).map(line => /^"[^"]*","[^"]*","([^"]*)"/.exec(line)?.[1]).filter((name): name is string => Boolean(name && name !== "No configured subject-grade mapping")));
  assert.equal(catalogueNames.size, 51, "the recorded development subject catalogue changed; refresh the coverage audit before claiming reliability");
  assert.equal(inventoryCases.length, 151, "local grade-subject candidate count changed; review coverage before accepting tests");
  assert.ok(inventoryCases.every(config => catalogueNames.has(config.subject)));
  for (const config of inventoryCases) {
    const input = wizardBlueprintInput(config);
    const blueprint = buildExamBlueprint(input);
    assert.equal(blueprint.validation.isValid, true, config.name);
    assert.equal(blueprint.totalMarks, 20, config.name);
    assert.ok(blueprint.questionSlots.length > 0, config.name);
    assert.ok(blueprint.questionSlots.every(slot => slot.curriculumTargetIds.every(id => input.curriculum.some(node => node.curriculumId === id))), config.name);
    assert.equal(blueprint.assessmentProfile.ruleStatus, "SCHOOL_HEURISTIC", config.name);
  }
});

const settings = [
  "market garden harvest", "river bridge survey", "school library catalogue", "rainfall weather station", "solar cooker experiment",
  "community water project", "football field measurement", "seed germination record", "village clinic inventory", "classroom recycling plan",
  "road safety campaign", "tree nursery ledger", "music rehearsal schedule", "farm irrigation channel", "wildlife conservation poster",
  "bus journey timetable", "craft workshop estimate", "lake shoreline map", "health club attendance", "electric circuit notebook",
  "bakery ingredient register", "school debate notes", "county museum display", "playground equipment order", "forest trail guide",
  "market stall receipt", "community theatre scene", "science fair report", "sports day programme", "household energy chart",
  "beekeeping activity sheet", "wetland bird count", "clean water notice", "school magazine article", "medical supply checklist",
  "community garden map", "class council minutes", "weather forecast bulletin", "harvest transport record", "reading club journal",
];

function mockQuestion(slot: ReturnType<typeof projectBlueprint>["slots"][number], index: number, subject: string) {
  const cycle = Math.floor(index / settings.length);
  const setting = `${settings[index % settings.length]} linked to ${settings[(index + 5 + cycle * 9) % settings.length]}`;
  const secondSetting = settings[(index + 11 + cycle * 7) % settings.length];
  const thirdSetting = settings[(index + 23 + cycle * 13) % settings.length];
  const topic = slot.curriculumTargets[0]?.displayName ?? subject;
  const objective = slot.allowedType === "objective";
  const isMath = subject.includes("Mathematics");
  const text = objective
    ? isMath
      ? `A record for ${topic} shows ${index + 3} items in the ${setting} and ${index + 7} items in the ${secondSetting}. What is their total?`
      : subject === "Creative Arts"
        ? `A class compares a ${secondSetting} performance with a ${thirdSetting} visual work while studying ${topic}. Which choice would best help an audience understand the work?`
        : subject.endsWith("Religious Education")
          ? `During the ${setting}, which action best applies a respectful principle connected with ${topic}?`
          : subject === "Pre-Technical Studies"
            ? `Before a ${setting} workshop task related to ${topic}, which safety check is most appropriate?`
            : subject === "Agriculture"
              ? `Learners observe a change in the ${setting} while studying ${topic}. Which response best uses that observation?`
              : `In the ${setting}, a class compares two observations related to ${topic}. Which response is best supported by the evidence?`
    : slot.allowedMarkingModels[0] === "practical_rubric"
      ? `In a written practical-skills investigation about ${topic}, Trial A recorded ${index + 3} units and Trial B recorded ${index + 5} units. State the observed numerical change and explain one conclusion supported by those results.`
    : isMath
    ? `The ${setting} compares a ${secondSetting} with a ${thirdSetting}. Two recorded quantities are ${index + 3} and ${index + 7}. Calculate their sum and state one checking step for ${topic}.`
    : subject === "English"
      ? slot.allowedType === "extended_response"
        ? `Write an original school composition set around the ${setting}. Include a clear opening, development and conclusion relevant to ${topic}.`
        : `Explain how a speaker in a short classroom account about the ${setting} could communicate the main idea related to ${topic}.`
      : subject.endsWith("Religious Education")
        ? `At the ${setting}, a class compares a ${secondSetting} decision with a ${thirdSetting} decision. Explain one principle related to ${topic} and describe a respectful application in this setting.`
        : subject === "Agriculture"
          ? `For the ${setting}, learners compare a ${secondSetting} record with a ${thirdSetting} record in a garden activity about ${topic}. Describe a relevant observation and explain a suitable next step.`
          : subject === "Pre-Technical Studies"
            ? `During a ${setting} workshop task, a learner checks a ${secondSetting} tool before preparing a ${thirdSetting} product related to ${topic}. Identify a relevant safety check and explain its purpose.`
            : subject === "Creative Arts"
              ? `For the ${setting}, learners compare a ${secondSetting} performance with a ${thirdSetting} visual work. Explain one creative choice linked to ${topic} and how it affects an audience.`
            : `During the ${setting}, a learner compares a ${secondSetting} with a ${thirdSetting} and observes a change connected with ${topic}. Explain a valid scientific observation and one conclusion.`;
  const correct = isMath ? String(2 * index + 10)
    : subject.endsWith("Religious Education") ? "A respectful action consistent with the principle"
    : subject === "Pre-Technical Studies" ? "A relevant safety check and its purpose"
    : subject === "Agriculture" ? "A next step based on the recorded observation"
    : subject === "Creative Arts" ? "A creative choice linked to its audience effect"
    : "A valid observation";
  const options = !objective ? [] : isMath
    ? [correct, String(2 * index + 9), String(2 * index + 11), String(index + 7)]
    : [correct, "An unrelated guess", "A statement without evidence", "A copied label"];
  const religiousTasks = [
    `During a community food drive, explain how ${topic} guides fair distribution and respectful treatment of families.`,
    `A learner hears a disagreement at school. Describe how ${topic} informs listening, reconciliation, and a peaceful response.`,
    `At a neighbourhood clean-up, identify a duty connected with ${topic} and explain responsible care for shared spaces.`,
    `A class is planning a visit to an elderly neighbour. Explain how ${topic} shapes compassion, consent, and practical support.`,
    `During a discussion about honesty, describe a truthful choice informed by ${topic} and its effect on trust among friends.`,
    `A family considers how to welcome a new neighbour. Apply ${topic} to hospitality, inclusion, and respectful communication.`,
    `A student finds a lost wallet on a bus. Explain how ${topic} guides returning property and acting with integrity.`,
    `A youth group plans a tree planting event. Describe how ${topic} relates to stewardship and long-term care of the environment.`,
    `Two classmates disagree over a shared project. Use ${topic} to propose a fair process for cooperation and accountability.`,
    `A community member is ill and isolated. Explain how ${topic} informs a safe visit and ongoing neighbourly support.`,
    `At a school assembly, a speaker spreads an unverified rumour. Apply ${topic} to checking claims and preventing harm.`,
    `A family budgets for essential needs and charity. Describe how ${topic} informs wise spending and generous service.`,
    `During a sports match, an official makes a disputed decision. Explain how ${topic} supports restraint and respectful conduct.`,
    `A learner is invited to exclude someone from a group. Use ${topic} to explain belonging and a constructive intervention.`,
    `A village meeting discusses access to clean water. Describe how ${topic} guides shared responsibility and equitable access.`,
    `A pupil admits making a mistake in a laboratory. Apply ${topic} to honest reporting and making amends safely.`,
    `A class prepares a cultural celebration. Explain how ${topic} supports respect for differences and thoughtful participation.`,
    `A neighbour needs help after a flood. Describe how ${topic} guides practical relief and care for vulnerable people.`,
    `A student receives praise for group work. Use ${topic} to discuss humility and recognising the contributions of others.`,
    `A school committee reviews a complaint. Explain how ${topic} supports impartial hearing and a reasoned decision.`,
  ];
  const contextualizedText = subject.endsWith("Religious Education")
    ? `${religiousTasks[index % religiousTasks.length]} Consider the ${setting}, ${secondSetting}, ${thirdSetting}, and ${settings[(index + 31) % settings.length]} as separate classroom evidence contexts.`
    : `${text} Use the ${setting}, ${secondSetting}, and ${thirdSetting} records as the distinct context for this item.`;
  return { slotId: slot.slotId, topic, text: contextualizedText, options, visual: null, selectedVisualId: null };
}

async function mockGeneratedExam(config: Case, input = wizardBlueprintInput(config)) {
  const blueprint = buildExamBlueprint(input);
  const projected = projectBlueprint(blueprint);
  const sections = await generateQuestionContentWithCompletion(
    { blueprint, topics: [], subjectName: config.subject, gradeName: config.grade, level: config.level, examType: config.mode, difficulty: "medium", visualEvidenceIntent: "none" },
    async messages => {
      const prompt = messages[1]?.content;
      const match = typeof prompt === "string" ? prompt.match(/Fixed slots=(\[.*?\]) CURRICULUM=/s) : null;
      assert.ok(match, "fixed provider slot batch is present");
      const batch = JSON.parse(match[1]) as Array<{ slotId: string }>;
      return JSON.stringify({ questions: batch.map(row => {
        const index = projected.slots.findIndex(slot => slot.slotId === row.slotId);
        assert.ok(index >= 0);
        return mockQuestion(projected.slots[index], index, config.subject);
      }) });
    },
  );
  let markingIndex = 0;
  const marking = await generateMarkingContentWithCompletion({ blueprint, questions: sections }, async messages => {
    const prompt = messages.at(-1)?.content;
    if (typeof prompt === "string" && prompt.startsWith("Mark each finalized one-mark MCQ.")) {
      const start = prompt.indexOf(" QUESTIONS=");
      assert.ok(start >= 0, "objective marking batch includes finalized questions");
      const batch = JSON.parse(prompt.slice(start + " QUESTIONS=".length)) as Array<{ slotId: string }>;
      const entries = batch.map((question, offset) => {
        assert.equal(projected.slots[markingIndex + offset]?.slotId, question.slotId);
        return { slotId: question.slotId, correctOptionIndex: 0,
          explanation: "The first option is supported by the stated observation or calculation." };
      });
      markingIndex += batch.length;
      return JSON.stringify({ entries });
    }
    const slot = projected.slots[markingIndex++];
    const model = slot.allowedMarkingModels[0];
    const marking_notes = `Award marks for a response that addresses the task in ${settings[(markingIndex - 1) % settings.length]}.`;
    if (model === "numerical_method") return JSON.stringify({ marking_notes, numericalMethod: { finalAnswer: `${2 * (markingIndex - 1) + 10} units`, methodSteps: [{ step: "Add the two given quantities and check the resulting total.", marks: slot.marks }], accuracyMarks: 0 } });
    if (model !== "point_based") return JSON.stringify({ marking_notes, rubric: [{ criterion: model === "practical_rubric" ? "Observed change and supported conclusion" : "Relevant task response", descriptor: model === "practical_rubric" ? `Trial B exceeds Trial A by 2 units; a valid conclusion describes an increase between these two recorded trials without claiming an unmeasured cause.` : "The response addresses the stated setting with an organized explanation and a supported conclusion.", marks: slot.marks }] });
    const question = sections.flatMap(section => section.questions).find(item => item.slotId === slot.slotId);
    return JSON.stringify({ marking_notes, answer: slot.allowedType === "objective" ? question?.options?.[0] : `A supported response explains the task involving ${settings[(markingIndex - 1) % settings.length]}.`, allocations: [{ label: "Gives a supported response to the stated task", marks: slot.marks }], ...(slot.allowedType === "objective" ? { correctOptionIndex: 0 } : {}) });
  });
  const exam: GeneratedExam = { instructions: projected.instructions ?? "Answer all questions.", sections, marking_scheme: marking };
  assert.deepEqual(describeStructuralViolations(exam, blueprint), []);
  return { exam, blueprint };
}

test("MCQ final gate catches duplicates, missing keys, and incorrect response media without discarding valid items", async () => {
  const config = cases.find(item => item.componentCode === "903")!;
  const { exam, blueprint } = await mockGeneratedExam(config);
  const objective = exam.sections.flatMap(section => section.questions).find(question => question.type === "objective")!;
  const marking = exam.marking_scheme.find(entry => entry.slotId === objective.slotId)!;
  assert.ok(objective.options?.length === 4);
  const originalOption = objective.options![1];
  objective.options![1] = objective.options![0];
  assert.match(describeStructuralViolations(exam, blueprint).join("\n"), /duplicate options/);
  objective.options![1] = originalOption;
  const originalDistractor = objective.options![2];
  objective.options![2] = "C";
  assert.match(describeStructuralViolations(exam, blueprint).join("\n"), /placeholder distractor/);
  objective.options![2] = originalDistractor;
  const originalKey = marking.correctOptionIndex;
  delete marking.correctOptionIndex;
  assert.match(describeStructuralViolations(exam, blueprint).join("\n"), /requires one valid correct option/);
  marking.correctOptionIndex = originalKey;
  const originalAnswer = marking.answer;
  marking.answer = objective.options![(originalKey! + 1) % objective.options!.length];
  assert.match(describeStructuralViolations(exam, blueprint).join("\n"), /answer different from its selected key/);
  marking.answer = originalAnswer;
  const slot = blueprint.questionSlots.find(slot => slot.id === objective.slotId)!;
  slot.response = { media: "question_paper" };
  assert.match(describeStructuralViolations(exam, blueprint).join("\n"), /requires omr response media/);
  slot.response = { media: "omr" };
  assert.deepEqual(describeStructuralViolations(exam, blueprint), []);
});

test("official MCQ gate rejects objective slots in prohibited and unverified components", () => {
  for (const code of ["901/2", "233/1"]) {
    const config = cases.find(item => item.componentCode === code)!;
    const blueprint = buildExamBlueprint(wizardBlueprintInput(config));
    assert.deepEqual(describeMcqBlueprintViolations(blueprint), []);
    blueprint.questionSlots[0].questionFamily = "objective";
    assert.match(describeMcqBlueprintViolations(blueprint).join("\n"), code === "901/2" ? /prohibited/ : /unverified/);
  }
  const required = buildExamBlueprint(wizardBlueprintInput(cases.find(item => item.componentCode === "903")!));
  required.questionSlots[0].targetMarks = 2;
  assert.match(describeMcqBlueprintViolations(required).join("\n"), /requires 1 mark\(s\) per item/);
  required.questionSlots.shift();
  assert.match(describeMcqBlueprintViolations(required).join("\n"), /requires 20 items/);
});

test("synthetic compulsory and optional section survives generation, marking, editor, and both PDFs", async () => {
  const config = cases.find(item => item.componentCode === "903")!;
  const input = wizardBlueprintInput(config);
  input.assessmentProfile = {
    ...input.assessmentProfile,
    sections: input.assessmentProfile.sections.map(section => section.id === "section-b"
      ? { ...section, questionCount: { exact: 8 }, selectionRule: { kind: "ANSWER_N_OF_M" as const, answerCount: 5, candidateCount: 8 } }
      : section),
  };
  const { exam, blueprint } = await mockGeneratedExam(config, input);
  assert.equal(blueprint.totalMarks, 100);
  assert.equal(blueprint.printedMarks, 148);
  assert.equal(exam.sections.flatMap(section => section.questions).reduce((sum, question) => sum + question.marks, 0), 148);
  assert.equal(exam.marking_scheme.reduce((sum, entry) => sum + entry.marks, 0), 148);
  const content = { instructions: exam.instructions, sections: exam.sections, meta: { blueprint, subjectName: config.subject, gradeName: config.grade, level: config.level } };
  const markingContent = { entries: exam.marking_scheme };
  const { exam: editable, marking } = editableExamOrThrow(content, markingContent);
  validateCanonicalStructure(editable, marking, blueprint);
  const documentInput = { id: "11111111-1111-4111-8111-111111111111", examType: config.mode, marks: 100, duration: 120, term: "Term 1", year: 2026, school: "Offline Test School", content, markingContent };
  const candidate = buildExamDocument(documentInput, "student");
  const scheme = buildExamDocument(documentInput, "marking");
  assert.equal(candidate.totalMarks, 100);
  assert.equal(candidate.printedMarks, 148);
  assert.equal(candidate.sections.find(section => section.id === "section-b")?.printedMarks, 128);
  assert.equal(scheme.markingEntries.length, exam.sections.flatMap(section => section.questions).length);
  for (const [kind, document] of [["candidate", candidate], ["scheme", scheme]] as const) {
    const paginationWarnings: string[] = [];
    const previousWarn = console.warn;
    console.warn = (...values: unknown[]) => { paginationWarnings.push(values.join(" ")); };
    let pdfBytes: Buffer;
    try { pdfBytes = await renderExamPdf(document); }
    finally { console.warn = previousWarn; }
    assert.doesNotMatch(paginationWarnings.join("\n"), /exceeds available height|can't wrap/i);
    if (process.env.CLIENT1_CAPTURE_CHOICE_PDF === "true") {
      mkdirSync("tmp/pdfs", { recursive: true });
      writeFileSync(`tmp/pdfs/synthetic-choice-${kind}.pdf`, pdfBytes);
    }
    const pdf = await getDocument({ data: new Uint8Array(pdfBytes), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
    const pageTexts: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const text = await page.getTextContent();
      pageTexts.push(text.items.map(item => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " "));
    }
    const fullText = pageTexts.join(" ");
    assert.match(fullText, /Answer any 5 of:/);
    assert.ok(pageTexts.some(pageText => pageText.includes("SECTION B") && pageText.includes("Answer any 5 of:")), `${kind} keeps the choice instruction with its section heading`);
    assert.match(fullText, /100/);
    assert.match(fullText, /148/);
    if (kind === "candidate") assert.match(fullText, /20\.\s+A record for Volume of Solids/);
    assert.doesNotMatch(fullText, /Answer all questions in this section\./);
    if (kind === "candidate") assert.doesNotMatch(fullText, /Answer all questions\./);
    assert.ok(pdf.numPages < 30, `${kind} has an unreasonable page count`);
  }
});

test("nested school question choice survives generation, marking, persistence, editor load, and both PDFs", async () => {
  const config = cases[0];
  const input = wizardBlueprintInput(config);
  const itemParts = Array.from({ length: 3 }, (_, index) => [
    { id: `q${index+1}-a`, label: "a", order: 1, marks: 4 },
    { id: `q${index+1}-b`, label: "b", order: 2, marks: 6, selectionRule: { kind: "ANSWER_ANY_N" as const, answerCount: 1 }, children: [
      { id: `q${index+1}-b-i`, label: "i", order: 1, marks: 6 },
      { id: `q${index+1}-b-ii`, label: "ii", order: 2, marks: 6 },
    ] },
  ]);
  input.assessmentProfile = { ...input.assessmentProfile, sections: [{ id: "structured", title: "Measured lengths", marks: 30, questionCount: { exact: 3 }, allowedQuestionFamilies: ["structured_response"], compulsory: true, instructions: ["Answer each question. Within part (b), answer one option."], order: 1, itemParts }] };
  const blueprint = buildExamBlueprint(input);
  assert.deepEqual([blueprint.totalMarks, blueprint.printedMarks], [30, 48]);
  const projected = projectBlueprint(blueprint);
  const readings = [[12,15,18],[20,24,28],[5,9,13]];
  const units = ["cm","cm","mm"];
  const stems = [
    "A learner records three rope lengths before cutting pieces for a craft display.",
    "Three seedling heights are measured during successive growth checks in the school garden.",
    "A rain gauge shows three rainfall readings on separate mornings after storms.",
  ];
  const sections = await generateQuestionContentWithCompletion({ blueprint, topics: [], subjectName: config.subject, gradeName: config.grade, examType: config.mode, visualEvidenceIntent: "none" }, async messages => {
    const prompt = messages[1]?.content;
    const match = typeof prompt === "string" ? prompt.match(/Fixed slots=(\[.*?\]) CURRICULUM=/s) : null;
    assert.ok(match);
    const batch = JSON.parse(match[1]) as Array<{slotId:string}>;
    return JSON.stringify({ questions: batch.map(({slotId}) => {
      const index = projected.slots.findIndex(slot => slot.slotId === slotId);
      const [first,second,third] = readings[index];
      const unit=units[index];
      return { slotId, text: `${stems[index]} The readings are ${first} ${unit}, ${second} ${unit} and ${third} ${unit}.`, topic: projected.slots[index].curriculumTargets[0].displayName, options: [], visual: null, selectedVisualId: null, parts: [
        { id: `q${index+1}-a`, text: `Find the difference between ${second} ${unit} and ${first} ${unit}, showing the subtraction and unit.` },
        { id: `q${index+1}-b`, text: "Choose one comparison and explain the result using the recorded measurements." },
        { id: `q${index+1}-b-i`, text: `Compare ${third} ${unit} with ${second} ${unit} and justify the difference.` },
        { id: `q${index+1}-b-ii`, text: `Compare ${third} ${unit} with ${first} ${unit} and justify the difference.` },
      ] };
    }) });
  });
  let markingIndex = 0;
  const marking_scheme = await generateMarkingContentWithCompletion({ blueprint, questions: sections }, async () => {
    const index = markingIndex++;
    const [first,second,third] = readings[index];
    const unit=units[index];
    return JSON.stringify({ parts: [
      { id: `q${index+1}-a`, answer: `${second-first} ${unit}`, guidance: `Subtract ${first} from ${second}; award correct setup, arithmetic and ${unit}.` },
      { id: `q${index+1}-b-i`, answer: `${third-second} ${unit} greater`, guidance: `Compare ${third} with ${second}; award the numerical difference, unit and supported statement.` },
      { id: `q${index+1}-b-ii`, answer: `${third-first} ${unit} greater`, guidance: `Compare ${third} with ${first}; award the numerical difference, unit and supported statement.` },
    ] });
  });
  const exam: GeneratedExam = { instructions: projected.instructions ?? "Answer every question.", sections, marking_scheme };
  assert.deepEqual(describeStructuralViolations(exam, blueprint), []);
  assert.deepEqual(exam.marking_scheme.map(entry => [entry.marks,entry.printedMarks,entry.partMarking?.length]), [[10,16,3],[10,16,3],[10,16,3]]);
  const content = { instructions: exam.instructions, sections: exam.sections, meta: { blueprint, subjectName: config.subject, gradeName: config.grade, level: config.level } };
  const markingContent = { entries: exam.marking_scheme };
  let saved: { content: typeof content; markingContent: typeof markingContent } | undefined;
  await persistGeneratedExamCore({ persistGeneratedExam: async record => {
    saved = JSON.parse(JSON.stringify({ content: record.examContent, markingContent: record.markingContent }));
    return "11111111-1111-4111-8111-111111111111";
  } }, { teacherId: "22222222-2222-4222-8222-222222222222", reservationId: "33333333-3333-4333-8333-333333333333", requestId: "44444444-4444-4444-8444-444444444444", exam: { subjectId: "55555555-5555-4555-8555-555555555555", gradeId: "66666666-6666-4666-8666-666666666666", examType: config.mode, marks: 30, duration: 45, difficulty: "medium", term: "Term 1", year: 2026, content }, markingContent });
  assert.ok(saved);
  const { exam: editable, marking } = editableExamOrThrow(saved.content, saved.markingContent);
  validateCanonicalStructure(editable, marking, blueprint);
  const editorInputs = editable.sections.flatMap(section => section.questions.map(question => {
    const entry = marking.entries.find(item => item.slotId === question.slotId)!;
    const flatten = (parts: typeof question.parts): Array<{id:string;text:string}> => (parts ?? []).flatMap(part => [{id:part.id,text:part.text},...flatten(part.children)]);
    return { slotId: question.slotId, questionText: question.text, answer: "", markingNotes: entry.marking_notes, allocationLabels: [], partTextEdits: flatten(question.parts), partMarkingEdits: (entry.partMarking ?? []).map(part => ({id:part.id,answer:part.answer,guidance:part.guidance})), stimulusTextEdits: [], rubricDescriptors: [] };
  }));
  editorInputs[0].partTextEdits[0].text += " Show the subtraction clearly.";
  editorInputs[0].partMarkingEdits[0].guidance += " Credit a correct subtraction method.";
  const edited = applyEditableChanges(saved.content, saved.markingContent, editorInputs);
  assert.deepEqual(edited.changedSlotIds, [projected.slots[0].slotId]);
  assert.deepEqual(edited.exam.sections[0].questions.slice(1), saved.content.sections[0].questions.slice(1));
  assert.deepEqual(edited.marking.entries.slice(1), saved.markingContent.entries.slice(1));
  const missingPartMarking = structuredClone(editorInputs);
  missingPartMarking[0].partMarkingEdits.pop();
  assert.throws(() => applyEditableChanges(saved.content, saved.markingContent, missingPartMarking), /part marking structure cannot be changed/);
  const changedPartMarks = structuredClone(saved.markingContent);
  changedPartMarks.entries[0].partMarking![0].marks = 999;
  assert.throws(() => editableExamOrThrow(saved.content, changedPartMarks), /cannot be edited safely/);
  saved = { content: edited.exam as typeof content, markingContent: edited.marking as typeof markingContent };
  const firstQuestion = saved.content.sections[0].questions[0];
  const table = (id:string, label:string, order:number, placement:{kind:"after_stem"}|{kind:"before_subpart"|"after_subpart";subpartId:string}, visibility?:"teacher") => ({ id, kind:"table", role:"stimulus" as const, order, scope:order===0?"question_group" as const:"question" as const, ...(visibility?{visibility}:{}), payload:{kind:"rich_stimulus" as const,stimulus:{id:`table-${id}`,type:"table" as const,columns:[label],rows:[["12 cm"]]}},placement });
  firstQuestion.resources = [
    table("shared-lengths","SHARED_LENGTHS_TABLE",0,{kind:"after_stem"}),
    table("part-comparison","BEFORE_PART_TABLE",1,{kind:"before_subpart",subpartId:"q1-b-i"}),
    table("teacher-only","TEACHER_ONLY_TABLE",2,{kind:"after_subpart",subpartId:"q1-b-i"},"teacher"),
  ];
  firstQuestion.resourceReferences = [{resourceId:"shared-lengths"},{resourceId:"part-comparison"}];
  firstQuestion.markingResourceReferences = [{resourceId:"teacher-only"}];
  validateCanonicalStructure(saved.content, saved.markingContent, blueprint);
  const documentInput = { id: "11111111-1111-4111-8111-111111111111", examType: config.mode, marks: 30, duration: 45, term: "Term 1", year: 2026, school: "Offline Test School", content: saved.content, markingContent: saved.markingContent };
  for (const kind of ["student","marking"] as const) {
    const document = buildExamDocument(documentInput, kind);
    assert.deepEqual([document.totalMarks,document.printedMarks], [30,48]);
    const pdf = await renderExamPdf(document);
    assert.equal(pdf.subarray(0,4).toString(), "%PDF");
    const parsed = await getDocument({ data: new Uint8Array(pdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
    const pages = await Promise.all(Array.from({length:parsed.numPages},async(_,index)=>{const page=await parsed.getPage(index+1);const content=await page.getTextContent();return content.items.map(item=>"str" in item?item.str:"").join(" ")}));
    const text = pages.join(" ");
    assert.match(text, /Answer any 1 of parts \(i\), \(ii\)/);
    assert.match(text, /48/);
    assert.equal((text.match(/SHARED_LENGTHS_TABLE/g)??[]).length,1);
    assert.equal((text.match(/BEFORE_PART_TABLE/g)??[]).length,1);
    assert.ok(text.indexOf("BEFORE_PART_TABLE") < text.indexOf("Compare 18 cm with 15 cm"));
    if (kind === "marking") assert.match(text, /Award:/);
    else {
      assert.doesNotMatch(text, /Award:/);
      assert.doesNotMatch(text,/TEACHER_ONLY_TABLE/);
      assert.ok(pages.some(page => page.includes("A rain gauge shows three rainfall readings") && page.includes("Find the difference between 9 mm and 5 mm")), "a nested question stem and first part share a page");
    }
    if (kind === "marking") assert.match(text,/TEACHER_ONLY_TABLE/);
    if (process.env.CLIENT1_CAPTURE_NESTED_PDF === "true") { mkdirSync("tmp/pdfs",{recursive:true});writeFileSync(`tmp/pdfs/synthetic-nested-${kind}.pdf`,pdf); }
  }
});

async function verifyFullPipeline(config: Case) {
    const { exam, blueprint } = await mockGeneratedExam(config);
    const content = { instructions: exam.instructions, sections: exam.sections, meta: { blueprint, subjectName: config.subject, gradeName: config.grade, level: config.level, assessmentGenerationMode: config.teacherWritten ? "teacher_customized" : undefined } };
    const markingContent = { entries: exam.marking_scheme };
    const rows = new Map<string, { content: typeof content; markingContent: typeof markingContent }>();
    const persistedId = await persistGeneratedExamCore({ persistGeneratedExam: async input => {
      assert.equal(input.marks, config.marks);
      assert.equal(input.duration, config.minutes);
      assert.equal(input.examType, config.mode);
      const id = "11111111-1111-4111-8111-111111111111";
      rows.set(id, JSON.parse(JSON.stringify({ content: input.examContent, markingContent: input.markingContent })));
      return id;
    } }, { teacherId: "22222222-2222-4222-8222-222222222222", reservationId: "33333333-3333-4333-8333-333333333333", requestId: "44444444-4444-4444-8444-444444444444", exam: { subjectId: "55555555-5555-4555-8555-555555555555", gradeId: "66666666-6666-4666-8666-666666666666", examType: config.mode, marks: config.marks, duration: config.minutes, difficulty: "medium", term: "Term 1", year: 2026, content }, markingContent });
    const saved = rows.get(persistedId);
    assert.ok(saved, "the production persistence mapping saved the exam and scheme together");
    const { exam: editable, marking } = editableExamOrThrow(saved.content, saved.markingContent);
    validateCanonicalStructure(editable, marking, blueprint);
    const input = { id: persistedId, examType: config.mode, marks: config.marks, duration: config.minutes, term: "Term 1", year: 2026, school: "Offline Test School", content: saved.content, markingContent: saved.markingContent };
    const studentDocument = buildExamDocument(input, "student");
    const markingDocument = buildExamDocument(input, "marking");
    if (config.mode === "kjsea_practice" || config.mode === "kpsea_practice") {
      assert.ok(Object.values(studentDocument.answerSpacePlans ?? {}).every(plan => plan.kind === "none"), "KJSEA practice uses separate response media recorded by KNEC");
    }
    assert.deepEqual(studentDocument.sections.flatMap(section => section.questions).map(question => question.slotId), markingDocument.markingEntries.map(entry => entry.slotId));
    const studentPdf = await renderExamPdf(studentDocument);
    const markingPdf = await renderExamPdf(markingDocument);
    if (process.env.CLIENT1_CAPTURE_4B_PDF === "true") {
      const sample = config.componentCode === "911/2" ? "kjsea-creative-arts-written"
        : config.componentCode === "905/2" ? "kjsea-science-written-practical"
        : config.schoolMcqMode === "mixed" ? "school-mixed-mcq-written"
        : config.schoolMcqMode === "mcq" && config.subject === "English" ? "school-english-mcq"
        : config.mode === "kpsea_practice" ? "kpsea-school-mcq"
        : null;
      if (sample) {
        mkdirSync("tmp/pdfs", { recursive: true });
        writeFileSync(`tmp/pdfs/4b-${sample}-candidate.pdf`, studentPdf);
        writeFileSync(`tmp/pdfs/4b-${sample}-marking.pdf`, markingPdf);
      }
    }
    if (config.mode === "kpsea_practice" && process.env.CLIENT1_CAPTURE_KPSEA_PDF === "true") {
      mkdirSync("tmp/pdfs", { recursive: true });
      writeFileSync("tmp/pdfs/kpsea-school-practice-candidate.pdf", studentPdf);
      writeFileSync("tmp/pdfs/kpsea-school-practice-scheme.pdf", markingPdf);
    }
    assert.equal(studentPdf.subarray(0, 4).toString(), "%PDF");
    assert.equal(markingPdf.subarray(0, 4).toString(), "%PDF");
    assert.notDeepEqual(studentPdf, markingPdf);
    if (config.schoolMcqMode === "mcq" || config.schoolMcqMode === "mixed") {
      const candidate = await getDocument({ data: new Uint8Array(studentPdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const scheme = await getDocument({ data: new Uint8Array(markingPdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const lastPage = await (await candidate.getPage(candidate.numPages)).getTextContent();
      const schemeFirst = await (await scheme.getPage(1)).getTextContent();
      assert.match(lastPage.items.map(item => "str" in item ? item.str : "").join(" "), /School practice answer sheet/i);
      assert.doesNotMatch(schemeFirst.items.map(item => "str" in item ? item.str : "").join(" "), /School practice answer sheet/i);
      assert.equal(blueprint.questionSlots.filter(slot => slot.questionFamily === "objective").length, config.schoolMcqMode === "mixed" ? config.schoolMcqCount : config.marks);
      if (config.schoolMcqMode === "mixed") assert.deepEqual(blueprint.sections.map(section => section.targetMarks), [config.schoolMcqCount, config.marks - config.schoolMcqCount!]);
    }
    if (config.componentCode === "905/2" || config.componentCode === "911/2") {
      const candidate = await getDocument({ data: new Uint8Array(studentPdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const scheme = await getDocument({ data: new Uint8Array(markingPdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const extract = async (pdf: typeof candidate) => {
        const pages = [];
        for (let number = 1; number <= pdf.numPages; number++) {
          const content = await (await pdf.getPage(number)).getTextContent();
          pages.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
        }
        return pages;
      };
      const candidatePages = await extract(candidate);
      const candidateText = candidatePages.join(" ");
      const markingText = (await extract(scheme)).join(" ");
      assert.match(candidateText, /School practice written answer sheets/i);
      if (config.componentCode === "905/2") assert.ok(candidatePages.some(page => page.includes("PHYSICS PRACTICAL SKILLS") && /3\.\s*\[10 marks\]/i.test(page)), "the third practical heading stays with its answer box label");
      if (config.componentCode === "911/2") assert.match(candidateText, /School practice answer sheet/i);
      assert.doesNotMatch(markingText, /School practice written answer sheets|School practice answer sheet/i);
      assert.ok(candidate.numPages > 1, "written response sheets follow the question paper");
    }
    if (config.mode === "kpsea_practice") {
      const pdf = await getDocument({ data: new Uint8Array(studentPdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const lastPage = await pdf.getPage(pdf.numPages);
      const text = await lastPage.getTextContent();
      assert.match(text.items.map(item => "str" in item ? item.str : "").join(" "), /School practice answer sheet/i);
    }
}

for (const config of [...cases, ...representativeSubjects]) {
  test(`${config.name}: mock provider to persisted pair, editor reload, marking and both PDFs`, () => verifyFullPipeline(config));
}

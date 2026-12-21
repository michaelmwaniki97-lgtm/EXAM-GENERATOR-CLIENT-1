import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  getSchoolAssessmentType,
  resolveAssessmentRules,
  type AssessmentContext,
  type ExamStructure,
  type SchoolAssessmentTypeId,
} from "./rules.ts";
import { resolveAssessmentProfile } from "./profiles.ts";
import { resolveMcqContracts } from "./mcq-contract.ts";

function resolve(options: {
  gradeName: string;
  level: string;
  subjectName: string;
  assessmentType: SchoolAssessmentTypeId;
  structure?: ExamStructure;
  componentCode?: string;
  marks?: number;
  duration?: number;
  schoolMcqMode?: "written" | "mcq" | "mixed";
  schoolMcqCount?: number;
}) {
  const educationSystem = options.gradeName.startsWith("Form") ? "8-4-4" : "CBC";
  const context: AssessmentContext = {
    educationSystem,
    level: options.level,
    gradeName: options.gradeName,
    subjectName: options.subjectName,
  };
  const structure = options.structure ?? "standard";
  const rules = resolveAssessmentRules(context, options.assessmentType, structure);
  const component = options.componentCode
    ? rules.officialComponentRule?.components.find((item) => item.paperCode === options.componentCode) ?? null
    : null;
  return resolveAssessmentProfile({
    educationSystem,
    level: options.level,
    gradeName: options.gradeName,
    subjectName: options.subjectName,
    assessmentType: getSchoolAssessmentType(options.assessmentType)!.id,
    examStructure: structure,
    component,
    requestedMarks: options.marks ?? 30,
    requestedDurationMinutes: options.duration ?? 45,
    schoolMcqMode: options.schoolMcqMode,
    schoolMcqCount: options.schoolMcqCount,
  });
}

test("ordinary Grade 9 Mathematics CAT stays a school heuristic", () => {
  const profile = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "cat" });
  assert.equal(profile.ruleStatus, "SCHOOL_HEURISTIC");
  assert.equal(profile.paper.paperCode, null);
});

test("KPSEA school practice uses only verified scope and duration with teacher-configured MCQ count", () => {
  for (const [subjectName, duration] of [["Mathematics", 80], ["English", 60], ["Kiswahili", 60]] as const) {
    const context: AssessmentContext = { educationSystem: "CBC", level: "Upper Primary", gradeName: "Grade 6", subjectName };
    assert.ok(resolveAssessmentRules(context, "kpsea_practice", "standard").allowedAssessmentTypes.some(type => type.id === "kpsea_practice"));
    const profile = resolve({ gradeName: "Grade 6", level: "Upper Primary", subjectName, assessmentType: "kpsea_practice", marks: 30, duration });
    assert.equal(profile.ruleStatus, "SCHOOL_HEURISTIC");
    assert.equal(profile.paper.paperCode, null);
    assert.equal(profile.paper.durationMinutes, duration);
    assert.equal(profile.sections[0].questionCount?.exact, 30);
    assert.deepEqual(profile.sections[0].allowedQuestionFamilies, ["objective"]);
    assert.equal(profile.sections[0].response?.media, "omr");
    assert.throws(() => resolve({ gradeName: "Grade 6", level: "Upper Primary", subjectName, assessmentType: "kpsea_practice", marks: 30, duration: duration + 1 }), /verified duration/);
  }
  const unmatched: AssessmentContext = { educationSystem: "CBC", level: "Upper Primary", gradeName: "Grade 6", subjectName: "Science and Technology" };
  assert.ok(!resolveAssessmentRules(unmatched, "kpsea_practice", "standard").allowedAssessmentTypes.some(type => type.id === "kpsea_practice"));
});

test("KJSEA Mathematics 903 has exact verified allocation", () => {
  const profile = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "903", marks: 12, duration: 20 });
  assert.equal(profile.ruleStatus, "OFFICIAL_VERIFIED");
  assert.deepEqual([profile.paper.paperCode, profile.paper.totalMarks, profile.paper.durationMinutes], ["903", 100, 120]);
  assert.deepEqual(profile.sections.map((section) => [section.id, section.marks, section.questionCount?.exact ?? null]), [["section-a", 20, 20], ["section-b", 80, null]]);
  assert.equal(profile.sections[0].fixedFamilyCounts?.objective, 20);
  assert.equal(profile.sections[0].response?.media, "omr");
  assert.equal(profile.sections[1].response?.media, "answer_sheet");
});

test("MCQ applicability follows the selected component and preserves evidence limits", () => {
  const kjseaMath = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "903" });
  const required = resolveMcqContracts(kjseaMath);
  assert.deepEqual([required[0].applicability, required[0].evidence, required[0].sectionId, required[0].itemCount, required[0].sectionMarks, required[0].itemMarks, required[0].responseMedia], ["REQUIRED", "VERIFIED_OFFICIAL", "section-a", 20, 20, 1, "omr"]);
  assert.equal(required[0].officialOptionCount, null);
  assert.equal(required[0].generationOptionCount, 4);

  const writtenLanguage = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "English", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "901/2" });
  assert.equal(resolveMcqContracts(writtenLanguage)[0].applicability, "PROHIBITED");
  const blockedLanguage = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "English", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "901/1" });
  assert.equal(resolveMcqContracts(blockedLanguage)[0].itemCount, null);

  const kpsea = resolve({ gradeName: "Grade 6", level: "Upper Primary", subjectName: "Mathematics", assessmentType: "kpsea_practice", marks: 30, duration: 80 });
  assert.deepEqual([resolveMcqContracts(kpsea)[0].applicability, resolveMcqContracts(kpsea)[0].evidence, resolveMcqContracts(kpsea)[0].itemCount], ["REQUIRED", "SCHOOL_DEFINED", 30]);
  const kcse = resolve({ gradeName: "Form 4", level: "Secondary", subjectName: "Mathematics", assessmentType: "mock", structure: "kcse_style", componentCode: "121/1" });
  assert.equal(resolveMcqContracts(kcse)[0].applicability, "UNVERIFIED");
  const school = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "cat" });
  assert.equal(resolveMcqContracts(school)[0].applicability, "PROHIBITED");
  assert.equal(resolveMcqContracts(school)[0].generationOptionCount, null);
  const configuredSchool = { ...school, sections: [{ ...kjseaMath.sections[0], id: "school-mcq" }] };
  assert.deepEqual([resolveMcqContracts(configuredSchool)[0].applicability, resolveMcqContracts(configuredSchool)[0].evidence], ["ALLOWED", "SCHOOL_DEFINED"]);
});

test("explicit school MCQ choice is allowed without acquiring a national paper identity", () => {
  for (const [gradeName, level, subjectName] of [["Grade 6", "Upper Primary", "English"], ["Grade 8", "Junior School", "Integrated Science"]] as const) {
    const profile = resolve({ gradeName, level, subjectName, assessmentType: "cat", marks: 20, schoolMcqMode: "mcq" });
    assert.equal(profile.assessmentSystem, "SCHOOL_CUSTOM");
    assert.equal(profile.paper.paperCode, null);
    assert.deepEqual([resolveMcqContracts(profile)[0].applicability, resolveMcqContracts(profile)[0].evidence, resolveMcqContracts(profile)[0].itemCount, resolveMcqContracts(profile)[0].responseMedia], ["ALLOWED", "SCHOOL_DEFINED", 20, "answer_sheet"]);
  }
  assert.throws(() => resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "903", schoolMcqMode: "mcq" }), /cannot override a national component/);
  assert.throws(() => resolve({ gradeName: "Grade 6", level: "Upper Primary", subjectName: "English", assessmentType: "cat", marks: 101, schoolMcqMode: "mcq" }), /1–100 one-mark items/);
});

test("teacher mixed paper preserves exact MCQ and written sections without claiming official structure", () => {
  const profile = resolve({ gradeName: "Grade 8", level: "Junior School", subjectName: "Integrated Science", assessmentType: "cat", marks: 30, schoolMcqMode: "mixed", schoolMcqCount: 8 });
  assert.equal(profile.assessmentSystem, "SCHOOL_CUSTOM");
  assert.equal(profile.paper.paperCode, null);
  assert.deepEqual(profile.sections.map(section => section.marks), [8, 22]);
  assert.deepEqual(profile.sections.map(section => section.response?.media), ["answer_sheet", "question_paper"]);
  assert.deepEqual([resolveMcqContracts(profile)[0].applicability, resolveMcqContracts(profile)[0].itemCount], ["ALLOWED", 8]);
  assert.throws(() => resolve({ gradeName: "Grade 8", level: "Junior School", subjectName: "Integrated Science", assessmentType: "cat", marks: 30, schoolMcqMode: "mixed", schoolMcqCount: 30 }), /positive remaining written marks/);
  assert.throws(() => resolve({ gradeName: "Grade 9", level: "Junior School", subjectName: "Mathematics", assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: "903", marks: 100, schoolMcqMode: "mixed", schoolMcqCount: 20 }), /cannot override a national component/);
});

test("KJSEA language components resolve distinctly", () => {
  for (const [subjectName, codes] of [["English", ["901/1", "901/2"]], ["Kiswahili", ["902/1", "902/2"]]] as const) {
    const profiles = codes.map((componentCode) => resolve({ gradeName: "Grade 9", level: "Junior School", subjectName, assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode }));
    assert.notEqual(profiles[0].profileId, profiles[1].profileId);
    assert.deepEqual(profiles.map((profile) => profile.paper.paperCode), codes);
  }
});

test("KNEC language Paper 1 profiles require MCQ and remain blocked pending complete item evidence", () => {
  for (const [subjectName, code] of [["English", "901/1"], ["Kiswahili", "902/1"]] as const) {
    const profile = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName, assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: code });
    assert.equal(profile.productionStatus, "DRAFT_BLOCKED");
    assert.equal(profile.sections.reduce((total, section) => total + (section.marks ?? 0), 0), 50);
    assert.ok(profile.sections.every(section => section.allowedQuestionFamilies.length === 1 && section.allowedQuestionFamilies[0] === "objective"));
    assert.ok(profile.sections.every(section => section.response?.media === "omr" && section.markingRequirement?.model === "mcq_key"));
    assert.ok(profile.sections.every(section => section.questionCount === null), "four passages are not four questions");
  }
});

test("verified KJSEA science and humanities components retain exact known rules", () => {
  const cases = [
    ["Integrated Science", "905/1", 70, 100, 2],
    ["Integrated Science", "905/2", 30, 60, 3],
    ["Social Studies", "907", 100, 90, 2],
    ["Christian Religious Education", "908", 100, 90, 2],
    ["Agriculture", "906/1", 70, 100, 2],
    ["Islamic Religious Education", "909", 100, 90, 2],
    ["Hindu Religious Education", "910", 100, 90, 2],
    ["Creative Arts", "911/2", 100, 100, 2],
    ["Pre-Technical Studies", "912/1", 80, 100, 2],
  ] as const;
  for (const [subjectName, componentCode, marks, duration, sectionCount] of cases) {
    const profile = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName, assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode });
    assert.deepEqual([profile.paper.totalMarks, profile.paper.durationMinutes, profile.sections.length], [marks, duration, sectionCount]);
  }
});

test("new KJSEA written profiles pin MCQ count, section marks and separate response media", () => {
  for (const [subjectName, code, mcqMarks, writtenMarks] of [
    ["Agriculture", "906/1", 30, 40],
    ["Islamic Religious Education", "909", 20, 80],
    ["Hindu Religious Education", "910", 20, 80],
    ["Creative Arts", "911/2", 40, 60],
    ["Pre-Technical Studies", "912/1", 30, 50],
  ] as const) {
    const profile = resolve({ gradeName: "Grade 9", level: "Junior School", subjectName, assessmentType: "kjsea_practice", structure: "kjsea_style", componentCode: code });
    assert.equal(profile.productionStatus, "ACTIVE");
    assert.deepEqual(profile.sections.map(section => section.marks), [mcqMarks, writtenMarks]);
    assert.equal(profile.sections[0].questionCount?.exact, mcqMarks);
    assert.equal(profile.sections[0].fixedFamilyCounts?.objective, mcqMarks);
    assert.equal(profile.sections[0].response?.media, "omr");
    assert.equal(profile.sections[0].markingRequirement?.model, "mcq_key");
    assert.equal(profile.sections[1].response?.media, "answer_sheet");
    assert.ok(profile.evidence.some(item => item.status === "VERIFIED_OFFICIAL"));
  }
  const context: AssessmentContext = { educationSystem: "CBC", level: "Junior School", gradeName: "Grade 9", subjectName: "Agriculture" };
  const codes = resolveAssessmentRules(context, "kjsea_practice", "kjsea_style").officialComponentRule?.components.map(component => component.paperCode);
  assert.deepEqual(codes, ["906/1"], "the practical 906/2 stays gated without a task contract");
  const artsRule = resolveAssessmentRules({ educationSystem: "CBC", level: "Junior School", gradeName: "Grade 9", subjectName: "Creative Arts" }, "kjsea_practice", "kjsea_style").officialComponentRule;
  assert.equal(artsRule?.officialSubjectName, "Creative Arts & Sports");
  assert.deepEqual(artsRule?.components.map(component => component.paperCode), ["911/2"], "the project 911/1 stays gated");
});

test("ordinary Form assessments never silently become KCSE", () => {
  const cat = resolve({ gradeName: "Form 3", level: "Secondary", subjectName: "Chemistry", assessmentType: "cat" });
  const endTerm = resolve({ gradeName: "Form 4", level: "Secondary", subjectName: "Chemistry", assessmentType: "end_term" });
  assert.equal(cat.ruleStatus, "SCHOOL_HEURISTIC");
  assert.equal(endTerm.ruleStatus, "SCHOOL_HEURISTIC");
});

test("Form 4 Chemistry Mock component preserves verified identity but unknown exact rules", () => {
  const profile = resolve({ gradeName: "Form 4", level: "Secondary", subjectName: "Chemistry", assessmentType: "mock", structure: "kcse_style", componentCode: "233/2", marks: 80, duration: 120 });
  assert.equal(profile.ruleStatus, "UNKNOWN");
  assert.equal(profile.paper.paperCode, "233/2");
  assert.equal(profile.paper.totalMarks, null);
  assert.deepEqual(profile.sections, []);
});

test("server action reconstructs the profile and never reads client profile metadata", () => {
  const action = readFileSync(new URL("../../app/actions/exams.ts", import.meta.url), "utf8");
  assert.match(action, /resolveAssessmentProfile\(\{/);
  assert.match(action, /\["WRITTEN", "SBA_WRITTEN"\]\.includes\(component\.category\)/);
  assert.match(action, /schoolMcqMode: data\.schoolMcqMode/);
  assert.match(action, /school_mcq_mode_unavailable/);
  assert.doesNotMatch(action, /data\.(assessmentProfile|authority|profileId)/);
});

test("direct KJSEA resolution rejects a non-KJSEA assessment mode", () => {
  const context: AssessmentContext = {
    educationSystem: "CBC",
    level: "Junior School",
    gradeName: "Grade 9",
    subjectName: "Mathematics",
  };
  const kjseaRules = resolveAssessmentRules(
    context,
    "kjsea_practice",
    "kjsea_style"
  );
  const component = kjseaRules.officialComponentRule?.components[0];
  assert.ok(component);
  assert.equal(
    resolveAssessmentRules(context, "cat", "kjsea_style").officialComponentRule,
    null
  );
  assert.throws(
    () =>
      resolveAssessmentProfile({
        educationSystem: "CBC",
        level: "Junior School",
        gradeName: "Grade 9",
        subjectName: "Mathematics",
        assessmentType: "cat",
        examStructure: "kjsea_style",
        component,
        requestedMarks: 100,
        requestedDurationMinutes: 120,
      }),
    /canonical KJSEA Practice assessment mode/
  );
});

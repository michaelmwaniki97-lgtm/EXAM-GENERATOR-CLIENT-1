import assert from "node:assert/strict";
import test from "node:test";
import { resolveCurriculumCoveragePolicy, validateGroundingGradeCoverage, validateSourceTextbookSelections } from "./coverage-policy.ts";

test("KNEC KPSEA and KJSEA cumulative scope is versioned and stage bounded", () => {
  const kjsea = resolveCurriculumCoveragePolicy({ gradeName: "Grade 9", assessmentType: "kjsea_practice", componentCode: "903", year: 2026 });
  assert.deepEqual(kjsea.allowedSourceGradeNames, ["Grade 7", "Grade 8", "Grade 9"]);
  assert.equal(kjsea.status, "VERIFIED");
  assert.match(kjsea.sourceUrl ?? "", /knec\.ac\.ke/);
  const kpsea = resolveCurriculumCoveragePolicy({ gradeName: "Grade 6", assessmentType: "kpsea_practice", componentCode: null, year: 2026 });
  assert.deepEqual(kpsea.allowedSourceGradeNames, ["Grade 4", "Grade 5", "Grade 6"]);
  assert.equal(kpsea.status, "VERIFIED");
});

test("cumulative selection cannot enter generation with a single current-grade textbook", () => {
  assert.equal(validateGroundingGradeCoverage({ selectedSourceGradeIds: ["g9"], groundedSourceGradeIds: ["g9"] }), null);
  assert.match(validateGroundingGradeCoverage({ selectedSourceGradeIds: ["g7", "g9"], groundedSourceGradeIds: ["g9"] }) ?? "", /earlier Grades/);
  assert.equal(validateGroundingGradeCoverage({ selectedSourceGradeIds: ["g7", "g8", "g9"], groundedSourceGradeIds: ["g7", "g8", "g9"] }), null);
});

test("source textbook selections cover exactly selected policy grades", () => {
  const base = { targetGradeId: "g9", targetTextbookId: "book9", selectedSourceGradeIds: ["g7", "g9"], allowedSourceGradeIds: ["g7", "g8", "g9"] };
  assert.deepEqual(validateSourceTextbookSelections({ ...base, additionalTextbooks: [{ gradeId: "g7", textbookId: "book7" }] }), { sources: [{ gradeId: "g9", textbookId: "book9" }, { gradeId: "g7", textbookId: "book7" }], error: null });
  assert.match(validateSourceTextbookSelections({ ...base, additionalTextbooks: [] }).error ?? "", /earlier Grades/);
  assert.match(validateSourceTextbookSelections({ ...base, additionalTextbooks: [{ gradeId: "g8", textbookId: "book8" }] }).error ?? "", /do not match/);
  assert.match(validateSourceTextbookSelections({ ...base, additionalTextbooks: [{ gradeId: "g7", textbookId: "book7" }, { gradeId: "g7", textbookId: "book7b" }] }).error ?? "", /do not match/);
});

test("school assessments do not silently become cumulative and KCSE paper scope remains research-only", () => {
  const school = resolveCurriculumCoveragePolicy({ gradeName: "Grade 9", assessmentType: "end_term", componentCode: null, year: 2026 });
  assert.deepEqual(school.allowedSourceGradeNames, ["Grade 9"]);
  const first = resolveCurriculumCoveragePolicy({ gradeName: "Form 4", assessmentType: "mock", componentCode: "121/1", year: 2026 });
  const second = resolveCurriculumCoveragePolicy({ gradeName: "Form 4", assessmentType: "mock", componentCode: "121/2", year: 2026 });
  assert.equal(first.status, "RESEARCH");
  assert.deepEqual(first.emphasisGradeNames, ["Form 1", "Form 2"]);
  assert.deepEqual(second.emphasisGradeNames, ["Form 3", "Form 4"]);
});

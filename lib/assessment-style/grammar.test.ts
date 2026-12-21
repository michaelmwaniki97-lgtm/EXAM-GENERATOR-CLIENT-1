import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveAssessmentGrammar,
  resolveDevelopmentalBand,
} from "./grammar.ts";

test("Grade 1 resolves to early lower primary", () => {
  const grammar =
    resolveAssessmentGrammar({
      gradeName: "Grade 1",
      level: "Lower Primary",
    });

  assert.equal(
    grammar.band,
    "early_lower_primary"
  );

  assert.equal(
    grammar.maxActionsPerItem,
    1
  );

  assert.equal(
    grammar.ordinaryMarksPerItem.max,
    2
  );

  assert.equal(
    grammar.readingLoad,
    "very_low"
  );
});

test("Grade 3 resolves separately from Grade 1-2", () => {
  assert.equal(
    resolveDevelopmentalBand({
      gradeName: "Grade 3",
      level: "Lower Primary",
    }),
    "lower_primary"
  );
});

test("Grade 4-6 resolves to upper primary", () => {
  for (const grade of [
    "Grade 4",
    "Grade 5",
    "Grade 6",
  ]) {
    assert.equal(
      resolveDevelopmentalBand({
        gradeName: grade,
        level: "Upper Primary",
      }),
      "upper_primary"
    );
  }
});

test("Grade 7-9 resolves to junior school", () => {
  for (const grade of [
    "Grade 7",
    "Grade 8",
    "Grade 9",
  ]) {
    assert.equal(
      resolveDevelopmentalBand({
        gradeName: grade,
        level: "Junior School",
      }),
      "junior_school"
    );
  }
});

test("Grade 10-12 resolves to upper secondary", () => {
  for (const grade of [
    "Grade 10",
    "Grade 11",
    "Grade 12",
  ]) {
    assert.equal(
      resolveDevelopmentalBand({
        gradeName: grade,
        level: "Senior School",
      }),
      "upper_secondary"
    );
  }
});

test("Senior School fallback resolves to upper secondary", () => {
  assert.equal(
    resolveDevelopmentalBand({
      gradeName: "",
      level: "Senior School",
    }),
    "upper_secondary"
  );
});

test("Forms 1-2 and Forms 3-4 use different secondary bands", () => {
  assert.equal(
    resolveDevelopmentalBand({
      gradeName: "Form 2",
      level: "Secondary",
    }),
    "lower_secondary"
  );

  assert.equal(
    resolveDevelopmentalBand({
      gradeName: "Form 4",
      level: "Secondary",
    }),
    "upper_secondary"
  );
});

test("developmental grammar increases load progressively", () => {
  const early =
    resolveAssessmentGrammar({
      gradeName: "Grade 1",
      level: "Lower Primary",
    });

  const upper =
    resolveAssessmentGrammar({
      gradeName: "Grade 6",
      level: "Upper Primary",
    });

  const secondary =
    resolveAssessmentGrammar({
      gradeName: "Form 4",
      level: "Secondary",
    });

  assert.ok(
    early.maxStudentPromptWords <
      upper.maxStudentPromptWords
  );

  assert.ok(
    upper.maxStudentPromptWords <
      secondary.maxStudentPromptWords
  );

  assert.ok(
    early.maxPassageWords <
      upper.maxPassageWords
  );

  assert.ok(
    upper.maxPassageWords <
      secondary.maxPassageWords
  );
});

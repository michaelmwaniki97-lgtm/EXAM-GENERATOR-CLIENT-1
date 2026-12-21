import test from "node:test";
import assert from "node:assert/strict";

import {
  composeKenyanAssessmentStyle,
  stylePrompt,
} from "./profiles.ts";

const cases = [
  [
    "Grade 6",
    "Mathematics",
    "end_term",
    /accessible instructions/,
    /working/i,
  ],

  [
    "Grade 8",
    "Mathematics",
    "end_term",
    /competency-oriented/,
    /coordinate grids/,
  ],

  [
    "Grade 8",
    "Integrated Science",
    "cat",
    /investigation/,
    /apparatus/,
  ],

  [
    "Grade 9",
    "English",
    "kjsea_practice",
    /component structure/,
    /original passages/,
  ],

  [
    "Grade 9",
    "Mathematics",
    "kjsea_practice",
    /component structure/,
    /calculations/,
  ],

  [
    "Form 4",
    "Mathematics",
    "mock",
    /KCSE-style/,
    /geometry/,
  ],

  [
    "Form 4",
    "Biology",
    "mock",
    /KCSE-style/,
    /scientifically valid/,
  ],

  [
    "Form 4",
    "English",
    "mock",
    /KCSE-style/,
    /literature/,
  ],

  [
    "Form 4",
    "Kiswahili",
    "mock",
    /KCSE-style/,
    /Kiswahili/,
  ],

  [
    "Form 4",
    "Computer Studies",
    "mock",
    /KCSE-style/,
    /algorithms/,
  ],
] as const;

for (
  const [
    gradeName,
    subjectName,
    examType,
    levelRule,
    subjectRule,
  ] of cases
) {
  test(
    gradeName +
      " " +
      subjectName +
      " selects an appropriate style",
    () => {
      const profile =
        composeKenyanAssessmentStyle({
          gradeName,
          level:
            gradeName.startsWith("Form")
              ? "Secondary"
              : "Junior School",
          subjectName,
          examType,
        });

      const prompt =
        stylePrompt(profile);

      assert.match(
        prompt,
        levelRule
      );

      assert.match(
        prompt,
        subjectRule
      );

      assert.doesNotMatch(
        prompt,
        /Reference_Pack|teacher\.co|past-paper/i
      );
    }
  );
}

test("Grade 1 Kiswahili uses early-primary assessment grammar", () => {
  const profile =
    composeKenyanAssessmentStyle({
      gradeName: "Grade 1",
      level: "Lower Primary",
      subjectName: "Kiswahili",
      examType: "quiz",
    });

  const prompt =
    stylePrompt(profile);

  assert.equal(
    profile.grammar.band,
    "early_lower_primary"
  );

  assert.equal(
    profile.grammar.maxActionsPerItem,
    1
  );

  assert.match(
    prompt,
    /very short, concrete, single-step/i
  );

  assert.match(
    prompt,
    /selected textbook evidence controls WHAT content may be assessed/i
  );

  assert.match(
    prompt,
    /selected textbook evidence must support that exact skill/i
  );

  assert.match(
    prompt,
    /ASSESSMENT_GRAMMAR=/
  );
});

test("Grade 5 is upper primary, not junior school", () => {
  const profile =
    composeKenyanAssessmentStyle({
      gradeName: "Grade 5",
      level: "Upper Primary",
      subjectName: "Mathematics",
      examType: "cat",
    });

  assert.equal(
    profile.grammar.band,
    "upper_primary"
  );

  assert.doesNotMatch(
    stylePrompt(profile),
    /competency-oriented application, interpretation, investigation/i
  );
});

test("Grade 8 profile id remains compatible with existing prompt tests", () => {
  const profile =
    composeKenyanAssessmentStyle({
      gradeName: "Grade 8",
      level: "Junior School",
      subjectName: "Mathematics",
      examType: "end_term",
    });

  assert.equal(
    profile.id,
    "junior-mathematics-end-term"
  );
});

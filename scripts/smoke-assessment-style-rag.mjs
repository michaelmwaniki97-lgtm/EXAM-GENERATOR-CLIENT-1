import {
  retrieveAssessmentStyle,
} from "../lib/assessment-style/server.ts";

const cases = [
  {
    name: "Form 4 Mathematics KCSE",
    level: "Form 4",
    subject: "Mathematics",
    assessmentType: "kcse",
    kind: "question_paper",
  },
  {
    name: "Grade 8 Agriculture",
    level: "Grade 8",
    subject: "Agriculture",
    assessmentType: "end_term",
    kind: "question_paper",
  },
  {
    name: "Grade 1 Kiswahili",
    level: "Grade 1",
    subject: "Kiswahili",
    assessmentType: "end_term",
    kind: "question_paper",
  },
];

for (const testCase of cases) {
  const result =
    await retrieveAssessmentStyle(
      testCase,
    );

  console.log(
    `\n=== ${testCase.name} ===`,
  );

  console.log({
    tier: result.tier,
    evidenceIds:
      result.evidenceIds,
    embeddingIdentity:
      result.embeddingIdentity,
    scores:
      result.evidence.map(
        (row) =>
          Number(
            row.relevanceScore.toFixed(
              4,
            ),
          ),
      ),
  });
}

const grade1 =
  await retrieveAssessmentStyle({
    level: "Grade 1",
    subject: "Kiswahili",
    assessmentType: "end_term",
    kind: "question_paper",
  });

if (
  grade1.tier !== "none" ||
  grade1.evidenceIds.length !== 0
) {
  throw new Error(
    "Grade 1 improperly inherited higher-level style evidence.",
  );
}

console.log(
  "\nSTYLE RAG LIVE RETRIEVAL CLEAN ✅",
);

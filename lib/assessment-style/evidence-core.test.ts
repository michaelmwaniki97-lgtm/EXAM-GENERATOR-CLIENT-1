import assert from "node:assert/strict";
import test from "node:test";

import {
  developmentalBand,
  selectStyleEvidence,
  type AssessmentStyleEvidence,
} from "./evidence-core.ts";

const evidence: AssessmentStyleEvidence[] = [
  {
    id: "g8-agri-school",
    level: "Grade 8",
    subject: "Agriculture",
    assessmentType: "school_assessment",
    kind: "question_paper",
    evidenceText: "Grade 8 Agriculture style",
  },
  {
    id: "g8-science-school",
    level: "Grade 8",
    subject: "Integrated Science",
    assessmentType: "school_assessment",
    kind: "question_paper",
    evidenceText: "Grade 8 science style",
  },
  {
    id: "f4-math-kcse",
    level: "Form 4",
    subject: "Mathematics",
    assessmentType: "kcse",
    kind: "question_paper",
    evidenceText: "KCSE maths style",
  },
  {
    id: "f4-math-mock",
    level: "Form 4",
    subject: "Mathematics",
    assessmentType: "mock",
    kind: "question_paper",
    evidenceText: "Mock maths style",
  },
  {
    id: "f4-math-scheme",
    level: "Form 4",
    subject: "Mathematics",
    assessmentType: "kcse",
    kind: "marking_scheme",
    evidenceText: "KCSE maths marking",
  },
];

test(
  "developmental bands remain separated",
  () => {
    assert.equal(
      developmentalBand("Grade 1"),
      "early_lower_primary"
    );

    assert.equal(
      developmentalBand("Grade 5"),
      "upper_primary"
    );

    assert.equal(
      developmentalBand("Grade 8"),
      "junior_school"
    );

    assert.equal(
      developmentalBand("Form 4"),
      "upper_secondary"
    );
  }
);

test(
  "exact level subject and assessment type wins",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Form 4",
          subject: "Mathematics",
          assessmentType: "kcse",
          kind: "question_paper",
        },
        evidence
      );

    assert.equal(
      result.tier,
      "exact"
    );

    assert.deepEqual(
      result.evidence.map(
        (row) => row.id
      ),
      ["f4-math-kcse"]
    );
  }
);

test(
  "same level and subject can fall back across assessment type",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Grade 8",
          subject: "Agriculture",
          assessmentType: "end_term",
          kind: "question_paper",
        },
        evidence
      );

    assert.equal(
      result.tier,
      "same_level_subject"
    );

    assert.deepEqual(
      result.evidence.map(
        (row) => row.id
      ),
      ["g8-agri-school"]
    );
  }
);

test(
  "question generation never retrieves marking schemes",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Form 4",
          subject: "Mathematics",
          assessmentType: "kcse",
          kind: "question_paper",
        },
        evidence
      );

    assert.equal(
      result.evidence.some(
        (row) =>
          row.kind ===
          "marking_scheme"
      ),
      false
    );
  }
);

test(
  "marking retrieval stays separate",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Form 4",
          subject: "Mathematics",
          assessmentType: "kcse",
          kind: "marking_scheme",
        },
        evidence
      );

    assert.deepEqual(
      result.evidence.map(
        (row) => row.id
      ),
      ["f4-math-scheme"]
    );
  }
);

test(
  "Grade 1 cannot fall through to Grade 8",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Grade 1",
          subject: "Agriculture",
          assessmentType: "quiz",
          kind: "question_paper",
        },
        evidence
      );

    assert.equal(
      result.tier,
      "none"
    );

    assert.equal(
      result.evidence.length,
      0
    );
  }
);

test(
  "Grade contexts never fall through to Form contexts",
  () => {
    const result =
      selectStyleEvidence(
        {
          level: "Grade 8",
          subject: "Mathematics",
          assessmentType: "end_term",
          kind: "question_paper",
        },
        evidence
      );

    assert.equal(
      result.tier,
      "none"
    );
  }
);

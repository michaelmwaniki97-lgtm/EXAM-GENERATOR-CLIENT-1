export type DevelopmentalBand =
  | "early_lower_primary"
  | "lower_primary"
  | "upper_primary"
  | "junior_school"
  | "lower_secondary"
  | "upper_secondary"
  | "generic_school";

export type ReadingLoad =
  | "very_low"
  | "low"
  | "moderate"
  | "high";

export type VisualScaffolding =
  | "preferred"
  | "allowed"
  | "rare";

export type AssessmentGrammar = {
  band: DevelopmentalBand;
  readingLoad: ReadingLoad;

  /**
   * Student-facing question wording target.
   * Stimulus text is counted separately.
   */
  maxStudentPromptWords: number;

  /**
   * Maximum normal learner operations in one ordinary item.
   * A matching/list table can contain repeated responses while
   * still representing one simple operation.
   */
  maxActionsPerItem: number;

  ordinaryMarksPerItem: {
    min: number;
    max: number;
  };

  maxPassageWords: number;

  visualScaffolding: VisualScaffolding;

  preferredTaskForms: readonly string[];
  discouragedTaskForms: readonly string[];

  rules: readonly string[];
};

function namedNumber(
  label: "grade" | "form",
  value: string
): number | null {
  const match = new RegExp(
    "\\b" + label + "\\s*(\\d+)\\b",
    "i"
  ).exec(value);

  if (!match) {
    return null;
  }

  const number = Number(match[1]);

  return Number.isFinite(number)
    ? number
    : null;
}

export function resolveDevelopmentalBand(input: {
  gradeName: string;
  level: string;
}): DevelopmentalBand {
  const grade = namedNumber(
    "grade",
    input.gradeName
  );

  if (grade !== null) {
    if (grade <= 2) {
      return "early_lower_primary";
    }

    if (grade === 3) {
      return "lower_primary";
    }

    if (grade <= 6) {
      return "upper_primary";
    }

    if (grade <= 9) {
      return "junior_school";
    }

    if (grade <= 12) {
      return "upper_secondary";
    }
  }

  const form = namedNumber(
    "form",
    input.gradeName
  );

  if (form !== null) {
    return form <= 2
      ? "lower_secondary"
      : "upper_secondary";
  }

  const level =
    input.level.trim().toLowerCase();

  if (level.includes("lower primary")) {
    return "lower_primary";
  }

  if (level.includes("upper primary")) {
    return "upper_primary";
  }

  if (level.includes("junior")) {
    return "junior_school";
  }

  if (level.includes("senior school")) {
    return "upper_secondary";
  }

  if (level.includes("secondary")) {
    return "lower_secondary";
  }

  return "generic_school";
}

const GRAMMARS: Readonly<
  Record<
    DevelopmentalBand,
    AssessmentGrammar
  >
> = {
  early_lower_primary: {
    band: "early_lower_primary",
    readingLoad: "very_low",
    maxStudentPromptWords: 24,
    maxActionsPerItem: 1,
    ordinaryMarksPerItem: {
      min: 1,
      max: 2,
    },
    maxPassageWords: 45,
    visualScaffolding: "preferred",
    preferredTaskForms: [
      "naming",
      "choosing",
      "matching",
      "circling",
      "one_word_completion",
      "picture_supported_identification",
      "short_word_reading",
      "single_step_oral_response",
    ],
    discouragedTaskForms: [
      "long_passage",
      "multi_stage_instruction",
      "abstract_explanation",
      "extended_response",
      "dense_multi_part_question",
    ],
    rules: [
      "Use one simple learner action at a time.",
      "Use familiar concrete vocabulary and very short student-facing wording.",
      "Prefer many small response opportunities over a few linguistically heavy questions.",
      "Ordinary items should usually carry one or two marks.",
      "If a fixed slot carries more marks, realise the marks through several simple response opportunities rather than one cognitively or linguistically heavy task.",
      "Use a passage only when the selected content and assessment form genuinely require it; keep it short and ask direct questions.",
      "Prefer matching, naming, choosing, circling, completing one word, short reading, and supported visual tasks where the renderer can represent them.",
      "Difficulty is relative to this developmental band. Hard difficulty may increase reasoning within familiar content but must not turn the task into upper-primary reading or language load.",
    ],
  },

  lower_primary: {
    band: "lower_primary",
    readingLoad: "low",
    maxStudentPromptWords: 32,
    maxActionsPerItem: 2,
    ordinaryMarksPerItem: {
      min: 1,
      max: 3,
    },
    maxPassageWords: 80,
    visualScaffolding: "preferred",
    preferredTaskForms: [
      "naming",
      "matching",
      "short_completion",
      "short_response",
      "picture_supported_application",
      "simple_sequence",
    ],
    discouragedTaskForms: [
      "long_passage",
      "extended_response",
      "dense_multi_part_question",
      "abstract_explanation",
    ],
    rules: [
      "Keep tasks concrete, short and strongly scaffolded.",
      "Use no more than two ordinary learner actions in one item.",
      "Prefer short response, completion, matching and simple application.",
      "Difficulty must remain Grade 3 appropriate and must not be created merely by increasing reading load.",
    ],
  },

  upper_primary: {
    band: "upper_primary",
    readingLoad: "low",
    maxStudentPromptWords: 48,
    maxActionsPerItem: 2,
    ordinaryMarksPerItem: {
      min: 1,
      max: 4,
    },
    maxPassageWords: 160,
    visualScaffolding: "allowed",
    preferredTaskForms: [
      "short_response",
      "structured_response",
      "simple_application",
      "diagram_or_table_interpretation",
      "short_computation",
    ],
    discouragedTaskForms: [
      "unnecessary_extended_response",
      "dense_instruction_chain",
    ],
    rules: [
      "Use accessible instructions and familiar contexts.",
      "Keep ordinary items focused and avoid unnecessary language load.",
      "Increase challenge through curriculum reasoning and application rather than verbose wording.",
    ],
  },

  junior_school: {
    band: "junior_school",
    readingLoad: "moderate",
    maxStudentPromptWords: 70,
    maxActionsPerItem: 3,
    ordinaryMarksPerItem: {
      min: 1,
      max: 6,
    },
    maxPassageWords: 280,
    visualScaffolding: "allowed",
    preferredTaskForms: [
      "structured_response",
      "application",
      "interpretation",
      "investigation",
      "reasoning",
      "data_or_visual_interpretation",
    ],
    discouragedTaskForms: [
      "needlessly_verbose_instruction",
    ],
    rules: [
      "Use competency-oriented application, interpretation, investigation and explanation where the selected curriculum and evidence support them.",
      "Increase cognitive demand inside a clear structured task rather than through unnecessary wording.",
    ],
  },

  lower_secondary: {
    band: "lower_secondary",
    readingLoad: "moderate",
    maxStudentPromptWords: 85,
    maxActionsPerItem: 3,
    ordinaryMarksPerItem: {
      min: 1,
      max: 8,
    },
    maxPassageWords: 400,
    visualScaffolding: "allowed",
    preferredTaskForms: [
      "structured_response",
      "application",
      "analysis",
      "calculation",
      "interpretation",
      "extended_response_when_supported",
    ],
    discouragedTaskForms: [
      "needlessly_verbose_instruction",
    ],
    rules: [
      "Use clear secondary-school assessment language with increasing independence and subject-specific reasoning.",
      "Difficulty should come from subject demand, not from avoidable linguistic complexity.",
    ],
  },

  upper_secondary: {
    band: "upper_secondary",
    readingLoad: "high",
    maxStudentPromptWords: 110,
    maxActionsPerItem: 4,
    ordinaryMarksPerItem: {
      min: 1,
      max: 12,
    },
    maxPassageWords: 650,
    visualScaffolding: "allowed",
    preferredTaskForms: [
      "structured_response",
      "analysis",
      "multi_step_application",
      "calculation",
      "interpretation",
      "extended_response",
    ],
    discouragedTaskForms: [
      "unnecessary_instructional_clutter",
    ],
    rules: [
      "Use mature secondary-school assessment language and subject conventions.",
      "When the selected mode is KCSE-style, follow only verified application-defined component conventions.",
      "Do not imitate official branding or copy source-paper wording.",
    ],
  },

  generic_school: {
    band: "generic_school",
    readingLoad: "moderate",
    maxStudentPromptWords: 80,
    maxActionsPerItem: 3,
    ordinaryMarksPerItem: {
      min: 1,
      max: 8,
    },
    maxPassageWords: 350,
    visualScaffolding: "allowed",
    preferredTaskForms: [
      "short_response",
      "structured_response",
      "application",
    ],
    discouragedTaskForms: [
      "needlessly_verbose_instruction",
    ],
    rules: [
      "Keep language, task density and cognitive load appropriate to the named learner level.",
    ],
  },
};

export function resolveAssessmentGrammar(
  input: {
    gradeName: string;
    level: string;
  }
): AssessmentGrammar {
  return GRAMMARS[
    resolveDevelopmentalBand(input)
  ];
}

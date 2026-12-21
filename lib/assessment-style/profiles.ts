/**
 * Compact generalized Kenyan assessment conventions.
 *
 * Runtime generation does not retrieve or expose raw
 * reference-paper text, files or paths from this module.
 */
import {
  resolveAssessmentGrammar,
  type AssessmentGrammar,
  type DevelopmentalBand,
} from "./grammar.ts";

export type KenyanAssessmentStyle = {
  id: string;
  shared: readonly string[];
  level: readonly string[];
  subject: readonly string[];
  examType: readonly string[];
  marking: readonly string[];
  visual: readonly string[];
  progression: readonly string[];
  grammar: AssessmentGrammar;
};

const shared = [
  "Write an original teacher-generated Kenyan assessment; never present it as official KNEC material.",
  "Use direct command verbs and British English where English is used. Show marks at the end of each question or subpart.",
  "Use consistent hierarchical numbering only when a question genuinely needs parts: 1., (a), (i). Do not create artificial subparts.",
  "Keep questions answerable from selected curriculum and supplied context. Use Kenyan settings, KSh and metric units only where relevant.",
  "When authorized textbook grounding is supplied, the selected textbook evidence controls WHAT content may be assessed. Curriculum labels and outcomes are compatibility and validation constraints; do not manufacture a separate skill, fact, sound, grammar point, passage or activity that is absent from the selected textbook evidence.",
  "Interpret easy, medium and hard relative to the learner's developmental band. Difficulty may increase reasoning within appropriate content but must not increase reading load or linguistic complexity beyond the learner level.",
] as const;

const levels: Readonly<
  Record<
    DevelopmentalBand,
    readonly string[]
  >
> = {
  early_lower_primary: [
    "Use very short, concrete, single-step tasks for Grade 1-2 learners. Prefer naming, choosing, matching, circling, one-word completion, short reading and supported visual tasks.",
  ],

  lower_primary: [
    "Use short, concrete and strongly scaffolded Lower Primary tasks. Keep reading and writing load low.",
  ],

  upper_primary: [
    "Use short, accessible instructions and familiar contexts. Prioritize one clear task at a time and age-appropriate reading load.",
  ],

  junior_school: [
    "Use competency-oriented application, interpretation, investigation and explanation where curriculum and selected evidence support it. Increase demand within a structured question.",
  ],

  lower_secondary: [
    "Use clear secondary-school structure with increasing subject-specific application and independent response.",
  ],

  upper_secondary: [
    "Use clear KCSE-style school-paper structure appropriate to the selected component. Separate theory, practical and alternative-to-practical tasks when the blueprint does.",
  ],

  generic_school: [
    "Use wording, task density and response demand appropriate to the named learner level.",
  ],
};

const subjects: Record<
  string,
  readonly string[]
> = {
  mathematics: [
    "Require necessary working for calculations. Use exact, realistic numbers and units. Prefer calculations, geometry, coordinate grids, tables and graphs only where they assess the selected skill.",
  ],

  "integrated science": [
    "Use observation, variables, data, graphs, inference, calculation and safety where relevant. State all apparatus, results and units needed to answer.",
  ],

  biology: [
    "Progress from knowledge and observation to interpretation, diagrams, data and explanation. Use scientifically valid results and only supplied apparatus.",
  ],

  chemistry: [
    "State conditions, quantities, formulae and units needed for calculations. Use valid laboratory contexts and safety-aware questions.",
  ],

  physics: [
    "Use measurements, diagrams, data, calculations and explanation with coherent SI units and supplied information.",
  ],

  english: [
    "Match the selected paper with reading, grammar/language, functional writing, composition or literature only when supported by the selected scope. Supply original passages and use a rubric for extended writing.",
  ],

  kiswahili: [
    "Use idiomatic standard Kiswahili. Match lugha, ufahamu, fasihi and insha tasks to the selected scope; do not translate English phrasing literally.",
  ],

  geography: [
    "Use structured explanations, data, maps or diagrams only when complete scale, key, north direction or data is supplied as needed.",
  ],

  agriculture: [
    "Use practical farm contexts, production, husbandry, soils, crops, economics and safety. Make seasonal or farm assumptions explicit.",
  ],

  "business studies": [
    "Use concise, realistic Kenyan enterprise, records, transaction and calculation contexts with dates and KSh amounts when relevant.",
  ],

  "computer studies": [
    "Use concepts, scenarios, algorithms, systems and data tasks. Practical work may only name files or resources actually supplied in the question.",
  ],

  "pre-technical studies": [
    "Use safe, practical contexts, labelled system representations and stepwise application questions only where resources are fully described.",
  ],
};

const examTypes: Record<
  string,
  readonly string[]
> = {
  quiz: [
    "Keep scope very narrow. Prefer several small focused items over long sections or extended writing unless the selected content genuinely requires otherwise.",
  ],

  cat: [
    "Use a compact, focused paper with proportional marks and a balanced but limited range of item types.",
  ],

  midterm: [
    "Cover taught selected content with a clear progression from routine to application.",
  ],

  end_term: [
    "Sample selected strands broadly and progress from routine recall toward application and reasoning.",
  ],

  revision_test: [
    "Use varied selected content without reproducing or paraphrasing source-paper questions.",
  ],

  mock: [
    "Use a coherent full-paper practice structure while retaining teacher-generated identity and selected-topic scope.",
  ],

  kjsea_practice: [
    "Follow the application-defined verified component structure exactly; do not add unofficial KNEC claims or branding.",
  ],
};

export function normalizeStyleSubject(
  subjectName: string
): string {
  return subjectName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function profilePrefix(
  gradeName: string,
  band: DevelopmentalBand
): string {
  const grade =
    gradeName.trim().toLowerCase();

  if (grade.includes("grade 6")) {
    return "grade6";
  }

  if (band === "junior_school") {
    return "junior";
  }

  if (band === "upper_secondary") {
    return "secondary";
  }

  if (band === "lower_secondary") {
    return "secondary-lower";
  }

  if (band === "early_lower_primary") {
    return "lower-primary-early";
  }

  if (band === "lower_primary") {
    return "lower-primary";
  }

  if (band === "upper_primary") {
    return "upper-primary";
  }

  return "school";
}

function earlyLanguageRules(
  subjectKey: string,
  grammar: AssessmentGrammar
): readonly string[] {
  const early =
    grammar.band ===
      "early_lower_primary" ||
    grammar.band ===
      "lower_primary";

  if (!early) {
    return [];
  }

  if (subjectKey === "kiswahili") {
    return [
      "For early-grade Kiswahili, use familiar concrete vocabulary and short single-step literacy tasks. Do not introduce phonics, sound work, grammar, listening-comprehension or oral-performance skills merely because a curriculum label mentions them; the selected textbook evidence must support that exact skill.",
    ];
  }

  if (subjectKey === "english") {
    return [
      "For early-grade English, use familiar concrete vocabulary and short single-step literacy tasks. Do not introduce phonics, grammar, listening-comprehension or extended writing merely because a curriculum label mentions them; the selected textbook evidence must support that exact skill.",
    ];
  }

  return [];
}

export function composeKenyanAssessmentStyle(
  input: {
    gradeName: string;
    level: string;
    subjectName: string;
    examType: string;
  }
): KenyanAssessmentStyle {
  const grammar =
    resolveAssessmentGrammar(input);

  const subjectKey =
    normalizeStyleSubject(
      input.subjectName
    );

  const baseSubject =
    subjects[subjectKey] ?? [
      "Use the question families and command verbs appropriate to the selected subject and curriculum.",
    ];

  const subject = [
    ...baseSubject,
    ...earlyLanguageRules(
      subjectKey,
      grammar
    ),
  ];

  const examTypeKey =
    input.examType
      .toLowerCase()
      .replace(/\s+/g, "_");

  const type =
    examTypes[examTypeKey] ?? [
      "Use the teacher-selected scope, marks and duration; do not imply an official examination format.",
    ];

  return {
    id:
      profilePrefix(
        input.gradeName,
        grammar.band
      ) +
      "-" +
      subjectKey.replace(
        /[^a-z0-9]+/g,
        "-"
      ) +
      "-" +
      input.examType
        .toLowerCase()
        .replace(
          /[^a-z0-9]+/g,
          "-"
        ),

    shared,

    level:
      levels[grammar.band],

    subject,

    examType: type,

    marking: [
      "Mirror question and subpart numbering. Allocate every mark to a concrete answer point; accept valid alternatives. Give method and accuracy marks for calculations, units where relevant, and analytic rubrics for extended writing.",
    ],

    visual: [
      "Add a visual only when it is required or materially helps the task and the validated renderer can represent it. For younger learners, prefer simple visual or layout scaffolding where supported. Labels must not reveal the answer.",
    ],

    progression: [
      "Across a section, use the blueprint cognitive demand to move from routine recall toward application and reasoning without making early questions depend on later questions.",
    ],

    grammar,
  };
}

export function stylePrompt(
  style: KenyanAssessmentStyle
): string {
  const rules = [
    ...style.shared,
    ...style.level,
    ...style.subject,
    ...style.examType,
    ...style.marking,
    ...style.visual,
    ...style.progression,
    ...style.grammar.rules,
  ];

  return (
    "KENYAN_ASSESSMENT_STYLE_PROFILE=" +
    style.id +
    "\nASSESSMENT_GRAMMAR=" +
    JSON.stringify(style.grammar) +
    "\nSTYLE_RULES=" +
    JSON.stringify(rules)
  );
}

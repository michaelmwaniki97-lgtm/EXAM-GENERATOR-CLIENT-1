import { incorrectIntegerEqualities, repeatedArithmeticScenario } from "./deterministic-quality.ts";

type SemanticQuestion = {
  slotId: string;
  text: string;
  marks: number;
  type: string;
  questionFamily: string;
  stimuli?: { type: string }[];
  visual?: { type: string } | null;
  resources?: { kind: string; payload: { kind: string } }[];
};

type SemanticMarkingEntry = {
  slotId?: string;
  answer?: string;
  marking_notes: string;
  allocations?: { label: string; marks: number }[];
  numericalMethod?: { finalAnswer?: string; methodSteps?: { step: string }[] };
  rubric?: { descriptor: string }[];
};

type SemanticExam = {
  sections: { questions: SemanticQuestion[] }[];
  marking_scheme: SemanticMarkingEntry[];
};

const RESOURCE_NOUN = "(?:coordinate grid|number line|graph|chart|diagram|image|picture|photo(?:graph)?|figure|illustration|table|map|passage|source extract|extract|case study|dataset|data|experiment(?:al)? setup)";
const DEPENDENT_RESOURCE_REFERENCE = new RegExp(
  `\\b(?:interpret|study|examine|refer to|use|using|look at|observe|according to|from)\\b[^.!?]{0,100}\\b${RESOURCE_NOUN}\\b|\\b${RESOURCE_NOUN}\\s+(?:below|above|shown|provided|given|illustrated|displayed|showing)\\b`,
  "i"
);
const MARKING_RESOURCE_REFERENCE = new RegExp(
  `\\b(?:from|according to|shown in|seen in|identif(?:y|ies|ying)|read(?:s|ing)? from|award[^.!?]{0,80}for)\\b[^.!?]{0,100}\\b${RESOURCE_NOUN}\\b|\\b${RESOURCE_NOUN}\\s+(?:shows|indicates|illustrates|demonstrates|shown|provided)\\b`,
  "i"
);
const MISSING_INFORMATION_REFERENCE = /\b(?:we|you|the (?:student|learner))\s+(?:need|must have)\s+to\s+know\b|\b(?:cannot|can't|unable to)\s+(?:calculate|determine|answer|solve)\b|\b(?:information|data|values?|details?)\s+(?:is|are)\s+(?:missing|not (?:given|provided|available))\b/i;
const EXPLICIT_GROUNDING_REJECTION = /\b(?:this (?:question|task|content) is (?:unsupported|unanswerable)|unsupported by (?:the )?(?:source|evidence|confirmed scope)|insufficient(?:ly)?\s+(?:grounded|grounding|evidence)|cannot generate(?=\s*:)|cannot be generated|cannot be answered|no supporting evidence|not enough (?:evidence|information)|unable to (?:answer|generate|determine|solve))\b/i;
const PLACEHOLDER_ANSWER = /\b(?:to (?:calculate|solve|determine|answer) (?:this|the (?:question|problem))|use the (?:formula|equation)|the (?:student|learner) should|award marks? for correct|answer should include|response should include)\b/i;
const PLACEHOLDER_CRITERION = /^(?:correct (?:answer|working|method|response)|show(?:s|ing)? working|use(?:s| of)? (?:the )?(?:correct )?(?:formula|method)|answer|method|working|explanation|calculation|response|any valid answer)$/i;
const PERCENTAGE_COMPOSITION_TEMPLATE = /\b(?:empirical|molecular) formula\b[^.!?]{0,100}\b(?:given|using|from) (?:its|the|a) percentage composition\b/i;
const VAGUE_PROBLEM_TEMPLATE = /\bsolve (?:a|the) problem involving\b/i;
const PERCENTAGE_NITROGEN_TEMPLATE = /\bcalculate (?:the )?percentage of nitrogen\b/i;
const NUMERIC_VALUE = /(?:^|[^A-Za-z])[-+]?\d+(?:\.\d+)?\s*(?:%|°?[CFK]|mol|g|kg|mg|cm3|cm³|dm3|dm³|m3|m³|cm|mm|km|m|L|ml|kPa|Pa|atm|s|min|h)?\b/i;
const CHEMICAL_FORMULA = /\b(?:[A-Z][a-z]?\d+|[A-Z][a-z]?[A-Z][A-Za-z]*(?:\d+|\([A-Z][A-Za-z0-9]*\d)[A-Za-z0-9()]*)\b/;

function hasConcreteGiven(text: string): boolean {
  return NUMERIC_VALUE.test(text) || CHEMICAL_FORMULA.test(text) || /\b(?:equation|formula)\s*[:=]\s*\S+/i.test(text);
}

function normalizedWords(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
}

function isCalculationLike(question: SemanticQuestion): boolean {
  return question.type === "calculation" ||
    question.questionFamily.includes("calculation") ||
    question.questionFamily.includes("computation") ||
    /\b(?:calculate|compute|work out|determine the (?:mass|volume|percentage|concentration|amount|number))\b/i.test(question.text);
}

function hasRequiredStimulus(question: SemanticQuestion, text = question.text): boolean {
  const types = new Set((question.stimuli ?? []).map((stimulus) => stimulus.type));
  if (question.visual) { types.add(question.visual.type); if (question.visual.type === "illustration") types.add("diagram"); }
  if (question.resources?.some(resource => resource.payload.kind === "teacher_scan_visual_evidence" || resource.payload.kind === "textbook_visual_evidence")) { types.add("diagram"); types.add("image"); types.add("photo"); types.add("map"); }
  for (const resource of question.resources ?? []) if (resource.kind === "graph" || resource.kind === "table") types.add(resource.kind);
  if (/\b(?:graph|chart)\b/i.test(text) && !types.has("graph")) return false;
  if (/\bnumber line\b/i.test(text) && !types.has("diagram")) return false;
  if (/\bcoordinate grid\b/i.test(text) && !types.has("graph")) return false;
  if (/\btable\b/i.test(text) && !types.has("table")) return false;
  if (/\bdataset\b/i.test(text) && !types.has("dataset")) return false;
  if (/\b(?:passage|source extract|extract)\b/i.test(text) && !types.has("passage") && !types.has("extract")) return false;
  if (/\b(?:diagram|experiment(?:al)? setup)\b/i.test(text) && !types.has("diagram")) return false;
  if (/\b(?:photo(?:graph)?|map)\b/i.test(text) && !types.has("photo") && !types.has("map")) return false;
  if (/\b(?:image|picture|figure|illustration)\b/i.test(text) && !question.visual && !types.has("image")) return false;
  // Data can be supplied directly in the question prose. Explicit attachment
  // references above still require their matching resource, even with numbers.
  const inlineData = /\bdata\b/i.test(text) && hasConcreteGiven(
    question.text.replace(/\(\s*\d+\s*marks?\s*\)/gi, "")
  );
  if (/\bdata\b/i.test(text) && !types.has("dataset") && !types.has("table") && !types.has("graph") && !inlineData) return false;
  return types.size > 0 || inlineData;
}

function disambiguateGeometricImage(question: SemanticQuestion, text: string): string {
  if (!/\b(?:reflect(?:ion|ed)?|rotat(?:ion|ed|e)?|translat(?:ion|ed|e)?|enlarg(?:ement|ed|e)?|transformation)\b/i.test(question.text) || !/\b(?:point|triangle|coordinate|vertex|vertices|axis|plane)\b/i.test(question.text)) return text;
  // In transformation geometry, "image of A" means the transformed point,
  // not a rendered picture. Explicit "image below/shown" remains a resource claim.
  return text.replace(/\bimage\s+of\s+([A-Z](?:['′])?)\b/gi, "transformed point $1").replace(/\bimage\s+([A-Z](?:['′])?)\b/gi, "transformed point $1");
}

export type SemanticValidationScope = {
  questionSlotIds: ReadonlySet<string>;
  answerSlotIds: ReadonlySet<string>;
  markingNotesSlotIds: ReadonlySet<string>;
  allocationSlotIds: ReadonlySet<string>;
  pairSlotIds: ReadonlySet<string>;
};

export function describeSemanticViolations(exam: SemanticExam, scope?: SemanticValidationScope): string[] {
  const violations: string[] = [];
  const questionBySlot = new Map<string, SemanticQuestion>();

  for (const question of exam.sections.flatMap((section) => section.questions)) {
    questionBySlot.set(question.slotId, question);
    if (scope && !scope.questionSlotIds.has(question.slotId)) continue;
    const text = question.text.trim();
    const resourceReference = DEPENDENT_RESOURCE_REFERENCE.test(text);
    const inlineNumericData = /\bdata\b/i.test(text) && !/\b(?:graph|chart|diagram|image|figure|table|map|passage|extract|case study|dataset|experiment(?:al)? setup)\b/i.test(text) && hasConcreteGiven(text);
    if (resourceReference && !inlineNumericData && !hasRequiredStimulus(question)) {
      violations.push(`${question.slotId} references a graph, table, passage, data, or other stimulus that the renderer cannot provide because no valid matching stimulus is attached to that question`);
    }
    if (PERCENTAGE_COMPOSITION_TEMPLATE.test(text) && !/%/.test(text)) {
      violations.push(`${question.slotId} asks for an empirical or molecular formula from percentage composition but supplies no percentage values`);
    }
    if (VAGUE_PROBLEM_TEMPLATE.test(text) && !hasConcreteGiven(text)) {
      violations.push(`${question.slotId} describes a problem to solve but contains no actual problem or usable givens`);
    }
    if (PERCENTAGE_NITROGEN_TEMPLATE.test(text) && !hasConcreteGiven(text)) {
      violations.push(`${question.slotId} asks for percentage nitrogen but supplies no usable composition, mass, or chemical formula`);
    }
    if (isCalculationLike(question) && /\b(?:given|using) (?:the )?(?:data|values?|information|percentage composition)\b/i.test(text) && !hasConcreteGiven(text) && !hasRequiredStimulus(question)) {
      violations.push(`${question.slotId} is a calculation question but contains no usable numerical, formula, or symbolic givens`);
    }
    if (question.marks <= 4 && /\ball (?:physical|chemical|possible|common) (?:properties|methods|uses|effects|examples)\b/i.test(text)) {
      violations.push(`${question.slotId} is too broad for its ${question.marks}-mark allocation`);
    }
  }

  for (const entry of exam.marking_scheme) {
    const slotId = entry.slotId ?? "unknown slot";
    const question = entry.slotId ? questionBySlot.get(entry.slotId) : undefined;
    const answer = entry.answer?.trim() ?? entry.numericalMethod?.finalAnswer?.trim() ?? "";
    const notes = entry.marking_notes.trim();
    if (answer && (!scope || scope.answerSlotIds.has(slotId)) && (MISSING_INFORMATION_REFERENCE.test(answer) || PLACEHOLDER_ANSWER.test(answer))) {
      violations.push(`marking entry ${slotId} contains placeholder or missing-information language instead of a substantive model answer`);
    }
    if ((!scope || scope.markingNotesSlotIds.has(slotId)) && (PLACEHOLDER_ANSWER.test(notes) || MISSING_INFORMATION_REFERENCE.test(notes))) {
      violations.push(`marking entry ${slotId} has generic marking notes instead of concrete awardable guidance`);
    }
    if ((!scope || scope.allocationSlotIds.has(slotId)) && entry.allocations?.some((allocation) => PLACEHOLDER_CRITERION.test(allocation.label.trim()))) {
      violations.push(`marking entry ${slotId} contains a generic allocation label instead of a specific awardable criterion`);
    }
    const markingResourceTexts = [
      entry.answer,
      entry.numericalMethod?.finalAnswer,
      entry.marking_notes,
      ...(entry.allocations ?? []).map((allocation) => allocation.label),
      ...(entry.numericalMethod?.methodSteps ?? []).map((step) => step.step),
      ...(entry.rubric ?? []).map((criterion) => criterion.descriptor),
    ].filter((value): value is string => typeof value === "string");
    if ((!scope || scope.pairSlotIds.has(slotId)) && question && markingResourceTexts.some((text) => { const interpreted = disambiguateGeometricImage(question, text); return MARKING_RESOURCE_REFERENCE.test(interpreted) && !hasRequiredStimulus(question, interpreted); })) {
      violations.push(`marking entry ${slotId} references a resource that is not validly attached to the same question`);
    }
    if ((!scope || scope.pairSlotIds.has(slotId)) && question && isCalculationLike(question) && /\d/.test(question.text) && !/\d/.test(answer)) {
      violations.push(`marking entry ${slotId} gives no worked numerical result for a calculation with concrete numerical givens`);
    }
    if (answer && (!scope || scope.pairSlotIds.has(slotId)) && question && normalizedWords(answer) === normalizedWords(question.text)) {
      violations.push(`marking entry ${slotId} merely restates the question instead of answering it`);
    }
  }

  return [...new Set(violations)];
}

/** Fail closed only for evidence that can be checked without interpreting prose. */
export function describeDeterministicQualityViolations(exam: SemanticExam): string[] {
  const issues: string[] = [];
  const questions = exam.sections.flatMap(section => section.questions);
  for (let i = 0; i < questions.length; i++) {
    if (incorrectIntegerEqualities(questions[i].text).length) issues.push(`${questions[i].slotId} contains an incorrect integer equality`);
    for (let j = 0; j < i; j++) if (repeatedArithmeticScenario(questions[i].text, questions[j].text)) {
      issues.push(`${questions[i].slotId} repeats the numerical scenario of ${questions[j].slotId}`);
      break;
    }
  }
  for (const entry of exam.marking_scheme) {
    const fields = [entry.answer, entry.marking_notes, entry.numericalMethod?.finalAnswer, ...(entry.numericalMethod?.methodSteps ?? []).map(step => step.step), ...(entry.allocations ?? []).map(item => item.label)];
    if (fields.some(field => typeof field === "string" && incorrectIntegerEqualities(field).length)) issues.push(`marking entry ${entry.slotId ?? "unknown"} contains an incorrect integer equality`);
  }
  return issues;
}

/**
 * Unlike general quality heuristics, an explicit refusal or evidence disclaimer
 * means the provider has declared the question/marking unusable.  It must never
 * be persisted as an assessment draft.
 */
export function describeExplicitGroundingRejections(exam: SemanticExam): string[] {
  const violations: string[] = [];
  for (const question of exam.sections.flatMap((section) => section.questions)) {
    if (EXPLICIT_GROUNDING_REJECTION.test(question.text)) {
      violations.push(`${question.slotId} explicitly reports unsupported or insufficiently grounded content`);
    }
  }
  for (const entry of exam.marking_scheme) {
    const slotId = entry.slotId ?? "unknown slot";
    const fields = [
      entry.answer,
      entry.marking_notes,
      entry.numericalMethod?.finalAnswer,
      ...(entry.numericalMethod?.methodSteps ?? []).map((step) => step.step),
      ...(entry.allocations ?? []).map((allocation) => allocation.label),
      ...(entry.rubric ?? []).map((criterion) => criterion.descriptor),
    ];
    if (fields.some((field) => typeof field === "string" && EXPLICIT_GROUNDING_REJECTION.test(field))) {
      violations.push(`marking entry ${slotId} explicitly reports unsupported or insufficiently grounded content`);
    }
  }
  return [...new Set(violations)];
}

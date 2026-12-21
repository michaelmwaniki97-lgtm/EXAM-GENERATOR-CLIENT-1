import type { ExamQuestion } from "../ai/generation-core.ts";
import type { QuestionSlot } from "../blueprint/types.ts";

export type AnswerSpacePlan = {
  kind: "none" | "ruled" | "working" | "grid" | "blank" | "extended";
  lines: number;
  height: number;
};

export type AnswerSpaceContext = {
  assessmentSystem?: string | null;
  subject?: string | null;
  paperCode?: string | null;
};

const calculations = new Set([
  "short_computation", "structured_calculation", "multi_step_problem_solving",
  "application_context_problem", "mathematical_reasoning", "scientific_calculation", "practical_calculation",
]);
const extended = new Set(["extended_response", "creative_composition", "set_text_response", "insha", "fasihi"]);

function bound(value: number, low: number, high: number) { return Math.min(high, Math.max(low, value)); }

/**
 * Layout conventions observed in the local Kenyan reference collection. These
 * are print defaults for school-generated papers, not official spacing rules.
 * The caller's response medium always wins over the paper style.
 */
export function planAnswerSpace(
  question: Pick<ExamQuestion, "text" | "marks" | "type" | "questionFamily" | "options"> & Pick<Partial<ExamQuestion>, "parts">,
  slot?: Pick<QuestionSlot, "response" | "resourceRequirement" | "questionFamily">,
  context: AnswerSpaceContext = {},
): AnswerSpacePlan {
  const media = slot?.response?.media;
  if (question.parts?.length || question.type === "objective" || question.questionFamily === "objective" || question.options?.length ||
    media === "answer_booklet" || media === "answer_sheet" || media === "omr" || media === "digital_output" ||
    media === "project_artifact" || media === "oral_performance" || media === "teacher_observation") {
    return { kind: "none", lines: 0, height: 0 };
  }

  const subject = (context.subject ?? "").toLowerCase();
  const code = context.paperCode ?? "";
  const kcse = context.assessmentSystem === "KCSE_STYLE";
  const mathematics = /math/.test(subject);
  const sciences = /biology|chemistry|physics|science|agriculture/.test(subject);
  const marks = bound(Number.isFinite(question.marks) ? question.marks : 1, 1, 40);
  const family = question.questionFamily ?? slot?.questionFamily;
  const intent = slot?.resourceRequirement?.intent;
  const plot = /\b(plot|draw (?:a |the )?(?:line )?graph|construct (?:a |the )?graph)\b/i.test(question.text) || (mathematics && /\bon (?:the )?grid\b/i.test(question.text));
  const draw = /\b(draw|sketch|construct|label a diagram)\b/i.test(question.text) && !/\b(draw a conclusion|draw on|draw from)\b/i.test(question.text);

  if (media === "graph_drawing" || intent === "plotting" || plot) {
    return { kind: "grid", lines: 0, height: kcse && mathematics ? 380 : marks >= 8 ? 300 : 250 };
  }
  if (intent === "drawing_response" || draw) {
    return { kind: "blank", lines: 0, height: kcse && /physics/.test(subject) ? 240 : marks >= 8 ? 280 : 180 };
  }

  if (family && extended.has(family)) {
    // KCSE English 101/3 puts 20-mark essays in the paper itself, with
    // roughly 25 ruled lines on each of several following pages.
    const lines = kcse && code === "101/3" && marks === 20 ? 110
      : bound(Math.ceil(marks * 2.2), 22, 80);
    return { kind: "extended", lines, height: 0 };
  }

  const calculation = (family && calculations.has(family)) || /\b(calculate|solve|work out|convert|express|evaluate|determine)\b/i.test(question.text);
  if (calculation) {
    // KCSE Maths 121/1 leaves broad, unruled blocks below 3-mark items.
    // The Grade 9 KJSEA-style school paper has shorter unruled gaps.
    const height = kcse && mathematics ? bound(140 + (marks - 2) * 35, 140, 340)
      : mathematics ? bound(70 + marks * 23, 100, 260)
      : bound(55 + marks * 20, 90, 220);
    return { kind: "working", lines: 0, height };
  }

  if (question.type === "practical_task" || media === "practical_observation") {
    return { kind: "working", lines: 0, height: bound(90 + marks * 16, 110, 260) };
  }

  const brief = /\b(state|name|identify|give|list|match)\b/i.test(question.text) && !/\b(explain|describe|discuss|justify)\b/i.test(question.text);
  // Grade 8 Integrated Science has one line for a one-mark identification,
  // two for a two-mark explanation. KCSE Biology 231/2 sometimes adds a line.
  const lines = brief ? bound(marks, 1, 6)
    : sciences && kcse ? bound(marks + 1, 2, 10)
    : bound(marks, 2, 12);
  return { kind: "ruled", lines, height: 0 };
}

import type { SelectionRule } from "./profiles.ts";
import { summarizeCandidateChoice } from "./candidate-choice.ts";
import { isSafeEducationalText } from "./rich-content.ts";

/** A source-backed or teacher-authored question tree. Leaves receive marks and marking. */
export type QuestionPartContract = {
  id: string;
  label: string;
  order: number;
  marks?: number;
  children?: readonly QuestionPartContract[];
  selectionRule?: SelectionRule;
};

export type QuestionPartContent = {
  id: string;
  text: string;
  children?: readonly QuestionPartContent[];
};

export type QuestionPartMarking = {
  id: string;
  answer: string;
  marks: number;
  guidance: string;
};

export type ResolvedQuestionPart = {
  id: string;
  label: string;
  order: number;
  depth: number;
  printedMarks: number;
  attainableMarks: number;
  required: boolean;
  children: readonly ResolvedQuestionPart[];
};

export type QuestionHierarchyResult = {
  nodes: readonly ResolvedQuestionPart[];
  printedMarks: number;
  attainableMarks: number;
  errors: readonly string[];
};

export function questionPartLeaves(parts: readonly QuestionPartContract[]): Array<{ id: string; marks: number }> {
  return parts.flatMap(part => part.children?.length ? questionPartLeaves(part.children) : [{ id: part.id, marks: part.marks ?? 0 }]);
}

export function questionPartChoiceInstruction(rule: SelectionRule | undefined, parts: readonly QuestionPartContract[]): string | null {
  if (!rule || rule.kind === "ALL_COMPULSORY") return null;
  if (rule.kind === "ANSWER_ANY_N" || rule.kind === "ANSWER_N_OF_M") return `Answer any ${rule.answerCount} of parts ${parts.map(part => `(${part.label})`).join(", ")}.`;
  if (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M") {
    const required = new Set(rule.requiredNodeIds);
    return `Answer ${parts.filter(part => required.has(part.id)).map(part => `(${part.label})`).join(" and ")}; then answer any ${rule.answerCount} of parts ${parts.filter(part => !required.has(part.id)).map(part => `(${part.label})`).join(", ")}.`;
  }
  return null;
}

export function assembleQuestionPartContent(contract: readonly QuestionPartContract[], rows: readonly { id: string; text: string }[]): QuestionPartContent[] {
  const expected = new Set<string>();
  const content = new Map<string, string>();
  for (const row of rows) {
    if (content.has(row.id) || !isSafeEducationalText(row.text, 8_000)) throw new Error(`Question content validation failed: invalid or duplicate part ${row.id}`);
    content.set(row.id, row.text.trim());
  }
  function build(parts: readonly QuestionPartContract[]): QuestionPartContent[] {
    return parts.map(part => {
      expected.add(part.id);
      const text = content.get(part.id);
      if (!text) throw new Error(`Question content validation failed: missing part ${part.id}`);
      return { id: part.id, text, ...(part.children?.length ? { children: build(part.children) } : {}) };
    });
  }
  const result = build(contract);
  if (content.size !== expected.size) throw new Error("Question content validation failed: unexpected part ID");
  return result;
}

const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;
const LABEL = /^(?:[a-z]|[ivxlcdm]+|[1-9]\d*)$/i;

export function resolveQuestionHierarchy(parts: readonly QuestionPartContract[], selectionRule: SelectionRule = { kind: "ALL_COMPULSORY" }): QuestionHierarchyResult {
  const errors: string[] = [];
  const ids = new Set<string>();
  const active = new Set<QuestionPartContract>();
  let count = 0;

  function visit(siblings: readonly QuestionPartContract[], rule: SelectionRule, depth: number): ResolvedQuestionPart[] {
    if (!siblings.length) { errors.push("question group has no parts"); return []; }
    const orders = new Set<number>();
    const labels = new Set<string>();
    const resolved = siblings.map(part => {
      count++;
      if (count > 200) { errors.push("question hierarchy exceeds 200 parts"); return { id: part.id, label: part.label, order: part.order, depth, printedMarks: 0, attainableMarks: 0, required: false, children: [] }; }
      if (active.has(part)) { errors.push(`question hierarchy contains a cycle at ${part.id}`); return { id: part.id, label: part.label, order: part.order, depth, printedMarks: 0, attainableMarks: 0, required: false, children: [] }; }
      if (!ID.test(part.id) || ids.has(part.id)) errors.push(`question part ${part.id} has an invalid or duplicate ID`);
      ids.add(part.id);
      if (!LABEL.test(part.label) || labels.has(part.label.toLowerCase())) errors.push(`question part ${part.id} has an invalid or duplicate label`);
      labels.add(part.label.toLowerCase());
      if (!Number.isInteger(part.order) || part.order < 1 || orders.has(part.order)) errors.push(`question part ${part.id} has an invalid or duplicate order`);
      orders.add(part.order);
      active.add(part);
      let children: ResolvedQuestionPart[] = [];
      let printedMarks = part.marks ?? 0;
      let attainableMarks = part.marks ?? 0;
      if (part.children?.length) {
        children = visit(part.children, part.selectionRule ?? { kind: "ALL_COMPULSORY" }, depth + 1);
        printedMarks = children.reduce((sum, child) => sum + child.printedMarks, 0);
        const summary = summarizeCandidateChoice(part.selectionRule ?? { kind: "ALL_COMPULSORY" }, children.map(child => ({ id: child.id, marks: child.attainableMarks })));
        attainableMarks = summary?.attainableMarks ?? 0;
        if (!summary) errors.push(`question part ${part.id} has invalid or ambiguous candidate choice`);
        if (part.marks !== undefined && part.marks !== attainableMarks) errors.push(`question part ${part.id} declares ${part.marks} marks, expected ${attainableMarks}`);
      } else if (part.children || part.selectionRule) {
        errors.push(`question part ${part.id} has a selection rule or empty children without subparts`);
      } else if (!Number.isInteger(part.marks) || part.marks! <= 0) {
        errors.push(`question part ${part.id} must have positive integer marks`);
      }
      active.delete(part);
      return { id: part.id, label: part.label, order: part.order, depth, printedMarks, attainableMarks, required: true, children };
    }).sort((a,b)=>a.order-b.order);
    const summary = summarizeCandidateChoice(rule, resolved.map(part => ({ id: part.id, marks: part.attainableMarks })));
    if (!summary) errors.push("question group has invalid or ambiguous candidate choice");
    const required = new Set(summary?.requiredQuestionIds ?? []);
    return resolved.map(part => ({ ...part, required: required.has(part.id) }));
  }

  const nodes = visit(parts, selectionRule, 0);
  const summary = summarizeCandidateChoice(selectionRule, nodes.map(part => ({ id: part.id, marks: part.attainableMarks })));
  return {
    nodes,
    printedMarks: nodes.reduce((sum, part) => sum + part.printedMarks, 0),
    attainableMarks: summary?.attainableMarks ?? 0,
    errors: [...new Set(errors)],
  };
}

export function validateQuestionPartContent(contract: readonly QuestionPartContract[], content: readonly QuestionPartContent[], marking?: readonly QuestionPartMarking[]): string[] {
  const result = resolveQuestionHierarchy(contract);
  const errors = [...result.errors];
  const expected = new Map<string, QuestionPartContract>();
  const leaves = new Map<string, number>();
  const contentIds = new Set<string>();
  function expectedParts(parts: readonly QuestionPartContract[]) { for (const part of parts) { expected.set(part.id, part); if (part.children?.length) expectedParts(part.children); else leaves.set(part.id, part.marks ?? 0); } }
  expectedParts(contract);
  function visit(parts: readonly QuestionPartContent[], contracts: readonly QuestionPartContract[]) {
    if (parts.length !== contracts.length) errors.push("question part content count does not match the contract");
    parts.forEach((part, index) => {
      const expectedPart = contracts[index];
      if (!expectedPart || part.id !== expectedPart.id || contentIds.has(part.id)) errors.push(`question part ${part.id} has wrong ID, order, or duplication`);
      contentIds.add(part.id);
      if (!isSafeEducationalText(part.text, 8_000)) errors.push(`question part ${part.id} needs substantive bounded text`);
      if (expectedPart?.children?.length) visit(part.children ?? [], expectedPart.children);
      else if (part.children?.length) errors.push(`question leaf ${part.id} has unexpected children`);
    });
  }
  visit(content, contract);
  const markingIds = new Set<string>();
  for (const entry of marking ?? []) {
    if (markingIds.has(entry.id) || !leaves.has(entry.id)) errors.push(`question part marking ${entry.id} is duplicate or unknown`);
    markingIds.add(entry.id);
    if (entry.marks !== leaves.get(entry.id)) errors.push(`question part marking ${entry.id} has wrong marks`);
    if (!isSafeEducationalText(entry.answer, 12_000) || !isSafeEducationalText(entry.guidance, 8_000)) errors.push(`question part marking ${entry.id} is incomplete`);
  }
  if (marking && markingIds.size !== leaves.size) errors.push("question part marking does not cover every leaf");
  return [...new Set(errors)];
}

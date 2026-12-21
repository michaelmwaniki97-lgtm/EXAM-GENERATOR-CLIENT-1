import type { DiagramPrimitive, DiagramStimulus } from "./rich-content.ts";

export type VisualRole = "stimulus" | "identification" | "interpretation" | "completion" | "construction" | "drawing_response" | "plotting_response" | "comparison" | "process_sequence";
export type VisualSource = "retrieved" | "rendered" | "generated";
export type VisualSemanticObject = { id: string; kind: "point" | "line" | "arrow" | "circle" | "rectangle" | "polygon" | "axis" | "label" | "answer_region"; primitive?: DiagramPrimitive };
export type VisualTarget = { displayLabel: string; objectId: string; semanticAnswer: string; marks?: number };
export type VisualSpec = { version: 1; role: VisualRole; family: "generic"; source: VisualSource; width: number; height: number; semanticObjects: VisualSemanticObject[]; targets: VisualTarget[]; annotations?: string[]; accessibility?: { description: string }; studentView: { showTargetAnswers: false }; markingView: { showTargetAnswers: true } };

const validId = (value: string) => /^[a-z][a-z0-9_-]{0,119}$/i.test(value);
/** A closed, executable-content-free semantic model shared by student and marking renderers. */
export function validateVisualSpec(spec: VisualSpec): string[] {
  const errors: string[] = [];
  if (spec.version !== 1 || spec.family !== "generic" || !Number.isFinite(spec.width) || !Number.isFinite(spec.height) || spec.width < 120 || spec.height < 80) errors.push("invalid visual specification envelope");
  const objects = new Set<string>();
  for (const object of spec.semanticObjects) { if (!validId(object.id) || objects.has(object.id)) errors.push(`invalid semantic object ${object.id}`); objects.add(object.id); }
  for (const target of spec.targets) { if (!/^[A-Za-z0-9]{1,12}$/.test(target.displayLabel) || !objects.has(target.objectId) || !target.semanticAnswer.trim()) errors.push(`invalid visual target ${target.displayLabel}`); }
  return [...new Set(errors)];
}
export function renderVisualSpec(spec: VisualSpec, view: "student" | "marking"): DiagramStimulus {
  const errors = validateVisualSpec(spec); if (errors.length) throw new Error(errors.join("; "));
  const primitives: DiagramPrimitive[] = spec.semanticObjects.flatMap(object => object.primitive ? [object.primitive] : []);
  for (const target of spec.targets) {
    const object = spec.semanticObjects.find(item => item.id === target.objectId)!;
    const primitive = object.primitive;
    if (primitive && primitive.type !== "label") {
      const x = primitive.type === "circle" ? primitive.cx : primitive.type === "rectangle" ? primitive.x + primitive.width / 2 : primitive.type === "polygon" ? primitive.points[0]?.x ?? 10 : primitive.type === "line" || primitive.type === "arrow" ? (primitive.x1 + primitive.x2) / 2 : 10;
      const y = primitive.type === "circle" ? primitive.cy : primitive.type === "rectangle" ? primitive.y : primitive.type === "polygon" ? primitive.points[0]?.y ?? 20 : primitive.type === "line" || primitive.type === "arrow" ? (primitive.y1 + primitive.y2) / 2 : 20;
      primitives.push({ type: "label", x, y: Math.max(14, y - 8), text: view === "marking" ? `${target.displayLabel}: ${target.semanticAnswer}` : target.displayLabel });
    }
  }
  return { id: "structured-visual", type: "diagram", width: spec.width, height: spec.height, primitives, ...(spec.accessibility ? { title: spec.accessibility.description } : {}) };
}

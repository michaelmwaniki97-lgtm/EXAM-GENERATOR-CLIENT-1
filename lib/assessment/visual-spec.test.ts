import assert from "node:assert/strict";
import test from "node:test";
import { renderVisualSpec, validateVisualSpec } from "./visual-spec.ts";
import { routeVisualProduction } from "./visual-router.ts";

const spec = { version: 1 as const, role: "identification" as const, family: "generic" as const, source: "rendered" as const, width: 300, height: 160, semanticObjects: [{ id: "delivery_tube", kind: "line" as const, primitive: { type: "line" as const, x1: 30, y1: 80, x2: 250, y2: 80 } }], targets: [{ displayLabel: "A", objectId: "delivery_tube", semanticAnswer: "delivery tube", marks: 1 }], studentView: { showTargetAnswers: false as const }, markingView: { showTargetAnswers: true as const } };
test("one semantic visual produces synchronized student and marking renderings", () => {
  assert.deepEqual(validateVisualSpec(spec), []);
  assert.match(JSON.stringify(renderVisualSpec(spec, "student")), /"A"/);
  assert.match(JSON.stringify(renderVisualSpec(spec, "marking")), /delivery tube/);
  assert.deepEqual(routeVisualProduction({ source: "rendered", spec }).route, "RENDER");
  assert.equal(routeVisualProduction({ source: "generated" }).route, "GENERATE_UNSUPPORTED");
});

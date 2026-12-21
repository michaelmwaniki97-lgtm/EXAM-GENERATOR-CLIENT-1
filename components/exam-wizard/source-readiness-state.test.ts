import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_WIZARD_DATA } from "./types.ts";
import { generationReadinessBlock, sourceReadinessKey } from "./source-readiness-state.ts";

const textbook = {
  ...EMPTY_WIZARD_DATA,
  gradeId: "grade-10",
  subjectId: "math",
  textbookId: "book",
  sectionSourceAssignments: [{ sectionId: "section", textbookPages: [{ textbookId: "book", page: 22 }, { textbookId: "book", page: 23 }], instructions: "" }],
};

test("generation waits for the current server page result and blocks unavailable pages", () => {
  const key = sourceReadinessKey(textbook);
  assert.equal(generationReadinessBlock(textbook, null), "checking");
  assert.equal(generationReadinessBlock(textbook, { key, status: "checking" }), "checking");
  assert.equal(generationReadinessBlock(textbook, { key, status: "ready" }), null);
  assert.equal(generationReadinessBlock(textbook, { key, status: "unavailable" }), "unavailable");
});

test("a page, book, section or question assignment change invalidates a previous result", () => {
  const old = { key: sourceReadinessKey(textbook), status: "ready" as const };
  for (const changed of [
    { ...textbook, textbookId: "other" },
    { ...textbook, sectionSourceAssignments: [{ ...textbook.sectionSourceAssignments[0], textbookPages: [{ textbookId: "book", page: 5000 }] }] },
    { ...textbook, sectionSourceAssignments: [{ ...textbook.sectionSourceAssignments[0], sectionId: "other" }] },
    { ...textbook, sectionSourceAssignments: [{ ...textbook.sectionSourceAssignments[0], questionSources: [{ slotId: "q1", textbookPages: [{ textbookId: "book", page: 22 }] }] }] },
  ]) assert.equal(generationReadinessBlock(changed, old), "checking");
  assert.equal(generationReadinessBlock(textbook, old), null);
});

test("reviewed scans and unassigned textbook routes retain their existing behavior", () => {
  assert.equal(generationReadinessBlock({ ...textbook, sourceMode: "teacher_scan" }, null), null);
  assert.equal(generationReadinessBlock({ ...textbook, sectionSourceAssignments: undefined }, null), null);
});

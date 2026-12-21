import assert from "node:assert/strict";
import test from "node:test";
import { readScanTeachingContext, requireMatchingScanTeachingContext } from "./teaching-context.ts";

const grade = "00000000-0000-4000-8000-000000000008";
const math = "00000000-0000-4000-8000-000000000001";
const history = "00000000-0000-4000-8000-000000000002";

test("old unclassified and Grade 10 History scans are unavailable in Grade 8 Mathematics", () => {
  assert.equal(readScanTeachingContext({}), null);
  assert.throws(() => requireMatchingScanTeachingContext({}, grade, math), /not confirmed/);
  assert.throws(() => requireMatchingScanTeachingContext({ gradeId: grade, subjectId: history }, grade, math), /not confirmed/);
  assert.deepEqual(requireMatchingScanTeachingContext({ gradeId: grade, subjectId: math }, grade, math), { gradeId: grade, subjectId: math });
});

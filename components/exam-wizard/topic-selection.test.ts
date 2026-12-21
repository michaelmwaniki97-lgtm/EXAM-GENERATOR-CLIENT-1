import assert from "node:assert/strict";
import test from "node:test";
import { toggleSelectedBookLeafIds } from "./topic-selection.ts";

test("nested textbook branch selection includes every leaf atomically", () => {
  assert.deepEqual(toggleSelectedBookLeafIds([], ["whole", "prime", "rational"]), ["whole", "prime", "rational"]);
  assert.deepEqual(toggleSelectedBookLeafIds(["whole"], ["whole", "prime", "rational"]), ["whole", "prime", "rational"]);
  assert.deepEqual(toggleSelectedBookLeafIds(["other", "whole", "prime", "rational"], ["whole", "prime", "rational"]), ["other"]);
});

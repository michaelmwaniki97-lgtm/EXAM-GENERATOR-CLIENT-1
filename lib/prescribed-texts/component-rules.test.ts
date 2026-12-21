import assert from "node:assert/strict";
import test from "node:test";
import { requiresPrescribedTextSelection, validateLiteratureSelection } from "./component-rules.ts";
test("literature-labelled profiles do not imply a set-book rule", () => {
  assert.equal(requiresPrescribedTextSelection("901/2"), false);
  assert.match(validateLiteratureSelection("901/2", 1) ?? "", /no verified prescribed-work rule/);
  assert.equal(validateLiteratureSelection("901/2", 0), null);
});

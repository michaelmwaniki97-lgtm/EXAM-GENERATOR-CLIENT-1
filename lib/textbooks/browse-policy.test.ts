import assert from "node:assert/strict";
import test from "node:test";
import { canEmbedDuringTopicBrowse } from "./browse-policy.ts";

test("ordinary textbook topic browsing never permits a paid embedding provider", () => {
  assert.equal(canEmbedDuringTopicBrowse("nvidia"), false);
  assert.equal(canEmbedDuringTopicBrowse("unknown"), false);
  assert.equal(canEmbedDuringTopicBrowse("local"), true);
});

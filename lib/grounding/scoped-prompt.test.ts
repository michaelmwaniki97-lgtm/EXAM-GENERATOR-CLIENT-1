import assert from "node:assert/strict";
import test from "node:test";
import { groundingPrompt, scopedGroundingPrompt, type GroundingEvidence } from "./core.ts";

const contract: GroundingEvidence = {
  version: 1, textbookId: "book", scope: { topicIds: ["a", "b"], description: "Reviewed scope", exclusions: "No circles", confirmed: true },
  sources: [{ kind: "textbook", documentId: "document", revision: 1, sha256: "hash", embeddingIdentity: "embedding", chunks: [] }],
  textbookEvidence: [
    { chunkId: "chunk-a", documentId: "document", topicId: "a", pageStart: 1, pageEnd: 1, text: "Similar triangles have proportional sides." },
    { chunkId: "chunk-b", documentId: "document", topicId: "b", pageStart: 2, pageEnd: 2, text: "A reflection in the y-axis reverses the x-coordinate." },
  ], noteEvidence: [],
};

test("scoped evidence preserves full provenance and exclusions for matching targets", () => {
  const original = groundingPrompt(contract);
  const projected = scopedGroundingPrompt(contract, ["a"], 2_000);
  assert.match(projected, /chunk-a/);
  assert.match(projected, /pageStart/);
  assert.match(projected, /No circles/);
  assert.doesNotMatch(projected, /chunk-b/);
  assert.match(original, /chunk-b/);
});

test("unmapped curriculum conservatively retains available source evidence", () => {
  assert.match(scopedGroundingPrompt(contract, ["unmapped"], 2_000), /chunk-a/);
  assert.throws(() => scopedGroundingPrompt({ ...contract, textbookEvidence: [] }, ["a"], 2_000), /unavailable/);
});

test("multi-topic projection never silently drops a matched curriculum target", () => {
  assert.match(scopedGroundingPrompt(contract, ["a", "b"], 2_000), /chunk-b/);
  assert.throws(() => scopedGroundingPrompt(contract, ["a", "b"], 100), /batch cannot carry/);
});

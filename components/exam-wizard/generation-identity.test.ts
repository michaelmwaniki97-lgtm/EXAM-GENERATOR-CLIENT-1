import test from "node:test";
import assert from "node:assert/strict";
import { generationIdentity, generationStorageKey, recoverGeneration } from "./generation-identity.ts";
const first = "11111111-1111-4111-8111-111111111111", second = "22222222-2222-4222-8222-222222222222";
test("unsaved refresh and repeated submission retain identity; teachers and changed plans are separate", () => {
  const plan = JSON.stringify({ marks: 100, pages: [22, 23] });
  const saved = JSON.stringify(generationIdentity(null, plan, () => first));
  assert.equal(generationIdentity(saved, plan, () => second).id, first);
  assert.deepEqual(recoverGeneration(saved), { id: first, plan });
  assert.notEqual(generationStorageKey("teacher-a"), generationStorageKey("teacher-b"));
  assert.notEqual(generationStorageKey("teacher-a"), generationStorageKey("teacher-a", "draft-a"));
  assert.equal(generationIdentity(saved, "{}", () => second).id, second);
  assert.equal(recoverGeneration("malformed"), null);
});

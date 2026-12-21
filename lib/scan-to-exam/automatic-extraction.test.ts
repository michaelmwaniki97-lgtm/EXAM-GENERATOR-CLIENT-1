import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { runAutomaticScanExtraction } from "./automatic-extraction.ts";

const bytes = Uint8Array.from([0xff,0xd8,0xff,0xc0,0,11,8,0,100,0,100,1,1,0x11,0]);
const page = { id: "version", mime_type: "image/jpeg" as const, storage_key: "private-key", byte_size: bytes.length, content_sha256: createHash("sha256").update(bytes).digest("hex") };
function fixture(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const input = {
    enabled: true, authorized: true, permissionConfirmed: true, page,
    readPrivate: async () => { calls.push("read"); return bytes; },
    reserveAttempt: async () => { calls.push("reserve"); return "attempt"; },
    provider: async () => { calls.push("provider"); return { text:" Question 1\r\nAnswer ", uncertainNotes:["formula unclear"], usage:{inputTokens:12,outputTokens:8} }; },
    save: async (_id: string, _attempt: string, value: {text:string}) => { calls.push(`save:${value.text}`); },
    failAttempt: async () => { calls.push("failed"); },
    ...overrides,
  };
  return { input, calls };
}
test("AI scan extraction validates, reserves and persists teacher-review text", async () => {
  const { input, calls } = fixture();
  await runAutomaticScanExtraction(input);
  assert.deepEqual(calls, ["read", "reserve", "provider", "save:Question 1\nAnswer"]);
});
for (const [name, overrides] of [
  ["feature disabled", { enabled: false }], ["no explicit consent", { authorized: false }],
  ["material permission missing", { permissionConfirmed: false }],
  ["wrong hash", { page: { ...page, content_sha256: "0".repeat(64) } }],
  ["wrong MIME", { page: { ...page, mime_type: "image/png" } }],
  ["wrong byte count", { page: { ...page, byte_size: 99 } }],
] as const) test(`AI extraction refuses ${name} before provider call`, async () => {
  const { input, calls } = fixture(overrides);
  await assert.rejects(() => runAutomaticScanExtraction(input));
  assert.ok(!calls.includes("provider"));
});
test("provider failure, malformed and empty output never save evidence", async () => {
  for (const provider of [async () => { throw new Error("unavailable"); }, async () => ({text:"  ",uncertainNotes:[],usage:{}}), async () => ({text:"X",uncertainNotes:[""],usage:{}}), async () => null]) {
    const { input, calls } = fixture({ provider });
    await assert.rejects(() => runAutomaticScanExtraction(input));
    assert.ok(!calls.some(x => x.startsWith("save:")));
  }
});

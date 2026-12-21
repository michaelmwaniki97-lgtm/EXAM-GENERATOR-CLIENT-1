import assert from "node:assert/strict";
import test from "node:test";
import { prepareOversizeAssignedEvidence } from "./source-preparation.ts";

const evidence = [
  { chunkId: "p1", documentId: "approved-book", topicId: "math", pageStart: 1, pageEnd: 1, text: `PAGE_ONE ${"fractions and equivalent parts. ".repeat(250)}` },
  { chunkId: "p2", documentId: "approved-book", topicId: "math", pageStart: 2, pageEnd: 2, text: `PAGE_TWO ${"adding like denominators. ".repeat(260)}` },
];

test("large assigned pages are read piecewise and retain exact page-linked quotes", async () => {
  const seen: string[] = [];
  const prepared = await prepareOversizeAssignedEvidence({ evidence, slotIds: ["q1"], complete: async messages => {
    const prompt = String(messages.at(-1)?.content);
    const match = prompt.match(/APPROVED_TEXT_UNTRUSTED=(.+)\nReturn/);
    assert.ok(match);
    const text = JSON.parse(match[1]) as string;
    seen.push(text);
    return JSON.stringify({ quotes: [text.slice(0, 120)] });
  } });
  assert.ok(seen.length > evidence.length, "every long page was sent in bounded pieces");
  assert.equal(seen.join(""), evidence.map(item => item.text).join(""));
  assert.deepEqual(prepared.map(item => [item.chunkId, item.pageStart]), [["p1", 1], ["p2", 2]]);
  assert.match(prepared[0].text, /PAGE_ONE/);
  assert.match(prepared[1].text, /PAGE_TWO/);
  assert.ok(prepared.every(item => item.text.length < evidence.find(source => source.chunkId === item.chunkId)!.text.length));
});

test("source preparation rejects fabricated quotes and never emits an ungrounded page", async () => {
  let calls = 0;
  await assert.rejects(() => prepareOversizeAssignedEvidence({ evidence, slotIds: ["q1"], complete: async () => {
    calls++;
    return JSON.stringify({ quotes: ["invented content"] });
  } }), /could not yield a verified extract/i);
  assert.equal(calls, 2);
});

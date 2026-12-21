import assert from "node:assert/strict";
import test from "node:test";
import { completeAnthropicWithDetails } from "./anthropic.ts";
test("Anthropic adapter serializes server-owned image blocks without a URL", async () => {
  let body: any;
  await completeAnthropicWithDetails({ apiKey: "test", model: "test", signal: AbortSignal.timeout(1_000), messages: [{ role: "system", content: "rules" }, { role: "user", content: [{ type: "text", text: "VISUAL EVIDENCE ID: visual-1" }, { type: "image", source: { type: "base64", media_type: "image/png", data: "aGVsbG8=" } }] }] }, async (_url, init) => { body = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "{}" }] }), { status: 200 }); });
  assert.equal(body.messages[0].content[0].text, "VISUAL EVIDENCE ID: visual-1");
  assert.equal(body.messages[0].content[1].source.data, "aGVsbG8=");
  assert.equal(body.messages[0].content[1].source.url, undefined);
});

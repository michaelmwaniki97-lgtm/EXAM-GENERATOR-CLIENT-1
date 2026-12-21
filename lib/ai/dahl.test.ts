import assert from "node:assert/strict";
import test from "node:test";
import { completeDahl, DahlProviderError, isNonRetryableDahlError, listDahlModels } from "./dahl.ts";
import { safeQuestionFailureReason } from "./generation-core.ts";

test("Dahl preserves the structured exam request and reports token usage", async () => {
  let captured: RequestInit | undefined;
  const request = async (_url: string | URL | Request, init?: RequestInit) => {
    captured = init;
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"questions":[]}' } }], usage: { prompt_tokens: 20, completion_tokens: 8 } });
  };
  const responseFormat = { type: "json_schema" as const, json_schema: { name: "exam", strict: true, schema: { type: "object", properties: { questions: { type: "array" } }, required: ["questions"] } } };
  const result = await completeDahl({ apiKey: "test-key", baseURL: "https://example.test/v1", model: "test-model", messages: [{ role: "system", content: "JSON only" }, { role: "user", content: "Questions" }], signal: AbortSignal.timeout(1000), responseFormat, maxTokens: 3072 }, request as typeof fetch);
  assert.equal(result.text, '{"questions":[]}');
  assert.deepEqual(result.usage, { inputTokens: 20, outputTokens: 8, costUsd: undefined });
  const body = JSON.parse(String(captured?.body));
  assert.deepEqual(body.response_format, responseFormat);
  assert.equal(body.model, "test-model");
  assert.equal(body.max_tokens, 3072);
  assert.equal((captured?.headers as Record<string, string>).authorization, "Bearer test-key");
});

test("Dahl rejects incomplete output and distinguishes authentication from temporary capacity", async () => {
  const input = { apiKey: "test-key", baseURL: "https://example.test/v1", model: "test-model", messages: [{ role: "user" as const, content: "hello" }], signal: AbortSignal.timeout(1000) };
  await assert.rejects(() => completeDahl(input, async () => Response.json({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }) as typeof fetch), /incomplete/);
  await assert.rejects(() => completeDahl(input, async () => new Response(null, { status: 401 }) as typeof fetch), error => isNonRetryableDahlError(error) && (error as DahlProviderError).status === 401);
  await assert.rejects(() => completeDahl(input, async () => new Response(null, { status: 503 }) as typeof fetch), error => error instanceof DahlProviderError && error.retryable);
});

test("Dahl reports safe response metadata for complete and truncated responses", async () => {
  const metadata: Array<import("./dahl.ts").DahlResponseMetadata> = [];
  const input = { apiKey: "test-key", baseURL: "https://example.test/v1", model: "test-model", messages: [{ role: "user" as const, content: "hello" }], signal: AbortSignal.timeout(1000), onResponseMetadata: (value: import("./dahl.ts").DahlResponseMetadata) => metadata.push(value) };
  await completeDahl(input, async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"questions":[]}' } }], usage: { completion_tokens: 8 } }) as typeof fetch);
  await assert.rejects(() => completeDahl(input, async () => Response.json({ choices: [{ finish_reason: "length", message: { content: "{x" } }], usage: { completion_tokens: 3072 } }) as typeof fetch), /finish_reason=length/);
  assert.deepEqual(metadata.map(({ status, finishReason, outputTokens, contentBlockTypes, validJson }) => ({ status, finishReason, outputTokens, contentBlockTypes, validJson })), [
    { status: 200, finishReason: "stop", outputTokens: 8, contentBlockTypes: ["string"], validJson: true },
    { status: 200, finishReason: "length", outputTokens: 3072, contentBlockTypes: ["string"], validJson: false },
  ]);
  assert.equal(safeQuestionFailureReason(new Error("Dahl returned an incomplete or empty response (finish_reason=length).")), "provider_output_truncated");
});

test("Dahl model discovery accepts only live IDs", async () => {
  const models = await listDahlModels("https://example.test/v1/", AbortSignal.timeout(1000), async () => Response.json({ data: [{ id: "live" }, { id: 1 }] }) as typeof fetch);
  assert.deepEqual(models, ["live"]);
});

test("Dahl captures safe capacity category and Retry-After without retaining response text", async () => {
  const metadata: Array<import("./dahl.ts").DahlResponseMetadata> = [];
  const input = { apiKey: "test-key", baseURL: "https://example.test/v1", model: "test-model", messages: [{ role: "user" as const, content: "hello" }], signal: AbortSignal.timeout(1000), onResponseMetadata: (value: import("./dahl.ts").DahlResponseMetadata) => metadata.push(value) };
  await assert.rejects(() => completeDahl(input, async () => Response.json({ error: { code: "model_concurrency", message: "private provider detail" } }, { status: 429, headers: { "Retry-After": "3" } }) as typeof fetch), error => error instanceof DahlProviderError && error.category === "model_concurrency" && error.retryAfterMs === 3000);
  assert.equal(metadata[0].errorCategory, "model_concurrency");
  assert.equal(metadata[0].retryAfterMs, 3000);
  assert.equal(JSON.stringify(metadata).includes("private provider detail"), false);
});

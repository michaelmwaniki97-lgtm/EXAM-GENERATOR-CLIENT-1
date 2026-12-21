import type { Message } from "./anthropic.ts";
import type { StructuredResponseFormat } from "./generation-core.ts";

export type DahlUsage = { inputTokens?: number; outputTokens?: number; costUsd?: number };
export type DahlResponseMetadata = { status: number; latencyMs: number; finishReason: string; outputTokens?: number; contentBlockTypes: string[]; validJson: boolean; contentCharacters: number; errorCategory?: string; retryAfterMs?: number };
const knownErrorCategories = new Set(["model_concurrency", "parallel_key_limit", "parallel_user_limit"]);
function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) && delay >= 0 ? Math.ceil(delay) : undefined;
}
export class DahlIncompleteResponseError extends Error {
  readonly finishReason: string;
  constructor(finishReason: string) { super(`Dahl returned an incomplete or empty response (finish_reason=${finishReason}).`); this.name = "DahlIncompleteResponseError"; this.finishReason = finishReason; }
}
export class DahlProviderError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly category?: string;
  readonly retryAfterMs?: number;
  constructor(status: number, retryable: boolean, category?: string, retryAfter?: number) {
    super(status === 401 ? "Dahl authentication failed. Check DAHL_API_KEY." : status === 402 ? "Dahl token balance is exhausted." : status === 404 ? "The configured Dahl model is unavailable. Check GET /v1/models." : status === 429 ? `Dahl is at ${category ?? "request"} capacity (HTTP 429).` : `Dahl request failed (HTTP ${status}).`);
    this.name = "DahlProviderError";
    this.status = status;
    this.retryable = retryable;
    this.category = category;
    this.retryAfterMs = retryAfter;
  }
}
export const isNonRetryableDahlError = (error: unknown): error is DahlProviderError => error instanceof DahlProviderError && !error.retryable;

export async function listDahlModels(baseURL: string, signal: AbortSignal, request: typeof fetch = fetch): Promise<string[]> {
  const response = await request(`${baseURL.replace(/\/$/, "")}/models`, { signal });
  if (!response.ok) throw new DahlProviderError(response.status, false);
  const body = await response.json() as { data?: Array<{ id?: unknown }> };
  if (!Array.isArray(body.data)) throw new Error("Dahl returned an invalid model list.");
  return body.data.flatMap(item => typeof item.id === "string" ? [item.id] : []);
}

export async function completeDahl(input: { apiKey: string; baseURL: string; model: string; messages: Message[]; signal: AbortSignal; responseFormat?: StructuredResponseFormat; maxTokens?: number; onResponseMetadata?: (metadata: DahlResponseMetadata) => void }, request: typeof fetch = fetch): Promise<{ text: string; usage: DahlUsage }> {
  // The generation pipeline validates every returned question and answer. Keep
  // its structured response contract at the provider boundary as well.
  const messages = input.messages.map(message => ({
    role: message.role,
    content: typeof message.content === "string" ? message.content : message.content.filter((block): block is { type: "text"; text: string } => block.type === "text").map(block => block.text).join("\n"),
  }));
  const startedAt = Date.now();
  const response = await request(`${input.baseURL.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    signal: input.signal,
    headers: { authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ model: input.model, messages, temperature: 0.3, max_tokens: input.maxTokens ?? 8192, response_format: input.responseFormat ?? { type: "json_object" } }),
  });
  if (!response.ok) {
    let category: string | undefined;
    try {
      const errorBody = await response.json() as { error?: { code?: unknown; type?: unknown } };
      const candidate = errorBody.error?.code ?? errorBody.error?.type;
      if (typeof candidate === "string" && knownErrorCategories.has(candidate)) category = candidate;
    } catch { /* Error payloads are not guaranteed to be JSON. */ }
    const retryAfter = retryAfterMs(response.headers.get("retry-after"));
    input.onResponseMetadata?.({ status: response.status, latencyMs: Date.now() - startedAt, finishReason: "http_error", contentBlockTypes: [], validJson: false, contentCharacters: 0, errorCategory: category, retryAfterMs: retryAfter });
    throw new DahlProviderError(response.status, response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504, category, retryAfter);
  }
  const body = await response.json() as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }>; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown; cost_usd?: unknown } };
  const choice = body.choices?.[0];
  const content = choice?.message?.content;
  let validJson = false;
  if (typeof content === "string") { try { JSON.parse(content); validJson = true; } catch {} }
  input.onResponseMetadata?.({ status: response.status, latencyMs: Date.now() - startedAt, finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : "unknown", outputTokens: typeof body.usage?.completion_tokens === "number" ? body.usage.completion_tokens : undefined, contentBlockTypes: Array.isArray(content) ? content.map(block => typeof block === "object" && block !== null && "type" in block && typeof block.type === "string" ? block.type : "unknown") : [typeof content], validJson, contentCharacters: typeof content === "string" ? content.length : 0 });
  if (choice?.finish_reason !== "stop" || typeof choice.message?.content !== "string" || !choice.message.content.trim()) {
    const reason = choice?.finish_reason;
    const safeReason = reason === "length" || reason === "content_filter" || reason === "tool_calls" || reason === "stop" ? reason : "unknown";
    throw new DahlIncompleteResponseError(safeReason);
  }
  const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
  return { text: choice.message.content, usage: { inputTokens: number(body.usage?.prompt_tokens), outputTokens: number(body.usage?.completion_tokens), costUsd: number(body.usage?.cost_usd ?? body.usage?.cost) } };
}

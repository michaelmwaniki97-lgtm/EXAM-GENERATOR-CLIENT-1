import "server-only";
import { embeddingConfig } from "./embedding-config";


type EmbeddingResponse = { data?: { index: number; embedding: number[] }[] };

export async function embedTexts(input: string[], inputType: "passage" | "query"): Promise<number[][]> {
  const config = embeddingConfig();
  if (config.provider !== "local" && !config.apiKey) throw new Error("Textbook indexing is not configured.");
  const response = await fetch(`${config.baseURL}/embeddings`, {
    method: "POST",
    headers: { ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}), "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.model, input, input_type: inputType, encoding_format: "float", truncate: "NONE" }),
    signal: AbortSignal.timeout(config.timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("The embedding provider could not process this textbook.");
  const payload = await response.json() as EmbeddingResponse;
  const vectors = [...(payload.data ?? [])].sort((a, b) => a.index - b.index).map((item) => item.embedding);
  if (vectors.length !== input.length || vectors.some((vector) => vector.length !== config.dimensions || vector.some((value) => !Number.isFinite(value)))) {
    throw new Error("The embedding provider returned an unexpected vector shape.");
  }
  return vectors;
}

import type { AnthropicUsage, Message } from "./anthropic.ts";

const positive = (value: string | undefined, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

export type PaperBudgetConfig = {
  maxInputTokens: number;
  maxOutputTokens: number;
  maxEstimatedUsd: number;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  cacheWriteUsdPerMillion: number;
  cacheReadUsdPerMillion: number;
};

export function configuredPaperBudget(env: NodeJS.ProcessEnv = process.env): PaperBudgetConfig {
  const input = positive(env.AI_ANTHROPIC_INPUT_USD_PER_MTOK, 2);
  return {
    maxInputTokens: positive(env.AI_PAPER_MAX_INPUT_TOKENS, 120_000),
    maxOutputTokens: positive(env.AI_PAPER_MAX_OUTPUT_TOKENS, 30_000),
    maxEstimatedUsd: positive(env.AI_PAPER_MAX_ESTIMATED_USD, 1),
    inputUsdPerMillion: input,
    outputUsdPerMillion: positive(env.AI_ANTHROPIC_OUTPUT_USD_PER_MTOK, 10),
    cacheWriteUsdPerMillion: positive(env.AI_ANTHROPIC_CACHE_WRITE_USD_PER_MTOK, input * 1.25),
    cacheReadUsdPerMillion: positive(env.AI_ANTHROPIC_CACHE_READ_USD_PER_MTOK, input * .1),
  };
}

export function promptComponentEstimate(messages: Message[], schema: unknown) {
  const systemCharacters = messages.filter(message => message.role === "system").reduce((sum, message) => sum + (typeof message.content === "string" ? message.content.length : message.content.filter(block => block.type === "text").reduce((n, block) => n + block.text.length, 0)), 0);
  const userCharacters = messages.filter(message => message.role !== "system").reduce((sum, message) => sum + (typeof message.content === "string" ? message.content.length : message.content.filter(block => block.type === "text").reduce((n, block) => n + block.text.length, 0)), 0);
  const imageCount = messages.reduce((sum, message) => sum + (typeof message.content === "string" ? 0 : message.content.filter(block => block.type === "image").length), 0);
  const schemaCharacters = schema ? JSON.stringify(schema).length : 0;
  return { systemCharacters, userCharacters, schemaCharacters, imageCount, estimatedInputTokens: Math.ceil((systemCharacters + userCharacters + schemaCharacters) / 3.5) + imageCount * 1_600 };
}

export class PaperBudgetExceededError extends Error {
  constructor(readonly dimension: "input_tokens" | "output_tokens" | "estimated_usd") {
    super(`The paper's ${dimension.replaceAll("_", " ")} budget was reached before another provider request.`);
    this.name = "PaperBudgetExceededError";
  }
}

export class PaperBudget {
  readonly usage: Required<AnthropicUsage> = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  constructor(readonly config: PaperBudgetConfig) {}
  get totalInputTokens() { return this.usage.inputTokens + this.usage.cacheReadTokens + this.usage.cacheWriteTokens; }
  get estimatedUsd() {
    const u = this.usage;
    return (u.inputTokens * this.config.inputUsdPerMillion + u.outputTokens * this.config.outputUsdPerMillion + u.cacheWriteTokens * this.config.cacheWriteUsdPerMillion + u.cacheReadTokens * this.config.cacheReadUsdPerMillion) / 1_000_000;
  }
  assertCanRequest(estimatedInputTokens: number, maxOutputTokens: number) {
    if (this.totalInputTokens + estimatedInputTokens > this.config.maxInputTokens) throw new PaperBudgetExceededError("input_tokens");
    if (this.usage.outputTokens + maxOutputTokens > this.config.maxOutputTokens) throw new PaperBudgetExceededError("output_tokens");
    const worstCaseUsd = this.estimatedUsd + (estimatedInputTokens * Math.max(this.config.inputUsdPerMillion, this.config.cacheWriteUsdPerMillion) + maxOutputTokens * this.config.outputUsdPerMillion) / 1_000_000;
    if (worstCaseUsd > this.config.maxEstimatedUsd) throw new PaperBudgetExceededError("estimated_usd");
  }
  add(usage: AnthropicUsage) {
    for (const key of Object.keys(this.usage) as Array<keyof AnthropicUsage>) this.usage[key] += usage[key] ?? 0;
  }
}

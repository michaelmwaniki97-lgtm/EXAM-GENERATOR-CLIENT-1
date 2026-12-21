import assert from "node:assert/strict";
import test from "node:test";
import { PaperBudget, PaperBudgetExceededError, configuredPaperBudget, promptComponentEstimate } from "./paper-budget.ts";

test("paper budget counts cache usage and charges each category at its configured rate", () => {
  const budget = new PaperBudget({ maxInputTokens: 2_000, maxOutputTokens: 500, maxEstimatedUsd: 1, inputUsdPerMillion: 2, outputUsdPerMillion: 10, cacheWriteUsdPerMillion: 2.5, cacheReadUsdPerMillion: .2 });
  budget.add({ inputTokens: 100, outputTokens: 20, cacheReadTokens: 300, cacheWriteTokens: 200 });
  assert.equal(budget.totalInputTokens, 600);
  assert.equal(budget.estimatedUsd, (100 * 2 + 20 * 10 + 300 * .2 + 200 * 2.5) / 1_000_000);
  budget.assertCanRequest(100, 100);
  assert.throws(() => budget.assertCanRequest(1_401, 100), (error: unknown) => error instanceof PaperBudgetExceededError && error.dimension === "input_tokens");
  assert.throws(() => budget.assertCanRequest(100, 481), (error: unknown) => error instanceof PaperBudgetExceededError && error.dimension === "output_tokens");
});

test("estimated cost can stop a request before the provider is called", () => {
  const config = configuredPaperBudget({ AI_PAPER_MAX_ESTIMATED_USD: "0.0001" } as NodeJS.ProcessEnv);
  const budget = new PaperBudget(config);
  assert.throws(() => budget.assertCanRequest(1_000, 100), (error: unknown) => error instanceof PaperBudgetExceededError && error.dimension === "estimated_usd");
  const estimate = promptComponentEstimate([{ role: "system", content: "rules" }, { role: "user", content: "question", cacheable: true }], { type: "object" });
  assert.equal(estimate.systemCharacters, 5);
  assert.equal(estimate.userCharacters, 8);
  assert.ok(estimate.estimatedInputTokens > 0);
});

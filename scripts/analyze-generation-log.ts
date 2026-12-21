/** Summarize one recorded paper from local diagnostics; never emits prompt text. */
import { readFileSync } from "node:fs";

const [path, startedAt] = process.argv.slice(2);
if (!path || !startedAt) throw new Error("Usage: analyze-generation-log.ts <local-log> <generation_started ISO timestamp>");
type Event = { event: string; startedAt?: string; stage?: string; active?: { stage?: string; retryNumber?: number }; inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; textCharacterCount?: number; errorClassification?: string; failureReason?: string };
const events = readFileSync(path, "utf8").split(/\r?\n/).flatMap(line => {
  if (!line.includes("[Exam Generation] ")) return [];
  try { return [JSON.parse(line.slice(line.indexOf("[Exam Generation] ") + "[Exam Generation] ".length)) as Event]; }
  catch { return []; }
});
const first = events.findIndex(event => event.event === "generation_started" && event.startedAt === startedAt);
if (first < 0) throw new Error("Generation start not found in local diagnostics.");
const lastOffset = events.slice(first + 1).findIndex(event => event.event === "generation_completed" || event.event === "generation_failed");
if (lastOffset < 0) throw new Error("Generation terminal event not found.");
const run = events.slice(first, first + lastOffset + 2);
const stages = ["questions", "marking", "validation"].map(stage => {
  const usage = run.filter(event => event.event === "provider_usage" && event.stage === stage);
  const requests = run.filter(event => event.event === "provider_request_started" && event.active?.stage === stage);
  const sum = (key: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens" | "textCharacterCount", rows: Event[]) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
  return { stage, requests: requests.length, responsesWithUsage: usage.length, retries: requests.filter(event => (event.active?.retryNumber ?? 0) > 0).length, inputTokens: sum("inputTokens", usage), outputTokens: sum("outputTokens", usage), cacheReadTokens: sum("cacheReadTokens", usage), cacheWriteTokens: sum("cacheWriteTokens", usage), totalPromptTextCharacters: sum("textCharacterCount", requests) };
});
const terminal = run.at(-1)!;
console.log(JSON.stringify({ startedAt, outcome: terminal.event, errorClassification: terminal.errorClassification, failureReason: terminal.failureReason, stages, total: { requests: stages.reduce((n, row) => n + row.requests, 0), inputTokens: stages.reduce((n, row) => n + row.inputTokens, 0), outputTokens: stages.reduce((n, row) => n + row.outputTokens, 0) } }, null, 2));

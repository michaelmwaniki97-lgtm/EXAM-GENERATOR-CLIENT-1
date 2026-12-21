import { AnthropicProviderError } from "./anthropic.ts";

export function anthropicFailureMessage(error: unknown): string | null {
  if (!(error instanceof AnthropicProviderError)) return null;
  if (error.billingFailure) return "Anthropic credits are exhausted. No exam draft was saved. Add credits before generating again.";
  if (error.status === 429) return "Anthropic is rate limiting requests. No exam draft was saved. Wait a few minutes, then try again with the confirmed source.";
  if (error.status === 408 || error.status === 504) return "Anthropic timed out. No exam draft was saved. Try again with the confirmed source when the provider is responsive.";
  if (error.status >= 500) return "Anthropic is temporarily unavailable. No exam draft was saved. Try again when the provider recovers.";
  return "Anthropic rejected the generation request. No exam draft was saved. Review the selected source and assessment settings before retrying.";
}

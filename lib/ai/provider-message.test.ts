import assert from "node:assert/strict";
import test from "node:test";
import { AnthropicProviderError } from "./anthropic.ts";
import { anthropicFailureMessage } from "./provider-message.ts";

test("provider failures are actionable and never claim a saved exam", () => {
  assert.match(anthropicFailureMessage(new AnthropicProviderError({ status: 400, errorType: "billing_error" }))!, /credits are exhausted.*No exam draft was saved/);
  assert.match(anthropicFailureMessage(new AnthropicProviderError({ status: 429, errorType: "rate_limit_error" }))!, /rate limiting.*No exam draft was saved/);
  assert.match(anthropicFailureMessage(new AnthropicProviderError({ status: 408, errorType: "timeout_error" }))!, /timed out.*No exam draft was saved/);
  assert.match(anthropicFailureMessage(new AnthropicProviderError({ status: 529, errorType: "overloaded_error" }))!, /temporarily unavailable.*No exam draft was saved/);
  assert.equal(anthropicFailureMessage(new Error("unrelated")), null);
});

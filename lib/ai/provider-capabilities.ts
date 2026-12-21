import "server-only";
import { AI_CONFIG } from "./config.ts";

/** Image input is opt-in: model capability must be explicitly configured, never assumed from a provider name. */
export function providerCapabilities() {
  return { text: true, imageInput: AI_CONFIG.provider === "anthropic" && process.env.AI_ENABLE_IMAGE_INPUT === "true" && process.env.ANTHROPIC_IMAGE_MODEL === AI_CONFIG.model } as const;
}

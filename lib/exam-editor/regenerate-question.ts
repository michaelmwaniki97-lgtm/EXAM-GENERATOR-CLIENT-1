import { completeAnthropic } from "../ai/anthropic";
import { completeDahl } from "../ai/dahl";
import "server-only";
import { aiClient } from "@/lib/ai/client";
import { AI_CONFIG } from "@/lib/ai/config";
import { regenerateSlotWithCompletion, type RegenerationParams } from "./regeneration-core";
import { AI_ABUSE_LIMITS, regenerationRequestTimeoutMs } from "../ai/abuse-controls-core";
import { prepareMultimodalVisualEvidence, prepareScanMultimodalVisualEvidence } from "../ai/multimodal-evidence";

export class RegenerationDeadlineError extends Error {
  constructor() { super("Question regeneration reached its execution limit. Please try again."); this.name = "RegenerationDeadlineError"; }
}

export async function regenerateQuestion(params: RegenerationParams) {
  if (!AI_CONFIG.apiKey) throw new Error(`${AI_CONFIG.apiKeyEnv} is not set for AI_PROVIDER=${AI_CONFIG.provider}. Add it to .env.local to enable question regeneration.`);
  const deadline = Date.now() + AI_ABUSE_LIMITS.regenerationBudgetMs;
  const slot = params.blueprint.questionSlots.find(item => item.id === params.slotId);
  const assignedCropId = params.grounding?.sectionAssignments?.find(item => item.sectionId === slot?.sectionId)?.questionCrops?.find(item => item.slotId === params.slotId)?.cropId;
  const scan = params.grounding?.sources.find(source => source.kind === "teacher_scan");
  const multimodalVisualEvidence = [
    ...await prepareMultimodalVisualEvidence(params.textbookContext?.visuals),
    ...(scan && assignedCropId ? await prepareScanMultimodalVisualEvidence({ sessionId: scan.documentId, revision: scan.revision!, visuals: params.grounding?.teacherScanVisualEvidence ?? [], selectedCropIds: [assignedCropId] }) : []),
  ];
  params = { ...params, ...(multimodalVisualEvidence.length ? { multimodalVisualEvidence } : {}) };
  return regenerateSlotWithCompletion(params, async (messages) => {
    let timeoutMs: number;
    try { timeoutMs = regenerationRequestTimeoutMs(Date.now(), deadline); }
    catch { throw new RegenerationDeadlineError(); }
    const signal = AbortSignal.timeout(timeoutMs);
    let completion;
    try {
      if (AI_CONFIG.provider === "anthropic") return await completeAnthropic({ apiKey: AI_CONFIG.apiKey!, model: AI_CONFIG.model, messages, signal });
      if (AI_CONFIG.provider === "dahl") return (await completeDahl({ apiKey: AI_CONFIG.apiKey!, baseURL: AI_CONFIG.baseURL, model: AI_CONFIG.model, messages, signal, maxTokens: 4096 })).text;
      completion = await aiClient.chat.completions.create({ model: AI_CONFIG.model, temperature: 0.3, max_tokens: 4096, messages: messages.map(message => ({ ...message, content: typeof message.content === "string" ? message.content : message.content.filter((block): block is { type: "text"; text: string } => block.type === "text").map(block => block.text).join("\n") })) }, { signal });
    } catch (error) {
      if (signal.aborted) throw new RegenerationDeadlineError();
      throw error;
    }
    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error("The AI returned an empty response. Please try again.");
    return raw;
  });
}

import { AnthropicIncompleteResponseError, AnthropicProviderError, completeAnthropicWithDetails, type AnthropicUsage, type Message } from "./anthropic";
import { completeDahl, DahlProviderError } from "./dahl";
import { composeKenyanAssessmentStyle, stylePrompt } from "../assessment-style/profiles";
import { prepareMultimodalVisualEvidence, prepareScanMultimodalVisualEvidence } from "./multimodal-evidence";
import { PaperBudget, PaperBudgetExceededError, configuredPaperBudget, promptComponentEstimate } from "./paper-budget";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import "server-only";
import { aiClient } from "./client";
import { AI_CONFIG } from "./config";
import { saveDevelopmentFailureSnapshot, saveDevelopmentRejectedMarkingSnapshot, saveDevelopmentRejectedVisualSnapshot } from "./development-failure-snapshot";
import { classifyFinalValidation, countQuestionBatches, describeGroundingProvenanceViolations, describeStructuralViolations, generateMarkingContentWithCompletion, generateQuestionContentWithCompletion, safeMarkingFailureReason, safeQuestionFailureReason, type ExamQuestion, type ExamSection, type GenerateExamCoreParams, type GeneratedExam, type MarkAllocation, type MarkingSchemeEntry, type StagedGenerationTelemetry, type TopicInput, type StructuredResponseFormat } from "./generation-core";
import { describeDeterministicQualityViolations, describeExplicitGroundingRejections, describeSemanticViolations } from "./semantic-quality";
import { describeUnusableMarkingEntries, repairStagedExamWithCompletion } from "./final-repair";
import { describeSectionSourceViolations } from "../grounding/section-sufficiency";
import { assessPaperWithoutMarking } from "./paper-only";
import { generationPlanHash, loadGenerationCheckpoint, saveGenerationBatch, setGenerationStage } from "./generation-checkpoint";
import type { GroundingEvidence } from "../grounding/core";

export type { ExamQuestion, ExamSection, GeneratedExam, MarkAllocation, MarkingSchemeEntry, TopicInput };
export type GenerateExamParams = GenerateExamCoreParams & { candidateOnly?: boolean; preservedSections?: ExamSection[]; retainedMarkingEntries?: MarkingSchemeEntry[]; checkpoint?: { teacherId: string; reservationId: string; requestId: string } };
export type ExamGenerationOutcome = GeneratedExam & { markingStatus?: "needs_attention"; questionIssues?: string[]; markingFailureReason?: string; retainedMarkingEntries?: MarkingSchemeEntry[] };
export { assessPaperWithoutMarking } from "./paper-only";
export class AiProviderTimeoutError extends Error { constructor() { super("The AI provider timed out. Please try again."); this.name = "AiProviderTimeoutError"; } }
export class GenerationDeadlineError extends Error { constructor() { super("Exam generation reached its execution window. Retry to continue any saved question batches."); this.name = "GenerationDeadlineError"; } }
export class FinalExamValidationError extends Error {
  readonly diagnostics: import("./generation-core").FinalValidationDiagnostics;
  readonly affectedQuestionNumbers: number[];
  readonly providerInterrupted: boolean;
  constructor(diagnostics: import("./generation-core").FinalValidationDiagnostics, affectedQuestionNumbers: number[] = [], providerInterrupted = false) { super("The generated exam did not pass final validation."); this.name = "FinalExamValidationError"; this.diagnostics = diagnostics; this.affectedQuestionNumbers = affectedQuestionNumbers; this.providerInterrupted = providerInterrupted; }
}
export function validateFinalStagedExam(exam: GeneratedExam, blueprint: GenerateExamParams["blueprint"], textbookContext?: GenerateExamParams["textbookContext"], grounding?: GroundingEvidence): void {
  // FINAL RELIABILITY POLICY:
  // Hard-fail only when the assembled exam is structurally unsafe or inconsistent.
  // Semantic quality heuristics are advisory because they must not discard an
  // otherwise complete exam after generation has already succeeded.
  const structuralViolations = [...describeStructuralViolations(exam, blueprint), ...describeUnusableMarkingEntries(exam), ...describeDeterministicQualityViolations(exam)];
  const semanticWarnings = describeSemanticViolations(exam);
  const groundingViolations = [
    ...describeGroundingProvenanceViolations(exam, textbookContext),
    ...describeExplicitGroundingRejections(exam),
    ...describeSectionSourceViolations(exam, grounding),
  ];

  if (semanticWarnings.length && process.env.NODE_ENV === "development") {
    console.warn(
      "[Exam Final Validation Warning]",
      JSON.stringify({
        warningCount: semanticWarnings.length,
        warnings: semanticWarnings,
      })
    );
  }

  if (structuralViolations.length || groundingViolations.length) {
    const violations = [...structuralViolations, ...groundingViolations];
    throw new FinalExamValidationError(
      classifyFinalValidation(
        exam,
        blueprint,
        structuralViolations,
        groundingViolations
      ),
      blueprint.questionSlots.flatMap((slot, index) => violations.some(violation => violation.includes(slot.id)) ? [index + 1] : []),
    );
  }
}
type ActiveGenerationWork = { stage: "questions"; batchIndex: number; retryNumber: number } | { stage: "marking"; entryIndex: number; slotId: string; retryNumber: number } | { stage: "validation" };
const generationStage = (active: ActiveGenerationWork): ActiveGenerationWork["stage"] => active.stage;
function safeTransportFailure(error: unknown): Record<string, unknown> {
  const chain: Array<Record<string, unknown>> = [];
  let current: unknown = error;

  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    const candidate = current as Error & {
      code?: unknown;
      syscall?: unknown;
      hostname?: unknown;
      port?: unknown;
    };
    chain.push({
      name: candidate.name,
      message: candidate.message.replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 240),
      ...(typeof candidate.code === "string" ? { code: candidate.code } : {}),
      ...(typeof candidate.syscall === "string" ? { syscall: candidate.syscall } : {}),
      ...(typeof candidate.hostname === "string" ? { hostname: candidate.hostname } : {}),
      ...(typeof candidate.port === "number" ? { port: candidate.port } : {}),
    });
    current = candidate.cause;
  }

  return { errorChain: chain };
}
function safeErrorClassification(error: unknown): string {
  if (error instanceof Error && error.cause) return safeErrorClassification(error.cause);
  if (error instanceof PaperBudgetExceededError) return `paper_budget_${error.dimension}`;
  if (error instanceof AnthropicProviderError && error.billingFailure) return "provider_insufficient_credits";
  if (error instanceof GenerationDeadlineError) return "generation_deadline";
  if (error instanceof AiProviderTimeoutError) return "provider_timeout";
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
  if (status === 429) return "provider_rate_limit";
  if (status >= 500) return "provider_server_error";
  if (status >= 400) return "provider_request_error";
  return error instanceof SyntaxError ? "response_json_error" : "generation_error";
}
export async function generateExam(params: GenerateExamParams): Promise<ExamGenerationOutcome> {
  if (!AI_CONFIG.apiKey) throw new Error(`${AI_CONFIG.apiKeyEnv} is not set for AI_PROVIDER=${AI_CONFIG.provider}. Add it to .env.local to enable exam generation.`);
  const checkpoint = params.checkpoint;
  const planHash = checkpoint ? generationPlanHash(params) : null;
  const acceptedContent = checkpoint && planHash ? await loadGenerationCheckpoint({ ...checkpoint, planHash, totalSlots: params.blueprint.questionSlots.length }) : undefined;
  const generationStartedAt = Date.now();
  const deadline = generationStartedAt + AI_CONFIG.generationBudgetMs;
  let active: ActiveGenerationWork = { stage: "questions", batchIndex: 1, retryNumber: 0 };
  let terminalProviderClassification: string | undefined;
  const paperBudget = new PaperBudget(configuredPaperBudget());
  const usageTotals = paperBudget.usage;
  const stageUsage: Record<ActiveGenerationWork["stage"], Required<AnthropicUsage>> = {
    questions: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    marking: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    validation: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  };
  let dahlCostUsd = 0;
  const acceptedMarkingEntries = new Map<string, MarkingSchemeEntry>((params.retainedMarkingEntries ?? []).filter(entry => typeof entry.slotId === "string").map(entry => [entry.slotId!, entry]));
  const addUsage = (usage: AnthropicUsage) => { paperBudget.add(usage); for (const key of Object.keys(stageUsage[active.stage]) as Array<keyof AnthropicUsage>) stageUsage[active.stage][key] += usage[key] ?? 0; };
  const log = (event: string, details: Record<string, unknown>) => {
    const entry = { event, ...details };
    const line = `[Exam Generation] ${JSON.stringify(entry)}`;
    console.info(line);
    if (process.env.NODE_ENV === "development") {
      try {
        appendFileSync(
          join(process.cwd(), ".client1-generation-diagnostics.log"),
          `${new Date().toISOString()} ${line}\n`,
          "utf8"
        );
      } catch {
        // Diagnostics must never interfere with the teacher's generation request.
      }
    }
  };
  const timing = (startedAt: number, completedAt: number) => ({ startedAt: new Date(startedAt).toISOString(), completedAt: new Date(completedAt).toISOString(), elapsedMs: completedAt - startedAt });
  const telemetry: StagedGenerationTelemetry = {
    markingEntryAccepted: (entry) => { if (entry.slotId) acceptedMarkingEntries.set(entry.slotId, entry); },
    promptComponents: (event) => log("prompt_component_sizes", event),
    questionAttemptStarted: ({ batchIndex, slotCount, retryNumber, startedAt }) => { active = { stage: "questions", batchIndex, retryNumber }; log("question_batch_started", { batchIndex, slotCount, retryNumber, startedAt: new Date(startedAt).toISOString() }); },
    questionAttemptCompleted: ({ batchIndex, slotCount, retryNumber, startedAt, completedAt, outcome, reason, retainedBatchCount }) => log("question_batch_completed", { batchIndex, slotCount, retryNumber, outcome, reason, retainedBatchCount, ...timing(startedAt, completedAt) }),
    questionVisualRejected: async (event) => { await saveDevelopmentRejectedVisualSnapshot(event); },
    markingRejected: async (event) => { await saveDevelopmentRejectedMarkingSnapshot(event); },
    markingAttemptStarted: ({ entryIndex, slotId, retryNumber, startedAt }) => { active = { stage: "marking", entryIndex, slotId, retryNumber }; log("marking_entry_started", { entryIndex, slotId, retryNumber, startedAt: new Date(startedAt).toISOString() }); },
    markingAttemptCompleted: ({ entryIndex, slotId, retryNumber, startedAt, completedAt, outcome, reason }) => log("marking_entry_completed", { entryIndex, slotId, retryNumber, outcome, reason, ...timing(startedAt, completedAt) }),
  };
  log("generation_started", { provider: AI_CONFIG.provider, model: AI_CONFIG.model, totalQuestionSlots: params.blueprint.questionSlots.length, totalMarks: params.blueprint.totalMarks, totalQuestionBatches: Math.ceil(params.blueprint.questionSlots.length / 2), startedAt: new Date(generationStartedAt).toISOString() });
  const complete = async (messages: Message[], responseFormat?: StructuredResponseFormat) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      terminalProviderClassification = "generation_deadline";
      log("generation_deadline_reached", { condition: "before_provider_request", remainingDeadlineMs: remaining, active });
      throw new GenerationDeadlineError();
    }
    let completion;
    for (let attempt = 0; ; attempt++) {
    const attemptRemaining = deadline - Date.now();
    if (attemptRemaining <= 0) throw new GenerationDeadlineError();
    const signal = AbortSignal.timeout(Math.min(AI_CONFIG.providerTimeoutMs, attemptRemaining));
    try {
      const blocks = messages.flatMap((message) =>
        typeof message.content === "string" ? [] : message.content
      );
      log("provider_request_started", {
        provider: AI_CONFIG.provider,
        model: AI_CONFIG.model,
        active,
        messageCount: messages.length,
        imageBlockCount: blocks.filter((block) => block.type === "image").length,
        textCharacterCount: messages.reduce(
          (count, message) =>
            count + (typeof message.content === "string"
              ? message.content.length
              : message.content
                  .filter((block): block is { type: "text"; text: string } => block.type === "text")
                  .reduce((sum, block) => sum + block.text.length, 0)),
          0
        ),
      });
      if (AI_CONFIG.provider === "anthropic") {
        const maxTokens = active.stage === "questions" ? 8192 : active.stage === "marking" ? 4096 : 8192;
        try {
          const components = promptComponentEstimate(messages, responseFormat);
          log("prompt_components", { stage: active.stage, active, ...components, retryNumber: attempt });
          paperBudget.assertCanRequest(components.estimatedInputTokens, maxTokens);
          const result = await completeAnthropicWithDetails({ apiKey: AI_CONFIG.apiKey!, model: AI_CONFIG.model, messages, signal, responseFormat, maxTokens });
          addUsage(result.usage);
          log("provider_response_received", {
            provider: "anthropic",
            model: AI_CONFIG.model,
            active,
            stopReason: result.stopReason,
          });
          log("provider_usage", { provider: "anthropic", model: AI_CONFIG.model, stage: active.stage, ...(active.stage === "questions" ? { batchIndex: active.batchIndex, attempt: active.retryNumber } : active.stage === "marking" ? { entryIndex: active.entryIndex, slotId: active.slotId, attempt: active.retryNumber } : {}), inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, cacheReadTokens: result.usage.cacheReadTokens, cacheWriteTokens: result.usage.cacheWriteTokens, completionStatus: result.stopReason, maxTokens });
          return result.text;
        } catch (error) {
          if (error instanceof AnthropicIncompleteResponseError) {
            addUsage(error.usage);
            log("provider_usage", { provider: "anthropic", model: AI_CONFIG.model, stage: active.stage, ...(active.stage === "questions" ? { batchIndex: active.batchIndex, attempt: active.retryNumber } : active.stage === "marking" ? { entryIndex: active.entryIndex, slotId: active.slotId, attempt: active.retryNumber } : {}), inputTokens: error.usage.inputTokens, outputTokens: error.usage.outputTokens, cacheReadTokens: error.usage.cacheReadTokens, cacheWriteTokens: error.usage.cacheWriteTokens, completionStatus: error.stopReason ?? "incomplete", maxTokens });
          }
          throw error;
        }
      }
      if (AI_CONFIG.provider === "dahl") {
        const result = await completeDahl({ apiKey: AI_CONFIG.apiKey!, baseURL: AI_CONFIG.baseURL, model: AI_CONFIG.model, messages, signal, responseFormat, maxTokens: active.stage === "marking" ? 2048 : 8192, onResponseMetadata: metadata => log("provider_response_metadata", { provider: "dahl", model: AI_CONFIG.model, active, ...metadata }) });
        addUsage(result.usage);
        dahlCostUsd += result.usage.costUsd ?? 0;
        log("provider_usage", { provider: "dahl", model: AI_CONFIG.model, stage: active.stage, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, costUsd: result.usage.costUsd });
        return result.text;
      }
      completion = await aiClient.chat.completions.create({
        model: AI_CONFIG.model,
        temperature: 0.3,
        max_tokens: AI_CONFIG.provider === "groq" ? 2048 : 8192,
        // NVIDIA NIM supports the OpenAI-compatible JSON-object response
        // contract. Enforcing it here keeps the parser from receiving
        // malformed prose or partially escaped JSON from the model.
        response_format: responseFormat ?? (AI_CONFIG.provider === "groq" || AI_CONFIG.provider === "openai"
          ? { type: "json_schema", json_schema: { name: "generation_payload", strict: true, schema: { type: "object", additionalProperties: true } } }
          : { type: "json_object" }),
        ...(AI_CONFIG.provider === "groq" ? { reasoning_effort: "low" as const } : {}),
        messages: messages.map(message => ({ role: message.role, content: typeof message.content === "string" ? message.content : message.content.filter((block): block is { type: "text"; text: string } => block.type === "text").map(block => block.text).join("\n") })),
      }, { signal });
    }
    catch (error) {
      log("provider_request_failed", {
        provider: AI_CONFIG.provider,
        model: AI_CONFIG.model,
        active,
        ...safeTransportFailure(error),
      });
      if (signal.aborted) {
        const overallDeadlineExpiredFirst = attemptRemaining <= AI_CONFIG.providerTimeoutMs;
        terminalProviderClassification = overallDeadlineExpiredFirst ? "generation_deadline" : "provider_timeout";
        log(overallDeadlineExpiredFirst ? "generation_deadline_reached" : "provider_timeout", { condition: overallDeadlineExpiredFirst ? "provider_request_aborted_at_overall_deadline" : "provider_request_timeout", requestStartRemainingDeadlineMs: attemptRemaining, remainingDeadlineMs: deadline - Date.now(), active });
        throw overallDeadlineExpiredFirst ? new GenerationDeadlineError() : new AiProviderTimeoutError();
      }
      const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
      if (error instanceof DahlProviderError && error.retryable && attempt < 2) {
        const waitMs = error.retryAfterMs ?? 1000 * (attempt + 1);
        const remainingAfterError = deadline - Date.now();
        log("provider_capacity_wait", { status: error.status, errorCategory: error.category, retryAfterMs: error.retryAfterMs, calculatedRetryWaitMs: waitMs, remainingDeadlineMs: remainingAfterError, active });
        if (waitMs < remainingAfterError - 1000) { await new Promise(resolve => setTimeout(resolve, waitMs)); continue; }
      }
      if (AI_CONFIG.provider === "groq" && status === 429 && attempt < 2) {
        const headers = typeof error === "object" && error !== null && "headers" in error ? error.headers as { get?: (name: string) => string | null } : undefined;
        const retryAfter = headers?.get?.("retry-after") ?? headers?.get?.("x-ratelimit-reset-requests") ?? "1";
        const seconds = Number(retryAfter);
        const waitMs = Math.max(1000, (Number.isFinite(seconds) ? seconds * 1000 : 1000) + 250);
        log("provider_rate_limit", { status: 429, retryNumber: attempt + 1, calculatedRetryWaitMs: waitMs, remainingDeadlineMs: deadline - Date.now(), active });
        if (waitMs >= remaining) {
          terminalProviderClassification = "generation_deadline";
          log("generation_deadline_reached", { condition: "rate_limit_wait_exceeds_remaining_deadline", calculatedRetryWaitMs: waitMs, requestStartRemainingDeadlineMs: remaining, remainingDeadlineMs: deadline - Date.now(), active });
          throw new GenerationDeadlineError();
        }
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      throw error;
    }
    break;
    }
    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error("The AI returned an empty response. Please try again.");
    return raw;
  };
  try {
    log("multimodal_evidence_started", {
      retrievedVisualCount: params.textbookContext?.visuals?.length ?? 0,
    });
    const scanSource = params.grounding?.sources.find(source => source.kind === "teacher_scan");
    const assignedCropIds = [...new Set(params.grounding?.sectionAssignments?.flatMap(section => section.cropIds ?? []) ?? [])];
    const multimodalVisualEvidence = [
      ...await prepareMultimodalVisualEvidence(params.textbookContext?.visuals),
      ...(scanSource && assignedCropIds.length ? await prepareScanMultimodalVisualEvidence({ sessionId: scanSource.documentId, revision: scanSource.revision!, visuals: params.grounding?.teacherScanVisualEvidence ?? [], selectedCropIds: assignedCropIds }) : []),
    ];
    log("multimodal_evidence_completed", {
      imageCount: multimodalVisualEvidence.length,
      totalImageBytes: multimodalVisualEvidence.reduce(
        (total, item) => total + Buffer.byteLength(item.base64, "base64"),
        0
      ),
    });
    params = { ...params, ...(multimodalVisualEvidence.length ? { multimodalVisualEvidence } : {}) };
    let sections;
    try { sections = params.preservedSections ?? await generateQuestionContentWithCompletion({
      ...params,
      acceptedContent,
      onBatchAccepted: checkpoint && planHash ? async ({ batchIndex, content }) => saveGenerationBatch({
        ...checkpoint, planHash, totalSlots: params.blueprint.questionSlots.length,
        batchIndex, totalBatches: countQuestionBatches(params.blueprint, params.grounding), content,
      }) : undefined,
    }, complete, telemetry); }
    catch (error) { throw new Error(`Question-generation stage failed: ${error instanceof Error ? error.message : "unknown error"}`, { cause: error }); }
    if (checkpoint) await setGenerationStage({ ...checkpoint, stage: "validating_questions" });
    const paper: GeneratedExam = { instructions: params.blueprint.assessmentProfile?.generalInstructions.join("\n") ?? "Answer all questions.", sections, marking_scheme: [] };
    const paperAssessment = assessPaperWithoutMarking(paper, params);
    if (paperAssessment.hard.length) throw new Error(`Question-generation stage failed validation: ${paperAssessment.hard.join("; ")}`);
    if (params.candidateOnly) return { ...paper, markingStatus: "needs_attention", markingFailureReason: "not_started", questionIssues: paperAssessment.questionIssues, retainedMarkingEntries: [] };
    if (checkpoint) await setGenerationStage({ ...checkpoint, stage: "preparing_marking" });
    let marking;
    try {
      const unresolved = params.blueprint.questionSlots.map(slot => slot.id).filter(id => !acceptedMarkingEntries.has(id));
      const completed = unresolved.length ? await generateMarkingContentWithCompletion(
        {
          blueprint: params.blueprint,
          questions: sections,
          grounding: params.grounding,
          multimodalVisualEvidence: params.multimodalVisualEvidence,
          ...(params.preservedSections ? { targetSlotIds: unresolved, maxAttempts: 1 as const } : {}),
          style: [
            stylePrompt(
              composeKenyanAssessmentStyle(params),
            ),
            params.markingStyleEvidence,
          ]
            .filter(
              (value): value is string =>
                Boolean(value),
            )
            .join("\n"),
        },
        complete,
        telemetry,
      ) : [];
      marking = params.blueprint.questionSlots.map(slot => acceptedMarkingEntries.get(slot.id) ?? completed.find(entry => entry.slotId === slot.id)!);
    }
    catch (error) {
      const reason = safeMarkingFailureReason(error);
      log("marking_needs_attention", { reason, questionIssues: paperAssessment.questionIssues });
      return { ...paper, markingStatus: "needs_attention", markingFailureReason: reason, questionIssues: paperAssessment.questionIssues, retainedMarkingEntries: [...acceptedMarkingEntries.values()] };
    }
    active = { stage: "validation" };
    let exam: GeneratedExam = { instructions: params.blueprint.assessmentProfile?.generalInstructions.join("\n") ?? "Answer all questions.", sections, marking_scheme: marking };
    let repairInterruption: string | undefined;
    const initialStructural = [...describeStructuralViolations(exam, params.blueprint), ...describeUnusableMarkingEntries(exam)];
    const initialGrounding = [...describeGroundingProvenanceViolations(exam, params.textbookContext), ...describeExplicitGroundingRejections(exam), ...describeSectionSourceViolations(exam, params.grounding)];
    if (initialStructural.length || initialGrounding.length) {
      log("final_repair_evaluated", { categories: classifyFinalValidation(exam, params.blueprint, initialStructural, initialGrounding).categories });
      try {
        const repaired = await repairStagedExamWithCompletion(exam, params, complete, telemetry);
        exam = repaired.exam;
        repairInterruption = repaired.interruptedReason;
        log("final_repair_completed", { repairedSlots: repaired.repairedSlots, providerCalls: repaired.providerCalls, interruption: repairInterruption, remainingDeadlineMs: deadline - Date.now() });
      } catch (error) {
        log("final_repair_failed", { reason: error instanceof Error ? safeMarkingFailureReason(error) : "unknown", remainingDeadlineMs: deadline - Date.now() });
      }
    }
    active = { stage: "validation" };
    try { validateFinalStagedExam(exam, params.blueprint, params.textbookContext, params.grounding); }
    catch (error) {
      if (!(error instanceof FinalExamValidationError)) throw error;
      const paperCheck = assessPaperWithoutMarking(exam, params);
      if (!paperCheck.hard.length) {
        log("marking_needs_attention", { reason: "final_marking_validation", questionIssues: paperCheck.questionIssues });
        return { ...exam, marking_scheme: [], markingStatus: "needs_attention", markingFailureReason: "final_marking_validation", questionIssues: paperCheck.questionIssues };
      }
      const snapshot = await saveDevelopmentFailureSnapshot(exam, params.blueprint, error.diagnostics, params.textbookContext);
      log("final_validation_failed", { ...error.diagnostics, developmentSnapshot: snapshot });
      throw repairInterruption === "provider_transport_failure" ? new FinalExamValidationError(error.diagnostics, error.affectedQuestionNumbers, true) : error;
    }
    const completedAt = Date.now();
    log("generation_completed", { outcome: "success", totalElapsedMs: completedAt - generationStartedAt, remainingDeadlineMs: deadline - completedAt, active, anthropicUsage: AI_CONFIG.provider === "anthropic" ? usageTotals : undefined, anthropicStageUsage: AI_CONFIG.provider === "anthropic" ? stageUsage : undefined, dahlUsage: AI_CONFIG.provider === "dahl" ? usageTotals : undefined, dahlCostUsd: AI_CONFIG.provider === "dahl" ? dahlCostUsd : undefined, estimatedUsd: AI_CONFIG.provider === "anthropic" ? paperBudget.estimatedUsd : undefined, paperBudget: AI_CONFIG.provider === "anthropic" ? paperBudget.config : undefined });
    return exam;
  } catch (error) {
    const failedAt = Date.now();
    const cause = error instanceof Error && error.cause ? error.cause : error;
    log("generation_failed", { outcome: "failure", totalElapsedMs: failedAt - generationStartedAt, remainingDeadlineMs: deadline - failedAt, active, errorClassification: terminalProviderClassification ?? safeErrorClassification(cause), failureReason: cause instanceof FinalExamValidationError ? "final_deterministic_validation" : generationStage(active) === "questions" ? safeQuestionFailureReason(cause) : generationStage(active) === "marking" ? safeMarkingFailureReason(cause) : cause instanceof AnthropicIncompleteResponseError ? "provider_incomplete_or_refusal" : "generation_stage_failure", finalValidation: cause instanceof FinalExamValidationError ? cause.diagnostics : undefined, anthropicUsage: AI_CONFIG.provider === "anthropic" ? usageTotals : undefined, anthropicStageUsage: AI_CONFIG.provider === "anthropic" ? stageUsage : undefined, estimatedUsd: AI_CONFIG.provider === "anthropic" ? paperBudget.estimatedUsd : undefined, paperBudget: AI_CONFIG.provider === "anthropic" ? paperBudget.config : undefined });
    throw error;
  }
}

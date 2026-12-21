/** Offline prompt benchmark. No network or provider credentials are used. */
import { GROUNDING_RULES, groundingPrompt, type GroundingEvidence } from "../lib/grounding/core.ts";
import { assembleServerQuestions, generateMarkingContentWithCompletion, generateQuestionContentWithCompletion, type StructuredResponseFormat } from "../lib/ai/generation-core.ts";
import { promptComponentEstimate } from "../lib/ai/paper-budget.ts";
import type { Message } from "../lib/ai/anthropic.ts";
import type { ExamBlueprint } from "../lib/blueprint/types.ts";

const ids = Array.from({ length: 10 }, (_, index) => `slot-${index + 1}`);
const topicIds = ["similarity", "reflection", "rotation", "trigonometry"];
const names = ["scale factor", "reflection", "rotation", "sine", "congruence", "tangent", "area scale", "coordinates", "clockwise turn", "complementary angles"];
const contexts = ["garden blueprint length enlargement", "mirror line horizontal vertex position", "turning a wheel anticlockwise origin", "right triangle opposite hypotenuse ratio", "matching polygons side angle equality", "ladder height ground distance", "enlarged rectangle surface measure", "Cartesian ordered pair plotting", "compass direction clockwise mapping", "acute angle complementary identity"];
const topics = ids.map((_, index) => topicIds[index % topicIds.length]);
const blueprint = {
  blueprintVersion: 1, totalMarks: 10, durationMinutes: 15,
  sections: [{ id: "mcq", label: "School MCQ", slotIds: ids }],
  topicAllocations: topicIds.map(id => ({ curriculumId: id, parentId: "geometry", parentName: "Geometry", displayName: id })),
  questionSlots: ids.map((id, index) => ({ id, sectionId: "mcq", targetMarks: 1, questionFamily: "objective", questionFamilyLabel: "Objective", curriculumTargetIds: [topics[index]], cognitiveDemand: "APPLICATION", constraints: ["KEEP_WITHIN_COMPONENT_PROFILE"], allowedMarkingModels: ["point_based"] })),
} as unknown as ExamBlueprint;
const evidence = Array.from({ length: 11 }, (_, index) => ({ chunkId: `chunk-${index}`, documentId: "book-document", topicId: topicIds[index % 4], pageStart: index + 1, pageEnd: index + 1, text: `${topicIds[index % 4]} reviewed textbook explanation. ` + "Use the stated mathematical relation and preserve units. ".repeat(25) }));
const grounding: GroundingEvidence = { version: 1, textbookId: "book", scope: { topicIds, description: "Reviewed geometry topics", exclusions: "No unsupported constructions", confirmed: true }, sources: [{ kind: "textbook", documentId: "book-document", revision: 1, sha256: "fixture", embeddingIdentity: "fixture", chunks: evidence.map(item => ({ id: item.chunkId, pageStart: item.pageStart, pageEnd: item.pageEnd, topicId: item.topicId })) }], textbookEvidence: evidence, noteEvidence: [] };
type Request = { messages: Message[]; schema?: StructuredResponseFormat };
async function main() {
const questionRequests: Request[] = [];
let questionBatch = 0;
await generateQuestionContentWithCompletion({ blueprint, topics: topicIds.map(name => ({ strandName: "Geometry", subStrandName: name, outcomes: [`Apply ${name}`], outcomeScope: "sub_strand" })), grounding, maxAttempts: 1 }, async (messages, schema) => {
  questionRequests.push({ messages, schema });
  const group = ids.slice(questionBatch * 2, questionBatch * 2 + 2);
  questionBatch++;
  return JSON.stringify({ questions: group.map(id => { const index = ids.indexOf(id); return { slotId: id, text: `Apply ${names[index]} to ${contexts[index]}. Which option is correct?`, topic: topics[index], options: ["incorrect", "correct", "other", "none"], parts: [], visual: null, selectedVisualId: null }; }) });
});
const sections = assembleServerQuestions(blueprint, Object.fromEntries(ids.map((id, index) => [id, { text: `Apply ${names[index]} to ${contexts[index]}. Which option is correct?`, topic: topics[index], options: ["incorrect", "correct", "other", "none"] }])));
const batchedRequests: Request[] = [];
await generateMarkingContentWithCompletion({ blueprint, questions: sections, grounding, maxAttempts: 1 }, async (messages, schema) => {
  batchedRequests.push({ messages, schema });
  const group = ids.slice((batchedRequests.length - 1) * 5, batchedRequests.length * 5);
  return JSON.stringify({ entries: group.map(slotId => ({ slotId, correctOptionIndex: 1, explanation: "The stated relation gives the selected result." })) });
});
const individualRequests: Request[] = [];
for (const id of ids) {
  await generateMarkingContentWithCompletion({ blueprint, questions: sections, grounding, targetSlotIds: [id], maxAttempts: 1 }, async (messages, schema) => {
    individualRequests.push({ messages, schema });
    return JSON.stringify({ answer: "correct", marking_notes: "The stated relation gives the selected result.", allocations: [{ label: "Select correct", marks: 1 }], correctOptionIndex: 1 });
  });
}
const full = groundingPrompt(grounding);
const modern = [...questionRequests, ...batchedRequests].reduce((sum, request) => sum + promptComponentEstimate(request.messages, request.schema).estimatedInputTokens, 0);
const legacy = [...questionRequests, ...individualRequests].reduce((sum, request) => {
  const system = request.messages.find(message => message.role === "system")!;
  const user = request.messages.findLast(message => message.role === "user")!;
  const oldMessages: Message[] = [{ role: "system", content: "Return JSON only. " + GROUNDING_RULES }, { role: "user", content: `${typeof user.content === "string" ? user.content : ""} ${GROUNDING_RULES}${full}` }];
  // Legacy repeated the full source and rules in user content for every call.
  void system;
  return sum + promptComponentEstimate(oldMessages, request.schema).estimatedInputTokens;
}, 0);
console.log(JSON.stringify({ fixture: "ten one-mark MCQs; eleven complete textbook chunks", baseline: { calls: questionRequests.length + individualRequests.length, estimatedInputTokens: legacy }, optimized: { calls: questionRequests.length + batchedRequests.length, estimatedInputTokens: modern }, estimatedReductionPercent: Number(((1 - modern / legacy) * 100).toFixed(1)), estimateMethod: "deterministic characters/3.5 plus structured schema; excludes provider-injected schema tokens and cache hits" }, null, 2));

}
main().catch(error => { console.error(error); process.exitCode = 1; });

// Test-only Node preload. The acceptance server must use the disposable database.
// This file never contacts an AI provider; unrecognized remote fetches fail closed.
if (process.env.CLIENT1_ACCEPTANCE_MODE !== "1" || process.env.AI_PROVIDER !== "anthropic" || process.env.ANTHROPIC_API_KEY !== "client1-local-mock-only") {
  throw new Error("Client1 acceptance mock requires explicit mock-only provider settings.");
}
const database = new URL(process.env.DATABASE_URL ?? "postgres://invalid/invalid");
if (!database.pathname.endsWith("_test")) throw new Error("Client1 acceptance mock requires a disposable _test database.");

const originalFetch = globalThis.fetch;
const failureMode = process.env.CLIENT1_ACCEPTANCE_FAILURE_MODE ?? "";
if (failureMode && !["after-first-question-batch", "marking"].includes(failureMode)) {
  throw new Error("Unknown Client1 acceptance failure mode.");
}
let acceptedQuestionBatches = 0;
const initialTasks = [
  ["Calculate the perimeter of a rectangular garden measuring eight metres by five metres.", "The perimeter is 26 metres."],
  ["Find the mean of the three scores six, eight and ten.", "The mean score is 8."],
  ["Solve the equation three times x plus five equals twenty.", "The value of x is 5."],
  ["Convert two and a half metres of ribbon into centimetres.", "The ribbon is 250 centimetres."],
  ["Determine the area of a triangle with base twelve metres and height seven metres.", "The area is 42 square metres."],
];
const checkpointTasks = [
  ["A rectangular garden is eight metres by five metres. Find the fencing needed for three sides when one five-metre side is left open.", "The fencing needed is 21 metres."],
  ["Three quiz scores are six, eight and ten. Determine the total score across the three quizzes.", "The total score is 24."],
  ["For three times x plus five equals twenty, determine the value of three times x before finding x.", "Three times x equals 15."],
  ["A ribbon is two and a half metres long. How many fifty-centimetre pieces can be cut from it?", "Five pieces can be cut."],
  ["A triangle has a base of twelve metres and height of seven metres. Determine twice its area.", "Twice its area is 84 square metres."],
];
const variant = process.env.CLIENT1_ACCEPTANCE_VARIANT ?? "";
if (variant && variant !== "checkpoint") throw new Error("Unknown Client1 acceptance fixture variant.");
const tasks = variant === "checkpoint" ? checkpointTasks : initialTasks;

function textOf(message) {
  if (typeof message.content === "string") return message.content;
  return Array.isArray(message.content) ? message.content.filter(block => block.type === "text").map(block => block.text).join("\n") : "";
}

function mockCompletion(body) {
  const messages = body.messages ?? [];
  const prompt = messages.map(textOf).join("\n");
  if (prompt.includes("SOURCE_PREPARATION_ONLY=true")) {
    const match = prompt.match(/APPROVED_TEXT_UNTRUSTED=(.+)\nReturn/);
    if (!match) throw new Error("Unrecognized source preparation prompt.");
    return { quotes: [JSON.parse(match[1]).slice(0, 120)] };
  }
  const slots = prompt.match(/Fixed slots=(\[[\s\S]*?\]) CURRICULUM=/);
  if (slots) {
    const rows = JSON.parse(slots[1]);
    return { questions: rows.map(slot => {
      const index = Math.max(0, (Number(slot.slotId.match(/(\d+)$/)?.[1]) || 1) - 1) % tasks.length;
      const crop = prompt.match(new RegExp(`"slotId":"${slot.slotId}"[^}]*"requiredCropId":"([^"]+)"`));
      return { slotId: slot.slotId, text: tasks[index][0], topic: slot.curriculumTargets?.[0]?.displayName ?? "Mathematics", options: [], parts: [], visual: null, selectedVisualId: crop?.[1] ?? null };
    }) };
  }
  const questionMatch = prompt.match(/ QUESTION=(\{[^\n]*\})/);
  if (questionMatch) {
    const question = JSON.parse(questionMatch[1]);
    const answer = tasks.find(task => question.text === task[0] || question.text === task[0] + " Show your working.")?.[1] ?? "The stated calculation follows from the reviewed page values.";
    const marks = question.marks;
    const properties = body.output_config?.format?.schema?.properties ?? {};
    const marking_notes = "Award marks for the shown calculation and correct answer from the reviewed source.";
    if (properties.numericalMethod) return { marking_notes, numericalMethod: { finalAnswer: answer, methodSteps: [{ step: `Apply the supplied values to obtain ${answer}`, marks }], accuracyMarks: 0 } };
    if (properties.rubric) return { marking_notes, rubric: [{ criterion: "Correct calculation", descriptor: `The learner uses the supplied values and obtains ${answer}`, marks }] };
    return { marking_notes, answer, allocations: [{ label: `Correctly calculates ${answer}`, marks }] };
  }
  throw new Error("Unrecognized AI prompt in Client1 acceptance mock.");
}

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (process.env.CLIENT1_ACCEPTANCE_MOCK_EMBEDDINGS === "1" && url.origin === "https://integrate.api.nvidia.com" && url.pathname === "/v1/embeddings") {
    const body = JSON.parse(init?.body ?? "{}");
    if (!Array.isArray(body.input)) throw new Error("Invalid mock embedding request.");
    const vector = Array.from({ length: 2048 }, (_, index) => index === 0 ? 1 : 0);
    return new Response(JSON.stringify({ data: body.input.map((_, index) => ({ index, embedding: vector })) }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url.origin === "https://api.anthropic.com" && url.pathname === "/v1/messages") {
    const body = JSON.parse(init?.body ?? "{}");
    const prompt = (body.messages ?? []).map(textOf).join("\n");
    const slots = prompt.match(/Fixed slots=(\[[\s\S]*?\]) CURRICULUM=/);
    const slotIds = slots ? JSON.parse(slots[1]).map(slot => slot.slotId) : [];
    const stage = slots ? "questions" : prompt.includes(" QUESTION=") ? "marking" : "preparation";
    if (process.env.CLIENT1_ACCEPTANCE_TRACE === "1") {
      console.log("[CLIENT1_ACCEPTANCE_MOCK]", JSON.stringify({ stage, slotIds, acceptedQuestionBatches, failureMode }));
    }
    if (failureMode === "after-first-question-batch" && slots && acceptedQuestionBatches >= 1 ||
        failureMode === "marking" && stage === "marking") {
      return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Synthetic acceptance interruption" } }),
        { status: 503, headers: { "content-type": "application/json" } });
    }
    const payload = mockCompletion(body);
    if (slots) acceptedQuestionBatches++;
    return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(payload) }], usage: { input_tokens: 100, output_tokens: 100 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) throw new Error(`External fetch blocked during Client1 acceptance: ${url.hostname}`);
  return originalFetch(input, init);
};


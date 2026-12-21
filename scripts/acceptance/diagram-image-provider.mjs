// Disposable browser fixture. It recognizes only the supplied photographed eye
// diagram by decoded pixels; it is not a general vision model.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const database = new URL(process.env.DATABASE_URL ?? "postgres://invalid/invalid");
if (process.env.CLIENT1_ACCEPTANCE_MODE !== "1" || database.hostname !== "127.0.0.1" || database.port !== "15433" || database.pathname !== "/exam_generator_test" || process.env.AI_PROVIDER !== "anthropic" || process.env.ANTHROPIC_API_KEY !== "client1-local-mock-only" || process.env.AI_ENABLE_IMAGE_INPUT !== "true" || process.env.ANTHROPIC_IMAGE_MODEL !== process.env.ANTHROPIC_MODEL) {
  throw new Error("Diagram acceptance requires the isolated 15433 test database and explicit local image fixture settings.");
}

// Keep the existing text-only fixture unchanged. It still handles source
// preparation, and its own fail-closed network policy remains in effect.
await import("./fail-closed-provider.mjs");
const textOnlyFetch = globalThis.fetch;
const photograph = await readFile(fileURLToPath(new URL("../fixtures/photographed-human-eye-diagram.png", import.meta.url)));

async function pixelDigest(bytes) {
  const image = await loadImage(bytes);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  return `${image.width}x${image.height}:${createHash("sha256").update(context.getImageData(0, 0, image.width, image.height).data).digest("hex")}`;
}
const expectedPixels = await pixelDigest(photograph);
const questions = [
  ["Use the photographed human-eye diagram. Identify the labelled retina and optic nerve, then state one function of each.", "The retina receives light; the optic nerve carries visual impulses to the brain."],
  ["Using the reviewed eye source, name the cornea, pupil, lens and retina in the order light reaches them.", "Cornea, pupil, lens, retina."],
  ["Explain how the iris and pupil work together to control the amount of light entering the eye.", "The iris changes pupil size to regulate incoming light."],
  ["State two differences between the cornea and lens in the eye's focusing of light.", "The cornea provides fixed refraction; the lens changes shape to adjust focus."],
  ["Identify the fovea and retina in the reviewed eye source and explain their roles in sharp vision.", "The fovea is a retinal region for sharp central vision; the retina detects light."],
];

function textOf(message) {
  return typeof message.content === "string" ? message.content : (message.content ?? []).filter(block => block.type === "text").map(block => block.text).join("\n");
}
function response(payload) {
  return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(payload) }], usage: { input_tokens: 100, output_tokens: 100 } }), { status: 200, headers: { "content-type": "application/json" } });
}

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.origin !== "https://api.anthropic.com" || url.pathname !== "/v1/messages") return textOnlyFetch(input, init);
  const body = JSON.parse(init?.body ?? "{}");
  const messages = body.messages ?? [];
  const prompt = messages.map(textOf).join("\n");
  const images = messages.flatMap(message => Array.isArray(message.content) ? message.content.filter(block => block.type === "image") : []);
  for (const image of images) {
    if (image.source?.type !== "base64" || image.source.media_type !== "image/png" || typeof image.source.data !== "string" || await pixelDigest(Buffer.from(image.source.data, "base64")) !== expectedPixels) {
      throw new Error("Diagram fixture rejected image bytes that differ from the supplied photograph.");
    }
  }
  const slots = prompt.match(/Fixed slots=(\[[\s\S]*?\]) CURRICULUM=/);
  if (slots) {
    const rows = JSON.parse(slots[1]);
    const assigned = rows.map(slot => ({ slot, cropId: prompt.match(new RegExp(`"slotId":"${slot.slotId}"[^}]*"requiredCropId":"([^"]+)"`))?.[1] ?? null }));
    if (assigned.some(item => item.cropId) && images.length !== 1) throw new Error("Assigned diagram batch must contain exactly one recognized image.");
    const result = assigned.map(({ slot, cropId }) => {
      const index = Math.max(0, (Number(slot.slotId.match(/(\d+)$/)?.[1]) || 1) - 1) % questions.length;
      return { slotId: slot.slotId, text: questions[index][0], topic: slot.curriculumTargets?.[0]?.displayName ?? "Human eye", options: [], parts: [], visual: null, selectedVisualId: cropId };
    });
    console.log("[CLIENT1_DIAGRAM_FIXTURE]", JSON.stringify({ stage: "questions", slotIds: rows.map(row => row.slotId), recognizedImages: images.length, assignedCrops: assigned.filter(item => item.cropId).length }));
    return response({ questions: result });
  }
  const questionMatch = prompt.match(/ QUESTION=(\{[^\n]*\})/);
  if (questionMatch) {
    const question = JSON.parse(questionMatch[1]);
    const pair = questions.find(item => item[0] === question.text);
    if (!pair) throw new Error("Diagram fixture rejected an unexpected marking question.");
    if (question.text === questions[0][0] && images.length !== 1) throw new Error("Diagram marking must receive the recognized crop.");
    const properties = body.output_config?.format?.schema?.properties ?? {};
    const marks = question.marks;
    const marking_notes = "Award marks for the labelled structures and correct functions from the reviewed source.";
    const payload = properties.numericalMethod ? { marking_notes, numericalMethod: { finalAnswer: pair[1], methodSteps: [{ step: pair[1], marks }], accuracyMarks: 0 } } : properties.rubric ? { marking_notes, rubric: [{ criterion: "Correct diagram response", descriptor: pair[1], marks }] } : { marking_notes, answer: pair[1], allocations: [{ label: pair[1], marks }] };
    console.log("[CLIENT1_DIAGRAM_FIXTURE]", JSON.stringify({ stage: "marking", slotId: question.slotId, recognizedImages: images.length }));
    return response(payload);
  }
  return textOnlyFetch(input, init);
};

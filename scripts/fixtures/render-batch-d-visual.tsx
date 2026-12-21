import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { modernInput } from "../../lib/exam-document/fixtures.ts";
import { buildExamDocument } from "../../lib/exam-document/model.ts";
import { hydrateExamVisualImages } from "../../lib/exam-document/visual-assets.ts";
import { renderExamPdf } from "../../lib/exam-document/pdf.tsx";

const input = modernInput();
const question = (input.content as { sections: Array<{ questions: Array<Record<string, unknown>> }> }).sections[0].questions[0];
question.resources = [{ id: "reviewed-crop", kind: "teacher_scan_visual_evidence", role: "stimulus", order: 0, scope: "question", displayLabel: "Reviewed source diagram", payload: { kind: "teacher_scan_visual_evidence", evidence: { sessionId: "fixture-session", evidenceRevision: 1, cropId: "fixture-crop", pageId: "fixture-page", pageVersionId: "fixture-version", bounds: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, name: "Triangle fixture" } }, placement: { kind: "after_stem" } }];
question.resourceReferences = [{ resourceId: "reviewed-crop" }];
question.markingResourceReferences = [{ resourceId: "reviewed-crop" }];
const diagram = Buffer.from('<svg width="420" height="240" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="240" fill="white"/><path d="M70 190 L210 35 L350 190 Z" fill="none" stroke="black" stroke-width="3"/><text x="55" y="210" font-size="20">A</text><text x="204" y="27" font-size="20">B</text><text x="355" y="210" font-size="20">C</text></svg>');
const png = await sharp(diagram).png().toBuffer();
const directory = join(process.cwd(), "output", "pdf");
await mkdir(directory, { recursive: true });
for (const [kind, name] of [["student", "batch-d-candidate-visual.pdf"], ["marking", "batch-d-marking-visual.pdf"]] as const) {
  const document = buildExamDocument(input, kind);
  const hydrated = await hydrateExamVisualImages(document, async () => null, async () => ({ data: png, width: 420, height: 240 }));
  await writeFile(join(directory, name), await renderExamPdf(hydrated));
}

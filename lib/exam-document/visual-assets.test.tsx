import assert from "node:assert/strict";
import test from "node:test";
import { modernInput } from "./fixtures.ts";
import { buildExamDocument } from "./model.ts";
import { renderExamPdf } from "./pdf.tsx";
import { hydrateExamVisualImages, ExamVisualUnavailableError } from "./visual-assets.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExamDocumentView } from "../../components/exam-document/exam-document.tsx";
import { MarkingDocumentView } from "../../components/exam-document/marking-document.tsx";

const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+p5ZkAAAAASUVORK5CYII=","base64");

function sourcedDocument(kind:"student"|"marking"="student") {
  const input=modernInput();
  const question=(input.content as {sections:Array<{questions:Array<Record<string,unknown>>}>}).sections[0].questions[0];
  question.resources=[{id:"source-figure",kind:"diagram",role:"stimulus",order:0,scope:"question",displayLabel:"Figure from the textbook",payload:{kind:"textbook_visual_evidence",evidence:{textbookId:"book-1",documentId:"doc-1",visualRegionId:"region-7",page:7,bounds:{x:20,y:30,width:100,height:80},sourceType:"vector_drawing",extractionMethod:"pdfjs_operator_list"}},placement:{kind:"after_stem"}},{id:"teacher-figure",kind:"diagram",role:"stimulus",visibility:"teacher",order:1,scope:"question",displayLabel:"Teacher reference only",payload:{kind:"textbook_visual_evidence",evidence:{textbookId:"book-1",documentId:"doc-1",visualRegionId:"region-8",page:8,bounds:{x:20,y:30,width:100,height:80},sourceType:"vector_drawing",extractionMethod:"pdfjs_operator_list"}},placement:{kind:"after_stem"}}];
  question.resourceReferences=[{resourceId:"source-figure"}];
  question.markingResourceReferences=[{resourceId:"teacher-figure"}];
  return buildExamDocument(input,kind);
}

test("source visuals require authorized image hydration before PDF export",async()=>{
  const document=sourcedDocument();
  assert.deepEqual(document.sections[0].questions[0].resources?.map(resource=>resource.id),["source-figure"]);
  await assert.rejects(renderExamPdf(document),ExamVisualUnavailableError);
  let requested=0;
  const hydrated=await hydrateExamVisualImages(document,async evidence=>{requested++;assert.equal(evidence.visualRegionId,"region-7");return {data:tinyPng,width:1,height:1};});
  assert.equal(requested,1);
  assert.match(hydrated.visualImages?.["source-figure"].dataUri??"",/^data:image\/png;base64,/);
  const pdf=await renderExamPdf(hydrated);
  assert.equal(pdf.subarray(0,4).toString(),"%PDF");
  assert.match(renderToStaticMarkup(createElement(ExamDocumentView,{document:hydrated})),/data:image\/png;base64,/);
  const marking=await hydrateExamVisualImages(sourcedDocument("marking"),async()=>({data:tinyPng,width:1,height:1}));
  assert.deepEqual(Object.keys(marking.visualImages??{}),["source-figure","teacher-figure"]);
  assert.equal((await renderExamPdf(marking)).subarray(0,4).toString(),"%PDF");
  assert.match(renderToStaticMarkup(createElement(MarkingDocumentView,{document:marking})),/data:image\/png;base64,/);
  await assert.rejects(hydrateExamVisualImages(document,async()=>null),/authorized source image.*unavailable/);
  await assert.rejects(hydrateExamVisualImages(document,async()=>({data:Buffer.from("not png"),width:1,height:1})),/authorized source image.*unavailable/);
});

test("reviewed scan crop is printed in candidate and marking PDFs only after authorized hydration",async()=>{
  const input=modernInput();
  const question=(input.content as {sections:Array<{questions:Array<Record<string,unknown>>}>}).sections[0].questions[0];
  question.resources=[{id:"scan-crop-1",kind:"teacher_scan_visual_evidence",role:"stimulus",order:0,scope:"question",displayLabel:"Reviewed triangle",payload:{kind:"teacher_scan_visual_evidence",evidence:{sessionId:"session",evidenceRevision:3,cropId:"crop",pageId:"page",pageVersionId:"version",bounds:{x:0.1,y:0.1,width:0.5,height:0.5},name:"Triangle"}},placement:{kind:"after_stem"}}];
  question.resourceReferences=[{resourceId:"scan-crop-1"}];
  question.markingResourceReferences=[{resourceId:"scan-crop-1"}];
  const candidate=buildExamDocument(input,"student");
  await assert.rejects(renderExamPdf(candidate),ExamVisualUnavailableError);
  let calls=0;
  const authorized=async(evidence:import("../assessment/resources.ts").TeacherScanVisualResourceEvidence)=>{calls++;assert.equal(evidence.evidenceRevision,3);return {data:tinyPng,width:1,height:1};};
  const ready=await hydrateExamVisualImages(candidate,async()=>null,authorized);
  assert.equal(calls,1);
  assert.equal((await renderExamPdf(ready)).subarray(0,4).toString(),"%PDF");
  const marking=await hydrateExamVisualImages(buildExamDocument(input,"marking"),async()=>null,authorized);
  assert.equal((await renderExamPdf(marking)).subarray(0,4).toString(),"%PDF");
});

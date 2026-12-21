import assert from "node:assert/strict";
import test from "node:test";
import { assertBankable, assertCompatible, immutableSnapshot } from "./core.ts";
import type { ExamQuestion, MarkingSchemeEntry } from "../ai/generation-core.ts";
const v={gradeId:"g",subjectId:"s",curriculumIds:["t"],marks:2,family:"short"};
test("compatible reuse passes",()=>assert.doesNotThrow(()=>assertCompatible({version:v,slot:v})));
test("incompatible bank reuse fails closed",()=>assert.throws(()=>assertCompatible({version:v,slot:{...v,marks:3}})));
test("profile-aware reuse rejects a different component while legacy snapshots remain reusable",()=>{
  assert.throws(()=>assertCompatible({version:{...v,assessmentProfileId:"profile",assessmentProfileVersion:"2026.1",componentId:"paper-a"},slot:{...v,assessmentProfileId:"profile",assessmentProfileVersion:"2026.1",componentId:"paper-b"}}),/component/);
  assert.doesNotThrow(()=>assertCompatible({version:v,slot:{...v,assessmentProfileId:"profile",assessmentProfileVersion:"2026.1",componentId:"paper-a"}}));
});
test("immutable bank snapshots preserve canonical resources and legacy fields verbatim",()=>{
  const question:ExamQuestion={slotId:"slot",number:1,sectionId:"section",curriculumIds:["t"],topic:"Topic",text:"Question",marks:2,questionFamily:"short_response",type:"short_answer",cognitiveDemand:"APPLICATION",constraintAcknowledgements:[],resources:[{id:"figure-a",kind:"diagram",role:"stimulus",order:1,scope:"question",payload:{kind:"future",grammar:"biology",data:{}},panels:[{id:"panel-a",payload:{kind:"future",grammar:"biology",data:{}}}],placement:{kind:"after_stem"}}],resourceReferences:[{resourceId:"figure-a",panelId:"panel-a"}],markingResourceReferences:[{resourceId:"figure-a"}],visual:{type:"table",required:true,specification:{columns:["Legacy"],rows:[["ignore"]]}}};
  const marking:MarkingSchemeEntry={slotId:"slot",number:1,marks:2,answer:"Answer",marking_notes:"Notes",allocations:[{label:"Point",marks:2}]}; const snapshot=immutableSnapshot(question,marking,{curriculumIds:["t"]},"item","version");
  assert.deepEqual(snapshot.question.resources,question.resources);assert.deepEqual(snapshot.question.resourceReferences,question.resourceReferences);assert.deepEqual(snapshot.question.markingResourceReferences,question.markingResourceReferences);assert.deepEqual(snapshot.question.visual,question.visual);
});
test("Question Bank approval blocks an old explicit grounding refusal without rejecting a valid answer",()=>{
  const question:ExamQuestion={slotId:"slot",number:1,sectionId:"section",curriculumIds:["t"],topic:"Topic",text:"Simplify 2x + 3x.",marks:2,questionFamily:"short_computation",type:"calculation",cognitiveDemand:"APPLICATION",constraintAcknowledgements:[]};
  const valid:MarkingSchemeEntry={slotId:"slot",number:1,marks:2,answer:"5x",marking_notes:"Award for combining like terms.",allocations:[{label:"Combine like terms to obtain 5x",marks:2}]};
  assert.doesNotThrow(()=>assertBankable(question,valid));
  assert.throws(()=>assertBankable(question,{...valid,answer:"Cannot be generated — insufficient evidence"}),/insufficient source evidence/);
  assert.throws(()=>assertBankable(question,{...valid,answer:"",allocations:[]}),/Complete the marking answer/);
  assert.throws(()=>assertBankable(question,{...valid,allocations:[{label:"Combine terms",marks:1}]}),/allocation totals/);
});

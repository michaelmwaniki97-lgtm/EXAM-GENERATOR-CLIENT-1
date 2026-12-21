import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { ExamDocumentView } from "../../components/exam-document/exam-document.tsx";
import { MarkingDocumentView } from "../../components/exam-document/marking-document.tsx";
import { renderExamPdf } from "./pdf.tsx";
import { richDocument, modernInput } from "./fixtures.ts";
import { buildExamDocument } from "./model.ts";
import { createOfflineProductionExam, offlineMarkingDocument, offlineStudentDocument } from "../ai/offline-production-pipeline.fixture.ts";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

async function pdfPageTexts(buffer:Buffer):Promise<string[]> { const pdf=await getDocument({data:new Uint8Array(buffer),standardFontDataUrl:`${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/`}).promise;const pages:string[]=[];for(let number=1;number<=pdf.numPages;number++){const page=await pdf.getPage(number);const content=await page.getTextContent();pages.push(content.items.map(item=>"str" in item?item.str:"").join(" ").replace(/\s+/g," "))}return pages; }

test("saved inline-data failure renders student and marking PDFs with the real answer", async () => {
  const { documentInput } = await createOfflineProductionExam(true);
  for (const mode of ["student", "marking"] as const) {
    const pdf = await renderExamPdf(buildExamDocument(documentInput, mode));
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    const text = (await pdfPageTexts(pdf)).join(" ");
    assert.match(text, mode === "student" ? /14, 19, 11, 22, 24/ : /18 pawpaws per day/);
  }
});
async function renderWithoutPaginationWarnings(document:ReturnType<typeof richDocument>|ReturnType<typeof buildExamDocument>){const messages:string[]=[];const warn=console.warn;const error=console.error;console.warn=(...values:unknown[])=>messages.push(values.join(" "));console.error=(...values:unknown[])=>messages.push(values.join(" "));try{const pdf=await renderExamPdf(document);return {pdf,messages}}finally{console.warn=warn;console.error=error}}
function maximumRubricDocument(){const input=modernInput();const marks=[3,3,3,3,2,2,2,2];(input.markingContent as {entries:Array<Record<string,unknown>>}).entries[1]={slotId:"slot-2",number:2,markingModel:"practical_rubric",marking_notes:"Accept equivalent evidence.",marks:20,rubric:marks.map((mark,index)=>({criterion:`Criterion ${index+1} substantive`,descriptor:(`Descriptor ${index+1} explains detailed observable evidence expected from the learner. `).repeat(12).slice(0,790),marks:mark}))};return buildExamDocument(input,"marking")}

test("professional web preview renders rich content and exact marks",()=>{const html=renderToStaticMarkup(<ExamDocumentView document={richDocument()}/>);for(const text of ["Reading passage","Recorded values","Value against time","Measurements","Simple apparatus","[10 marks]","END"])assert.match(html,new RegExp(text));assert.doesNotMatch(html,/private-chunk|textbookId|documentId/)});
test("student documents identify themselves as teacher-generated even without a KJSEA notice",()=>{const document=richDocument();document.authorityNotice=null;const html=renderToStaticMarkup(<ExamDocumentView document={document}/>);assert.match(html,/Teacher-generated assessment/);});
test("marking preview renders numerical and practical marking models",()=>{const html=renderToStaticMarkup(<MarkingDocumentView document={richDocument("marking")}/>);for(const text of ["numerical method","Expected answer","practical rubric","Observation","Interpretation"])assert.match(html,new RegExp(text,"i"))});
test("student PDF output is non-empty and valid",async()=>{const pdf=await renderExamPdf(richDocument());assert.ok(pdf.length>1_000);assert.equal(pdf.subarray(0,4).toString(),"%PDF")});
test("marking PDF is non-empty, valid, and distinct",async()=>{const student=await renderExamPdf(richDocument());const marking=await renderExamPdf(richDocument("marking"));assert.equal(marking.subarray(0,4).toString(),"%PDF");assert.notDeepEqual(marking,student)});
test("long school branding and wide badge remain in candidate and marking PDFs", async () => {
  const logo = createCanvas(240, 60);
  logo.getContext("2d").fillRect(0, 0, 240, 60);
  const schoolName = "The Community Learning and Scientific Inquiry Academy of Kenya — Senior School Campus";
  const branded = (kind: "student" | "marking") => {
    const document = structuredClone(richDocument(kind));
    document.school = schoolName;
    document.branding = { version: 1, enabled: true, schoolName, motto: "Observe, explain, improve",
      address: "Nairobi, Kenya", contactDetails: "Office: 0700 000 000",
      badgeId: "00000000-0000-4000-8000-000000000001", badgeMime: "image/png" };
    document.badgeDataUri = `data:image/png;base64,${logo.toBuffer("image/png").toString("base64")}`;
    return document;
  };
  for (const kind of ["student", "marking"] as const) {
    const { pdf, messages } = await renderWithoutPaginationWarnings(branded(kind));
    assert.doesNotMatch(messages.join(" "), /can't wrap|bigger than available page height/i);
    const pages = await pdfPageTexts(pdf);
    assert.ok(pages.length >= 1);
    assert.match(pages.join(" "), /COMMUNITY LEARNING AND SCIENTIFIC INQUIRY ACADEMY/);
    assert.match(pages.join(" "), /Office: 0700 000 000/);
    assert.match(pages.join(" "), /Grade 9|GRADE 9/);
    if (process.env.CLIENT1_WRITE_BRANDED_EXAM_SAMPLE === "1") {
      const directory = join(process.cwd(), "output", "pdf");
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, `long-school-brand-${kind}.pdf`), pdf);
    }
  }
});
test("school practice answer sheet prints the options actually present on its MCQ",async()=>{
  const document=structuredClone(richDocument());
  document.assessmentLabel="kjsea_practice";
  const original=document.sections[0].questions[0];
  document.sections=[{...document.sections[0],questions:[{...original,number:1,marks:1,type:"objective",questionFamily:"objective",options:["One","Two","Three","Four","Five"],stimuli:[],visual:undefined}]}];
  const pages=await pdfPageTexts(await renderExamPdf(document));
  assert.match(pages.at(-1)??"",/School practice answer sheet/i);
  assert.match(pages.at(-1)??"",/E\s*\[\s*\]/);
});
test("100-item school MCQ answer sheet retains every response row without overflow",async()=>{
  const document=structuredClone(richDocument());
  document.assessmentLabel="school_test";
  document.schoolMcqAnswerSheet=true;
  const original=document.sections[0].questions[0];
  document.sections=[{...document.sections[0],questions:Array.from({length:100},(_,index)=>({...original,slotId:`mcq-${index+1}`,number:index+1,marks:1,text:`Choose the answer for item ${index+1}.`,type:"objective" as const,questionFamily:"objective" as const,options:["First","Second","Third","Fourth"],stimuli:[],visual:undefined}))}];
  const {pdf,messages}=await renderWithoutPaginationWarnings(document);
  assert.doesNotMatch(messages.join("\n"),/can't wrap|bigger than available page height/i);
  const pages=await pdfPageTexts(pdf);
  const sheet=pages.filter(page=>/School practice answer sheet/i.test(page));
  assert.ok(sheet.length>=1);
  for(let index=1;index<=100;index++)assert.match(sheet.join(" "),new RegExp(`(?:^|\\s)${index}\\.\\s+A\\s*\\[`));
  assert.doesNotMatch(sheet.join(" "),/Correct answer:/);
});
test("maximum valid rubric flows across pages without overflow warnings or data loss",async()=>{const {pdf,messages}=await renderWithoutPaginationWarnings(maximumRubricDocument());assert.equal(pdf.subarray(0,4).toString(),"%PDF");assert.doesNotMatch(messages.join("\n"),/can't wrap|bigger than available page height/i);const pages=await pdfPageTexts(pdf);assert.ok(pages.length>1);const text=pages.join(" ");for(let index=1;index<=8;index++){assert.match(text,new RegExp(`Criterion ${index} substantive`));assert.match(text,new RegExp(`Descriptor ${index} explains`))}});
test("section heading stays with the meaningful beginning of its first question",async()=>{const pages=await pdfPageTexts(await renderExamPdf(richDocument()));const page=pages.find(text=>text.includes("BIOLOGY AND PHYSICS PRACTICAL SKILLS"));assert.ok(page);assert.match(page,/Use the dataset and diagram to explain the result/)});
test("practice written answer-sheet heading stays with its response question",async()=>{
  const document=structuredClone(richDocument());
  document.assessmentLabel="kjsea_practice";
  document.subject="Integrated Science";
  const original=document.sections[0].questions[0];
  document.sections=["CHEMISTRY PRACTICAL SKILLS","BIOLOGY PRACTICAL SKILLS","PHYSICS PRACTICAL SKILLS"].map((title,index)=>({
    ...document.sections[0],id:`practice-${index+1}`,title,questions:[{...original,slotId:`practice-${index+1}`,number:index+1,marks:10,type:"practical_task" as const,questionFamily:"practical_observation",text:`Record the observations for practical task ${index+1}.`,options:undefined,stimuli:[],visual:undefined}],
  }));
  const pages=await pdfPageTexts(await renderExamPdf(document));
  const bookletStart=pages.findIndex(page=>/school practice written answer sheets/i.test(page));
  assert.ok(bookletStart>=0,"The candidate PDF must include the written answer booklet.");
  const physics=pages.slice(bookletStart).find(page=>page.includes("PHYSICS PRACTICAL SKILLS"));
  assert.ok(physics,"The written answer sheet must include its physics section.");
  assert.match(physics,/3\s*\.\s*\[\s*10\s*marks\s*\]/i);
});
test("long passage remains flowing and complete",async()=>{const document=structuredClone(richDocument());const passage=document.sections[0].questions[0].stimuli?.find(item=>item.type==="passage");if(!passage||passage.type!=="passage")assert.fail("passage fixture missing");passage.content=`${"A complete educational paragraph for page flow. ".repeat(100)} FINALPASSAGEEND`;const {pdf,messages}=await renderWithoutPaginationWarnings(document);assert.doesNotMatch(messages.join("\n"),/can't wrap|bigger than available page height/i);const pages=await pdfPageTexts(pdf);assert.ok(pages.length>1);assert.match(pages.join(" "),/FINALPASSAGEEND/)});
test("ordinary short marking entries remain compact",async()=>{const {pdf,messages}=await renderWithoutPaginationWarnings(richDocument("marking"));assert.doesNotMatch(messages.join("\n"),/can't wrap|bigger than available page height/i);assert.ok((await pdfPageTexts(pdf)).length<=2)});


test("new question visuals appear in browser and PDF beside their question", async () => {
  const document = structuredClone(richDocument());
  const q = document.sections[0].questions[0];
  q.stimuli = [];
  q.text = "Use the number line to identify point A.";
  q.visual = { type: "diagram", required: true, altText: "Number line with point A", specification: { diagramType: "number_line", min: -5, max: 5, step: 1, points: [{ value: 2, label: "A" }] } };
  const html = renderToStaticMarkup(<ExamDocumentView document={document}/>);
  assert.match(html, /Number line with point A/);
  assert.match(html, /<polygon/);
  assert.doesNotMatch(html, /#1d4ed8|#b91c1c|linearGradient/);
  const { pdf, messages } = await renderWithoutPaginationWarnings(document);
  assert.doesNotMatch(messages.join(" "), /can't wrap|bigger than available page height/i);
  const pages = await pdfPageTexts(pdf);
  const page = pages.find(text => text.includes("identify point A"));
  assert.ok(page);
  assert.match(page, /-5/);
});


test("short visual questions and their labels stay together across page boundaries", async () => {
  const document = structuredClone(richDocument());
  const original = document.sections[0].questions[0];
  document.sections = [{ ...document.sections[0], questions: Array.from({ length: 5 }, (_, i) => ({ ...original, slotId: `visual-${i}`, number: i+1, text: `Read the chart for experiment ${i+1}.`, stimuli: [], visual: { type: "graph" as const, required: true, specification: { graphType: "line" as const, xAxis: { label: `Time${i+1}`, unit: "s", min: 0, max: 10 }, yAxis: { label: "Distance", unit: "m", min: 0, max: 10 }, series: [{ name: "Motion", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }] } } })) }];
  const { pdf, messages } = await renderWithoutPaginationWarnings(document);
  assert.equal(messages.length, 0, messages.join(" "));
  const pages = await pdfPageTexts(pdf);
  for (let i=1;i<=5;i++) assert.ok(pages.some(p => p.includes(`experiment ${i}`) && p.includes(`Time${i}`)));
});


test("offline Grade 8 production fixture renders validated student and marking PDFs", async () => {
  const student = await renderExamPdf(await offlineStudentDocument());
  const marking = await renderExamPdf(await offlineMarkingDocument());
  assert.equal(student.subarray(0, 4).toString(), "%PDF");
  assert.equal(marking.subarray(0, 4).toString(), "%PDF");
  assert.notDeepEqual(student, marking);
});
test("short source passage stays on the same page as its question", async () => {
  const pages = await pdfPageTexts(await renderExamPdf(await offlineStudentDocument()));
  assert.ok(pages.some(page => page.includes("Read the supplied passage") && page.includes("Fraction reminder")));
  assert.ok(pages.length <= 3);
  assert.ok(pages.every(page => page.trim().length > 50));
  for (const [index,page] of pages.entries()) assert.match(page, new RegExp(`Page ${index + 1} of ${pages.length}`));
});
test("candidate paper reserves plotting and working area without adding it to marking", async () => {
  const document = structuredClone(richDocument());
  document.sections[0].questions[0].text = "Plot the graph from the supplied values.";
  document.sections[1].questions[0].questionFamily = "structured_calculation";
  const studentPdf = await renderExamPdf(document);
  const markingPdf = await renderExamPdf({ ...document, kind: "marking" });
  const student = (await pdfPageTexts(studentPdf)).join(" ");
  const marking = (await pdfPageTexts(markingPdf)).join(" ");
  assert.match(student, /Plot the graph from the supplied values/);
  assert.match(marking, /numerical method/);
  assert.ok(studentPdf.length > markingPdf.length);
});
test("extended response lines flow over pages without losing the final marker", async () => {
  const document = structuredClone(richDocument());
  document.sections[0].questions[0].questionFamily = "creative_composition";
  document.sections[0].questions[0].marks = 25;
  const { pdf, messages } = await renderWithoutPaginationWarnings(document);
  const pages = await pdfPageTexts(pdf);
  assert.ok(pages.length >= 2);
  assert.match(pages.join(" "), /E\s*N\s*D/);
  assert.match(pages.at(-1) ?? "", /E\s*N\s*D/);
  assert.doesNotMatch(messages.join(" "), /can't wrap|bigger than available page height/i);
});

test("the final calculation retains its working area before END", async () => {
  const document = structuredClone(richDocument());
  document.subject = "Core Mathematics";
  document.title = "School quiz";
  document.instructions = [];
  const original = document.sections[0].questions[0];
  document.sections = [{ ...document.sections[0], title: "Calculations", instructions: [], marks: 18,
    questions: Array.from({ length: 6 }, (_, index) => ({ ...original, slotId: `working-${index + 1}`, number: index + 1,
      text: `Work item ${index + 1}: solve 3x + 11 = 26, showing all steps.`, marks: 3,
      type: "short_answer" as const, questionFamily: "short_computation", stimuli: [], visual: undefined })) }];
  document.totalMarks = 18;
  document.answerSpacePlans = Object.fromEntries(document.sections[0].questions.map(question => [question.slotId, { kind: "working" as const, lines: 0, height: 139 }]));
  const { pdf, messages } = await renderWithoutPaginationWarnings(document);
  assert.doesNotMatch(messages.join(" "), /can't wrap|bigger than available page height/i);
  const parsed = await getDocument({ data: new Uint8Array(pdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
  const lastPage = await parsed.getPage(parsed.numPages);
  const items = (await lastPage.getTextContent()).items.filter((item): item is typeof item & { str: string; transform: number[] } => "str" in item && "transform" in item);
  const question = items.find(item => item.str.includes("Work item 6:"));
  const end = items.find(item => item.str.replace(/\s/g, "") === "END");
  assert.ok(question && end, "Final question and END must be on the last page.");
  assert.ok(question.transform[5] - end.transform[5] >= 110, "Final 3-mark calculation lost its working area.");
});

test("Unicode mathematical minus remains visible in both PDFs", async () => {
  const student = structuredClone(richDocument());
  student.sections[0].questions[0].text = "Solve x² − 7x + 10 = 0 using (x − 2)(x − 5).";
  const studentText = (await pdfPageTexts(await renderExamPdf(student))).join(" ");
  assert.match(studentText, /x² - 7x \+ 10/);
  assert.match(studentText, /\(x - 2\)\(x - 5\)/);
  const marking = { ...student, kind: "marking" as const,
    markingEntries: student.markingEntries.map(entry => ({ ...entry, answer: "x − 2 = 0 or x − 5 = 0" })) };
  const markingText = (await pdfPageTexts(await renderExamPdf(marking))).join(" ");
  assert.match(markingText, /x - 2 = 0 or x - 5 = 0/);
});

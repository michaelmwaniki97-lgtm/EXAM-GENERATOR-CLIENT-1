import { graphLayout, arrowHead } from "../assessment/visual-layout.ts";
import { visualStimulus } from "../assessment/question-visual.ts";
import { renderVisualSpec } from "../assessment/visual-spec.ts";
import type { ResourceRenderEntry } from "../assessment/resource-projection.ts";
import { resourceEntriesAtLocation } from "../assessment/resource-projection.ts";
import React from "react";
import { Document, Page, View, Text, Image, StyleSheet, Svg, Line, Rect, Circle, Polygon, renderToBuffer } from "@react-pdf/renderer";
import type { RichStimulus, DiagramPrimitive, DiagramStimulus, GraphStimulus } from "../assessment/rich-content.ts";
import type { ExamDocument } from "./model.ts";
import { pdfResourceEntriesForQuestion } from "./resource-projection.ts";
import { formatDuration } from "./model.ts";
import { planAnswerSpace, type AnswerSpacePlan } from "./answer-space.ts";
import { questionPartChoiceInstruction, resolveQuestionHierarchy, type QuestionPartContract, type QuestionPartContent, type QuestionPartMarking } from "../assessment/question-hierarchy.ts";
import { assertExamVisualImagesReady, type PrintableVisualImage } from "./visual-assets.ts";

const s = StyleSheet.create({
  page:{paddingTop:42,paddingBottom:48,paddingHorizontal:44,fontFamily:"Times-Roman",fontSize:10.5,lineHeight:1.35,color:"#111"},
  header:{borderBottomWidth:1.2,borderBottomColor:"#111",paddingBottom:9,textAlign:"center"}, school:{fontSize:14,fontFamily:"Times-Bold",textTransform:"uppercase"}, notice:{fontSize:7.5,fontFamily:"Helvetica-Bold",marginTop:3}, subject:{fontSize:17,fontFamily:"Times-Bold",textTransform:"uppercase",marginTop:5}, title:{fontSize:12,fontFamily:"Times-Bold",textTransform:"uppercase",marginTop:2}, meta:{flexDirection:"row",justifyContent:"center",gap:12,flexWrap:"wrap",marginTop:6,fontSize:9},
  candidates:{flexDirection:"row",gap:18,marginTop:12}, field:{flexDirection:"row",width:"48%",gap:5}, fieldLine:{borderBottomWidth:.7,borderBottomColor:"#111",flexGrow:1}, instructions:{borderWidth:.7,borderColor:"#333",padding:8,marginTop:14}, label:{fontFamily:"Times-Bold",textTransform:"uppercase"}, instruction:{marginTop:3}, section:{marginTop:17}, sectionHead:{flexDirection:"row",justifyContent:"space-between",borderBottomWidth:.7,borderBottomColor:"#333",paddingBottom:3,fontFamily:"Times-Bold",textTransform:"uppercase"}, question:{marginTop:10}, questionRow:{flexDirection:"row",gap:6}, number:{width:18,fontFamily:"Times-Bold"}, body:{flexGrow:1,flexBasis:0}, marks:{fontFamily:"Times-Bold",fontSize:9}, option:{marginTop:2,marginLeft:12}, stimulus:{borderWidth:.6,borderColor:"#777",padding:7,marginTop:6}, stimTitle:{fontFamily:"Times-Bold",marginBottom:3}, caption:{fontSize:8,color:"#333",marginBottom:3}, table:{marginTop:4,borderTopWidth:.5,borderLeftWidth:.5,borderColor:"#333"}, row:{flexDirection:"row"}, cell:{borderRightWidth:.5,borderBottomWidth:.5,borderColor:"#333",padding:3,flexGrow:1,flexBasis:0,fontSize:8}, cellHead:{fontFamily:"Times-Bold"}, end:{marginTop:20,borderTopWidth:.7,borderColor:"#333",paddingTop:6,textAlign:"center",fontFamily:"Times-Bold",letterSpacing:3}, footer:{position:"absolute",top:814,left:44,width:507,textAlign:"center",fontSize:8,color:"#444"}, confidential:{borderWidth:1,borderColor:"#111",padding:4,fontFamily:"Helvetica-Bold",fontSize:8,textTransform:"uppercase",alignSelf:"center"}, marking:{marginTop:10,borderBottomWidth:.4,borderBottomColor:"#aaa",paddingBottom:8}, rubricRow:{flexDirection:"row"}, rubricCriterion:{width:"25%"}, rubricDescriptor:{width:"65%"}, rubricMarks:{width:"10%",textAlign:"right"}
});

Object.assign(s.confidential as object, { alignSelf: "stretch", textAlign: "center" });

function DataTable({columns,rows}:{columns:string[];rows:Array<Array<string|number>>}) { return <View style={s.table}>{[columns,...rows].map((row,r)=><View key={r} style={s.row} wrap={false}>{row.map((cell,c)=><Text key={c} style={[s.cell,r===0?s.cellHead:{}]}>{String(cell)}</Text>)}</View>)}</View>; }
function GraphPdf({ item }: { item: GraphStimulus }) {
  const diagram = graphLayout(item);
  return <View wrap={false}><DiagramPdf diagram={diagram}/>{diagram.caption && <Text style={s.caption}>{diagram.caption}</Text>}</View>;
}
function DiagramPdf({diagram}:{diagram:DiagramStimulus}) {
  return <Svg width="100%" height={Math.min(280, 470 * diagram.height / diagram.width)} viewBox={`0 0 ${diagram.width} ${diagram.height}`}>
    {diagram.primitives.map(primitive)}{diagram.primitives.map(primitiveLabel)}
  </Svg>;
}

function primitive(p:DiagramPrimitive,i:number) { if(p.type==="line"||p.type==="arrow") return <React.Fragment key={i}><Line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="#000" strokeWidth="1"/>{p.type === "arrow" && <Polygon points={arrowHead(p.x1,p.y1,p.x2,p.y2).map(pt=>`${pt.x},${pt.y}`).join(" ")} fill="#000"/>}</React.Fragment>; if(p.type==="circle") return <Circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke="#111"/>; if(p.type==="rectangle") return <Rect key={i} x={p.x} y={p.y} width={p.width} height={p.height} fill="none" stroke="#111"/>; if(p.type==="polygon") return <Polygon key={i} points={p.points.map(pt=>`${pt.x},${pt.y}`).join(" ")} fill="none" stroke="#111"/>; return null; }
function primitiveLabel(p:DiagramPrimitive,i:number) { let x:number;let y:number;let label:string|undefined;if(p.type==="label"){x=p.x;y=p.y;label=p.text}else if(p.type==="line"||p.type==="arrow"){x=(p.x1+p.x2)/2;y=(p.y1+p.y2)/2-3;label=p.label}else if(p.type==="circle"){x=p.cx;y=p.cy;label=p.label}else if(p.type==="rectangle"){x=p.x+p.width/2;y=p.y+p.height/2;label=p.label}else if(p.type==="polygon"){x=p.points[0].x;y=p.points[0].y-3;label=p.label}else{return null}return label?<Text key={`label-${i}`} x={x} y={y} style={{fontSize:12}}>{label}</Text>:null;}
function StimulusPdf({item}:{item:RichStimulus}) { if(item.type==="passage"||item.type==="extract") return <View style={s.stimulus}><Text style={s.stimTitle}>{item.title ?? (item.type==="passage"?"Passage":"Extract")}</Text><Text>{item.content}</Text></View>; if(item.type==="table") return <View style={s.stimulus}>{item.caption&&<Text style={s.caption}>{item.caption}</Text>}<DataTable columns={item.columns} rows={item.rows}/></View>; if(item.type==="dataset") return <View style={s.stimulus}>{item.title&&<Text style={s.stimTitle}>{item.title}</Text>}<DataTable columns={["Label",...item.series.map(series=>`${series.name} (${series.unit})`)]} rows={item.labels.map((label,index)=>[label,...item.series.map(series=>series.values[index])])}/></View>; if(item.type==="graph") return <View style={s.stimulus} wrap={false}>{item.title&&<Text style={s.stimTitle}>{item.title}</Text>}<GraphPdf item={item}/></View>; const diagram=item as DiagramStimulus; return <View style={s.stimulus} wrap={false}>{diagram.title&&<Text style={s.stimTitle}>{diagram.title}</Text>}<DiagramPdf diagram={diagram}/>{diagram.caption&&<Text style={s.caption}>{diagram.caption}</Text>}</View>; }

function PdfResource({entry,view,images}:{entry:ResourceRenderEntry;view:"student"|"marking";images?:Record<string,PrintableVisualImage>}) { const visualImage=images?.[entry.panelId?`${entry.resourceId}:${entry.panelId}`:entry.resourceId];const imageWidth=visualImage?Math.min(470,visualImage.width,visualImage.height>0?280*visualImage.width/visualImage.height:470):0;return <View style={s.stimulus} wrap={entry.payload.kind === "rich_stimulus" && !["graph","diagram"].includes(entry.payload.stimulus.type)}>
  {entry.displayLabel&&<Text style={s.stimTitle}>{entry.displayLabel}</Text>}
  {entry.payload.kind==="legacy_visual"&&<StimulusPdf item={visualStimulus(entry.payload.visual)}/>}
  {entry.payload.kind==="rich_stimulus"&&<StimulusPdf item={entry.payload.stimulus}/>}
  {entry.payload.kind==="structured_visual"&&<StimulusPdf item={renderVisualSpec(entry.payload.spec,view)}/>}
  {(entry.payload.kind==="textbook_visual_evidence"||entry.payload.kind==="teacher_scan_visual_evidence")&&visualImage&&<Image src={visualImage.dataUri} style={{width:imageWidth,height:imageWidth*visualImage.height/visualImage.width,objectFit:"contain",alignSelf:"center"}}/>}
  {entry.payload.kind==="future"&&<Text>{entry.role==="response_surface"?"Response area":entry.role==="external_material"?"Supplied assessment material":"Assessment resource"}{entry.candidateActions?.length?`: ${entry.candidateActions.join(", ")}`:""}</Text>}
  {entry.caption&&entry.payload.kind!=="rich_stimulus"&&<Text style={s.caption}>{entry.caption}</Text>}
</View>; }
function PdfResources({entries,view="student",images}:{entries:ResourceRenderEntry[];view?:"student"|"marking";images?:Record<string,PrintableVisualImage>}) { return <>{entries.filter(entry=>view === "marking" || entry.visibility !== "teacher").map(entry=><PdfResource key={`${entry.resourceId}:${entry.panelId??"resource"}`} entry={entry} view={view} images={images}/>)}</>; }
function layoutVisual(entries:ResourceRenderEntry[]) { const entry=entries.find(item=>item.payload.kind==="legacy_visual"); return entry?.payload.kind === "legacy_visual" ? entry.payload.visual : undefined; }

function Footer(){return <View fixed style={s.footer}><Text render={({pageNumber,totalPages})=>`Page ${pageNumber} of ${totalPages}`}/></View>;}
function AnswerSpacePdf({plan}:{plan:AnswerSpacePlan}) {
  if (plan.kind === "none") return null;
  if (plan.kind === "working") return <View style={{height:plan.height,minHeight:plan.height,flexShrink:0,marginTop:6,borderWidth:.3,borderColor:"#bbb"}} wrap={false}/>;
  if (plan.kind === "grid" || plan.kind === "blank") return <View style={{marginTop:8}} wrap={false}><View style={{height:plan.height,borderWidth:.7,borderColor:"#555"}}>{plan.kind === "grid" && <Svg width="100%" height={plan.height-2} viewBox={`0 0 500 ${plan.height-2}`}>{Array.from({length:99},(_,index)=>{const x=(index+1)*5;const major=x%25===0;return <Line key={`v${index}`} x1={x} y1={0} x2={x} y2={plan.height-2} stroke={major?"#999":"#d1d1d1"} strokeWidth={major?".55":".25"}/>})}{Array.from({length:Math.floor((plan.height-2)/5)},(_,index)=>{const y=(index+1)*5;const major=y%25===0;return <Line key={`h${index}`} x1={0} y1={y} x2={500} y2={y} stroke={major?"#999":"#d1d1d1"} strokeWidth={major?".55":".25"}/>})}</Svg>}</View></View>;
  const rowHeight = plan.kind === "extended" ? 22 : 20;
  const blocks = Array.from({length:Math.ceil(plan.lines/8)},(_,index)=>Math.min(8,plan.lines-index*8));
  return <View style={{marginTop:8}}>{blocks.map((count,index)=><View key={index} wrap={false}>{Array.from({length:count},(_,line)=><View key={line} style={{height:rowHeight,borderBottomWidth:.45,borderBottomColor:"#777"}}/>)}</View>)}</View>;
}
function estimatedQuestionPartsHeight(d:ExamDocument,questionId:string,nodes:readonly QuestionPartContract[]):number {
  return nodes.reduce((sum,node)=>sum+(node.children?.length?38+estimatedQuestionPartsHeight(d,questionId,node.children):38+(d.partAnswerSpacePlans?.[`${questionId}:${node.id}`]?.height??0)),0);
}
function QuestionPartsPdf({d,questionId,contract,parts,resources,depth=0}:{d:ExamDocument;questionId:string;contract:readonly QuestionPartContract[];parts:readonly QuestionPartContent[];resources:readonly ResourceRenderEntry[];depth?:number}) {
  return <View style={{marginTop:4}}>{contract.map((part,index)=>{
    const content=parts[index];
    const summary=part.children?.length?resolveQuestionHierarchy(part.children,part.selectionRule):null;
    const plan=d.partAnswerSpacePlans?.[`${questionId}:${part.id}`];
    const short=plan && plan.kind!=="extended" && plan.height<=180 && plan.lines<=6;
    const keepGroup=!!part.children?.length&&estimatedQuestionPartsHeight(d,questionId,part.children)+55<=260;
    return <View key={part.id} style={{marginLeft:depth*13,marginTop:6}} wrap={!(short||keepGroup)} minPresenceAhead={part.children?.length&&!keepGroup?180:0}>
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"before_subpart",subpartId:part.id})} images={d.visualImages}/>
      <View style={s.questionRow} wrap={false}><Text style={{width:30,fontFamily:"Times-Bold"}}>({part.label})</Text><Text style={s.body}>{content?.text??""}</Text><Text style={s.marks}>[{summary?.attainableMarks??part.marks}{summary&&summary.printedMarks!==summary.attainableMarks?` / ${summary.printedMarks} printed`:""}]</Text></View>
      {part.children?.length&&<>{questionPartChoiceInstruction(part.selectionRule,part.children)&&<Text style={{marginLeft:30,marginTop:3,fontFamily:"Times-Bold"}}>{questionPartChoiceInstruction(part.selectionRule,part.children)}</Text>}<QuestionPartsPdf d={d} questionId={questionId} contract={part.children} parts={content?.children??[]} resources={resources} depth={depth+1}/></>}
      {!part.children?.length&&plan&&<AnswerSpacePdf plan={plan}/>}
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"after_subpart",subpartId:part.id})} images={d.visualImages}/>
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"response_area",subpartId:part.id})} images={d.visualImages}/>
    </View>;
  })}</View>;
}
function MarkingPartsPdf({contract,parts,marking,resources,images,depth=0}:{contract:readonly QuestionPartContract[];parts:readonly QuestionPartContent[];marking:readonly QuestionPartMarking[];resources:readonly ResourceRenderEntry[];images?:Record<string,PrintableVisualImage>;depth?:number}) {
  const byId=new Map(marking.map(entry=>[entry.id,entry]));
  return <View style={{marginTop:6}}>{contract.map((part,index)=>{
    const content=parts[index];const entry=byId.get(part.id);
    const groupLength=(part.children??[]).reduce((sum,child)=>sum+(byId.get(child.id)?.answer.length??0)+(byId.get(child.id)?.guidance.length??0),0);
    return <View key={part.id} style={{marginLeft:depth*12,marginTop:5}} wrap={!(part.children?.length&&groupLength<1200)} minPresenceAhead={part.children?.length?165:30}>
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"before_subpart",subpartId:part.id})} view="marking" images={images}/>
      <Text style={{fontFamily:"Times-Bold"}}>({part.label}) {content?.text??""}{!part.children?.length?` [${part.marks}]`:""}</Text>
      {part.children?.length?<View>{questionPartChoiceInstruction(part.selectionRule,part.children)&&<Text style={{fontFamily:"Times-Bold"}}>{questionPartChoiceInstruction(part.selectionRule,part.children)}</Text>}<MarkingPartsPdf contract={part.children} parts={content?.children??[]} marking={marking} resources={resources} images={images} depth={depth+1}/></View>:<View><Text>Answer: {entry?.answer??""}</Text><Text>Award: {entry?.guidance??""}</Text></View>}
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"after_subpart",subpartId:part.id})} view="marking" images={images}/>
      <PdfResources entries={resourceEntriesAtLocation(resources,{kind:"response_area",subpartId:part.id})} view="marking" images={images}/>
    </View>;
  })}</View>;
}
function Header({d,marking=false}:{d:ExamDocument;marking?:boolean}) { return <View style={s.header} wrap={false}>{marking&&<Text style={s.confidential}>Teacher copy — marking scheme</Text>}{d.branding?.badgeId&&d.badgeDataUri&&<Image src={d.badgeDataUri} style={{width:52,height:52,objectFit:"contain",alignSelf:"center",marginBottom:3}}/>}{d.school&&<Text style={s.school}>{d.school}</Text>}{d.branding?.motto&&<Text style={{fontSize:8}}>{d.branding.motto}</Text>}{(d.branding?.address||d.branding?.contactDetails)&&<Text style={{fontSize:7}}>{[d.branding.address,d.branding.contactDetails].filter(Boolean).join(" · ")}</Text>}{!marking&&<Text style={s.notice}>{d.authorityNotice ?? "Teacher-generated assessment — not an official KNEC examination."}</Text>}<Text style={s.subject}>{d.subject}</Text><Text style={s.title}>{d.title}</Text><View style={s.meta}><Text>{d.grade}</Text>{(d.term||d.year)&&<Text>{[d.term,d.year].filter(Boolean).join(" ")}</Text>}{d.component&&<Text>{d.component}</Text>}<Text>Time: {formatDuration(d.durationMinutes)}</Text><Text>{d.printedMarks ? "Maximum attainable" : "Total"}: {d.totalMarks} marks</Text>{d.printedMarks&&<Text>Marks printed: {d.printedMarks}</Text>}</View>{!marking&&<View style={s.candidates}><View style={s.field}><Text>Name:</Text><View style={s.fieldLine}/></View><View style={s.field}><Text>{d.compactCandidateFields?"Class:":"Admission / Index No.:"}</Text><View style={s.fieldLine}/></View>{!d.compactCandidateFields&&<View style={s.field}><Text>Class / Stream:</Text><View style={s.fieldLine}/></View>}</View>}</View>; }
function PracticeAnswerSheet({d,questions}:{d:ExamDocument;questions:Array<{number:number;optionCount:number}>}) {
  const sheets=Array.from({length:Math.ceil(questions.length/60)},(_,index)=>questions.slice(index*60,(index+1)*60));
  return <>{sheets.map((sheet,sheetIndex)=>{
    const half=Math.ceil(sheet.length/2);
    return <Page key={sheetIndex} size="A4" style={s.page} wrap>
    <Footer/>
    <Text style={[s.subject,{textAlign:"center"}]}>School practice answer sheet</Text>
    {sheets.length>1&&<Text style={{textAlign:"center",marginTop:3}}>Sheet {sheetIndex+1} of {sheets.length}</Text>}
    <Text style={[s.notice,{textAlign:"center",marginTop:6}]}>For this school-generated practice only. This is not a KNEC personalized OMR mark sheet.</Text>
    <View style={s.candidates}><View style={s.field}><Text>Name:</Text><View style={s.fieldLine}/></View><View style={s.field}><Text>Class:</Text><View style={s.fieldLine}/></View></View>
    <Text style={{marginTop:16,marginBottom:8}}>Mark one school-practice option for each question.</Text>
    <View style={{flexDirection:"row",justifyContent:"space-between"}}>
      {[sheet.slice(0,half),sheet.slice(half)].map((column,index)=><View key={index} style={{width:"47%"}}>{column.map(question=><View key={question.number} style={{flexDirection:"row",justifyContent:"space-between",borderBottomWidth:.3,borderBottomColor:"#bbb",paddingVertical:1.5}} wrap={false}><Text style={{width:28}}>{question.number}.</Text><Text>{Array.from({length:question.optionCount},(_,option)=>`${String.fromCharCode(65+option)} [  ]`).join("   ")}</Text></View>)}</View>)}
    </View>
  </Page>;
  })}</>;
}
function PracticeWrittenResponse({d,question}:{d:ExamDocument;question:ExamDocument["sections"][number]["questions"][number]}) {
  const plan = planAnswerSpace(question, undefined, { assessmentSystem: "SCHOOL_CUSTOM", subject: d.subject, paperCode: d.paperCode });
  return <View style={{marginTop:12}} minPresenceAhead={40}>
    <Text style={{fontFamily:"Times-Bold",fontSize:10}}>{question.number}. [{question.marks} mark{question.marks===1?"":"s"}]</Text>
    <AnswerSpacePdf plan={plan}/>
  </View>;
}
function PracticeWrittenBooklet({d}:{d:ExamDocument}) {
  const sections = d.sections.map(section => ({ ...section, questions: section.questions.filter(question => question.type !== "objective" && question.questionFamily !== "objective" && !question.options?.length) })).filter(section => section.questions.length);
  if (!sections.length) return null;
  return <Page size="A4" style={s.page} wrap experimentalPagination>
    <Footer/>
    <Text style={[s.subject,{textAlign:"center"}]}>School practice written answer sheets</Text>
    <Text style={[s.notice,{textAlign:"center",marginTop:6}]}>For this school-generated practice only. These are not KNEC personalized answer materials.</Text>
    <View style={s.candidates}><View style={s.field}><Text>Name:</Text><View style={s.fieldLine}/></View><View style={s.field}><Text>Class:</Text><View style={s.fieldLine}/></View></View>
    {sections.map(section=>{
      const firstPlan=planAnswerSpace(section.questions[0],undefined,{assessmentSystem:"SCHOOL_CUSTOM",subject:d.subject,paperCode:d.paperCode});
      const keepFirst=firstPlan.kind!=="extended" && firstPlan.height<=560;
      return <View key={section.id} style={s.section} minPresenceAhead={Math.min(360, firstPlan.height + 65)}>
      <View wrap={!keepFirst} minPresenceAhead={keepFirst?undefined:140}>
        <View style={s.sectionHead}><Text>{section.title}</Text></View>
        <PracticeWrittenResponse d={d} question={section.questions[0]}/>
      </View>
      {section.questions.slice(1).map(question=><PracticeWrittenResponse key={question.slotId||question.number} d={d} question={question}/>)}
    </View>})}
  </Page>;
}
function Student({d}:{d:ExamDocument}) {
  return <Document title={`${d.subject} ${d.title}`} author={d.school ?? "School exam generator"} subject="School-generated examination paper">
    <Page size="A4" style={s.page} wrap experimentalPagination>
      <Footer/>
      <Header d={d}/>
      {d.instructions.length>0&&<View style={s.instructions} wrap={false}><Text style={s.label}>Instructions to candidates</Text>{d.instructions.map((line,i)=><Text key={i} style={s.instruction}>{i+1}. {line}</Text>)}</View>}
      {d.sections.map(section=><View key={section.id} style={s.section} minPresenceAhead={120}>
        <View style={s.sectionHead} wrap={false}><Text>{section.title}</Text>{section.displaySectionMarks&&<Text>{section.marks} marks{section.printedMarks ? " attainable" : ""}</Text>}</View>
        {section.instructions.map((line,i)=><Text key={i} style={s.instruction}>• {line}</Text>)}
        {section.questions.map(q=>{
          const allEntries=pdfResourceEntriesForQuestion(q);
          const entries=resourceEntriesAtLocation(allEntries,"parent");
          const visual=layoutVisual(entries);
          const onlyVisual=entries.length===1&&visual;
          const plan=d.answerSpacePlans?.[q.slotId||`number-${q.number}`]??planAnswerSpace(q);
          const compactTextResources=plan.lines<=8&&entries.length>0&&entries.every(entry=>entry.payload.kind==="rich_stimulus"&&(entry.payload.stimulus.type==="passage"||entry.payload.stimulus.type==="extract"))&&JSON.stringify(entries).length+q.text.length<1500;
          const keepQuestionWithVisual=!q.parts?.length&&onlyVisual&&q.text.length+(q.options?.join(" ").length??0)<1000&&(visual.type!=="table"||JSON.stringify(visual.specification).length<1200);
          const keepShortAnswer=!q.parts?.length&&entries.length===0&&plan.lines<=4&&q.text.length<500;
          const keepWorking=!q.parts?.length&&entries.length===0&&plan.kind==="working"&&q.text.length<500;
          const nestedContract=d.partContracts?.[q.slotId];
          const keepNestedQuestion=!!q.parts?.length&&!!nestedContract&&entries.length===0&&q.text.length<500&&estimatedQuestionPartsHeight(d,q.slotId,nestedContract)+90<=300;
          const keepTableWithGrid=plan.kind==="grid"&&entries.length===1&&entries[0].payload.kind==="rich_stimulus"&&["table","dataset"].includes(entries[0].payload.stimulus.type)&&JSON.stringify(entries[0]).length<1800&&q.text.length<500;
          return <View key={q.slotId||q.number} style={s.question} wrap={!(compactTextResources||keepShortAnswer||keepWorking||keepNestedQuestion||keepTableWithGrid||(keepQuestionWithVisual&&plan.kind==="none"))}>
            <View wrap={!keepQuestionWithVisual}>
            <View style={s.questionRow} wrap={false} minPresenceAhead={q.parts?.length?160:visual?(visual.type==="graph"?300:visual.type==="table"?80:"diagramType" in visual.specification?110:Math.min(280,470*visual.specification.height/visual.specification.width)+25):plan.height>0?plan.height+20:plan.kind==="none"?48:110}>
              <Text style={s.number}>{q.number}.</Text><View style={s.body}><Text>{q.text}</Text>{q.options?.map((o,i)=><Text key={i} style={s.option}>{String.fromCharCode(65+i)}. {o}</Text>)}</View><Text style={s.marks}>[{q.marks} mark{q.marks===1?"":"s"}{q.printedMarks&&q.printedMarks!==q.marks?` / ${q.printedMarks} printed`:""}]</Text>
            </View>
            <PdfResources entries={entries} images={d.visualImages}/>
            </View>
            {q.parts?.length&&d.partContracts?.[q.slotId]&&<QuestionPartsPdf d={d} questionId={q.slotId} contract={d.partContracts[q.slotId]} parts={q.parts} resources={allEntries}/>}
            <AnswerSpacePdf plan={plan}/>
          </View>;
        })}
      </View>)}
      <Text style={s.end}>END</Text>
    </Page>
    {(d.assessmentLabel==="kpsea_practice"||d.schoolMcqAnswerSheet)&&<PracticeAnswerSheet d={d} questions={d.sections.flatMap(section=>section.questions).filter(question=>question.type==="objective"||question.questionFamily==="objective").map(question=>({number:question.number,optionCount:question.options?.length??4}))}/>}
    {d.assessmentLabel==="kjsea_practice"&&<>
      {d.sections.flatMap(section=>section.questions).some(question=>question.type==="objective"||question.questionFamily==="objective"||Boolean(question.options?.length))&&<PracticeAnswerSheet d={d} questions={d.sections.flatMap(section=>section.questions).filter(question=>question.type==="objective"||question.questionFamily==="objective"||Boolean(question.options?.length)).map(question=>({number:question.number,optionCount:question.options?.length??4}))}/>}
      <PracticeWrittenBooklet d={d}/>
    </>}
  </Document>;
}
function Marking({d}:{d:ExamDocument}) { const bySlot=new Map(d.markingEntries.map(e=>[e.slotId??`n-${e.number}`,e])); return <Document title={`${d.subject} marking scheme`} author={d.school??"School exam generator"} subject="Teacher marking scheme"><Page size="A4" style={s.page} wrap experimentalPagination><Footer/><Header d={d} marking/>{d.sections.map(section=><View key={section.id} style={s.section} minPresenceAhead={120}><View style={s.sectionHead} wrap={false}><Text>{section.title}</Text>{section.printedMarks&&<Text>{section.marks} attainable / {section.printedMarks} printed</Text>}</View>{section.printedMarks&&section.instructions.map((line,i)=><Text key={i} style={s.instruction}>• {line}</Text>)}{section.questions.map(q=>{const e=bySlot.get(q.slotId||`n-${q.number}`);const key=Number.isInteger(e?.correctOptionIndex)&&e!.correctOptionIndex!>=0&&e!.correctOptionIndex!<(q.options?.length??0)?`${String.fromCharCode(65+e!.correctOptionIndex!)} — ${q.options![e!.correctOptionIndex!]}`:null;return <View key={q.slotId||q.number} style={s.marking} wrap><View style={s.questionRow} wrap={false} minPresenceAhead={48}><Text style={s.body}>{q.number}. {e?.markingModel?.replaceAll("_"," ")??"point based"}</Text><Text style={s.marks}>[{q.marks}]</Text></View><PdfResources entries={resourceEntriesAtLocation(pdfResourceEntriesForQuestion(q),"parent")} view="marking" images={d.visualImages}/>{q.parts?.length&&d.partContracts?.[q.slotId]&&<MarkingPartsPdf contract={d.partContracts[q.slotId]} parts={q.parts} marking={e?.partMarking??[]} resources={pdfResourceEntriesForQuestion(q)} images={d.visualImages}/>}{key&&<Text>Correct answer: {key}</Text>}{e?.answer&&<Text>Answer: {e.answer}</Text>}{e?.allocations?.map((a,i)=><Text key={i}>• {a.label} — {a.marks}</Text>)}{e?.numericalMethod&&<View><Text>Expected answer: {e.numericalMethod.finalAnswer}{e.numericalMethod.units?` ${e.numericalMethod.units}`:""}</Text>{e.numericalMethod.methodSteps.map((step,i)=><Text key={i}>{i+1}. {step.step} — {step.marks}</Text>)}<Text>Accuracy marks: {e.numericalMethod.accuracyMarks}</Text>{e.numericalMethod.tolerance&&<Text>Tolerance: {e.numericalMethod.tolerance}</Text>}</View>}{e?.rubric&&<View style={s.table}>{e.rubric.map((r,i)=><View key={i} style={s.rubricRow} wrap={false}><Text style={[s.cell,s.rubricCriterion]}>{r.criterion}</Text><Text style={[s.cell,s.rubricDescriptor]}>{r.descriptor}</Text><Text style={[s.cell,s.rubricMarks]}>{r.marks}</Text></View>)}</View>}{e?.marking_notes&&<Text>Notes: {e.marking_notes}</Text>}</View>})}</View>)}</Page></Document>; }

function printablePdfDocument<T>(value:T):T {
  if (typeof value === "string") return value.replaceAll("\u2212", "-") as T;
  if (Array.isArray(value)) return value.map(printablePdfDocument) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,printablePdfDocument(entry)])) as T;
  return value;
}

export async function renderExamPdf(document: ExamDocument): Promise<Buffer> { assertExamVisualImagesReady(document); const printable=printablePdfDocument(document); return renderToBuffer(printable.kind === "marking" ? <Marking d={printable}/> : <Student d={printable}/>); }

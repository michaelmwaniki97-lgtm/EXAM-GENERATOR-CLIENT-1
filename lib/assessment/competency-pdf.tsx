import React from "react";
import { Document, Page, View, Text, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import {
  projectCompetencyTask, type CompetencyTask, type CompetencyTaskAuthorization,
} from "./competency-task.ts";
import { isSafeEducationalText } from "./rich-content.ts";
import { learnerSbaReport, type SbaRecord } from "./sba-record.ts";
import type { SchoolBrandingSnapshot } from "../school-branding/core.ts";

export type CompetencyPdfBranding = {
  snapshot: SchoolBrandingSnapshot | null;
  badgeDataUri: string | null;
};

const styles = StyleSheet.create({
  page: { paddingTop: 42, paddingBottom: 52, paddingHorizontal: 44,
    fontFamily: "Times-Roman", fontSize: 10.5, lineHeight: 1.35, color: "#111" },
  title: { fontFamily: "Times-Bold", fontSize: 17, lineHeight: 1.35,
    textAlign: "center", marginTop: 4 },
  subtitle: { textAlign: "center", fontSize: 9, lineHeight: 1.35, marginTop: 4 },
  notice: { fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center" },
  schoolHeader: { textAlign: "center", borderBottomWidth: 0.7,
    borderBottomColor: "#777", paddingBottom: 8, marginBottom: 11 },
  schoolName: { fontFamily: "Times-Bold", fontSize: 13, lineHeight: 1.2,
    textAlign: "center", textTransform: "uppercase" },
  schoolDetail: { fontSize: 8, textAlign: "center", marginTop: 2 },
  section: { fontFamily: "Times-Bold", fontSize: 11, borderBottomWidth: 0.7,
    borderBottomColor: "#333", paddingBottom: 3, marginTop: 16, marginBottom: 6 },
  item: { marginTop: 5 },
  muted: { color: "#444", fontSize: 9 },
  field: { flexDirection: "row", gap: 8, marginTop: 12 },
  fieldLine: { width: "46%", borderBottomWidth: 0.6, borderBottomColor: "#333", height: 14 },
  table: { borderTopWidth: 0.6, borderLeftWidth: 0.6, borderColor: "#333", marginTop: 6 },
  row: { flexDirection: "row" },
  cell: { flexGrow: 1, flexBasis: 0, minHeight: 26, padding: 4,
    borderRightWidth: 0.6, borderBottomWidth: 0.6, borderColor: "#333" },
  cellHead: { fontFamily: "Times-Bold", minHeight: 22 },
  rubric: { marginTop: 8, paddingBottom: 8, borderBottomWidth: 0.4, borderBottomColor: "#999" },
  result: { flexDirection: "row", justifyContent: "space-between", marginTop: 8,
    paddingTop: 8, borderTopWidth: 0.5, borderTopColor: "#999" },
  footer: { position: "absolute", top: 814, left: 44, width: 507,
    fontSize: 8, textAlign: "center", color: "#555" },
});

function Footer() {
  return <View fixed style={styles.footer}><Text
    render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} /></View>;
}

function SchoolHeader({ branding }: { branding?: CompetencyPdfBranding | null }) {
  const school = branding?.snapshot?.enabled ? branding.snapshot : null;
  return <View style={styles.schoolHeader} wrap={false}>
    {school?.badgeId && branding?.badgeDataUri && <Image src={branding.badgeDataUri}
      style={{ width: 52, height: 52, objectFit: "contain", alignSelf: "center", marginBottom: 4 }} />}
    <Text style={styles.schoolName}>{school?.schoolName || "School-based assessment"}</Text>
    {school?.motto && <Text style={styles.schoolDetail}>{school.motto}</Text>}
    {(school?.address || school?.contactDetails) && <Text style={styles.schoolDetail}>
      {[school.address, school.contactDetails].filter(Boolean).join(" · ")}</Text>}
  </View>;
}

function RecordingTable({ columns, rows }: { columns: string[]; rows: string[][] }) {
  return <View style={styles.table}>
    <View style={styles.row} wrap={false}>
      {columns.map((column, index) => <Text key={index} style={[styles.cell, styles.cellHead]}>{column}</Text>)}
    </View>
    {rows.map((row, rowIndex) => <View key={rowIndex} style={styles.row} wrap={false}>
      {row.map((cell, cellIndex) => <Text key={cellIndex} style={styles.cell}>{cell}</Text>)}
    </View>)}
  </View>;
}

function Candidate({ task, authorized, branding }: { task: CompetencyTask;
  authorized: CompetencyTaskAuthorization; branding?: CompetencyPdfBranding | null }) {
  const { candidate } = projectCompetencyTask(task, authorized);
  return <Document title={`${candidate.assessment.title} - learner task`}>
    <Page size="A4" style={styles.page} wrap>
      <Footer />
      <SchoolHeader branding={branding} />
      <Text style={styles.notice}>TEACHER-DEFINED CBC/CBE SCHOOL TASK - NOT AN OFFICIAL KNEC PAPER</Text>
      <Text style={styles.title}>{candidate.assessment.title}</Text>
      <Text style={styles.subtitle}>Grade {candidate.grade} | {candidate.learningAreaName} | {candidate.method}</Text>
      <View style={styles.field}><Text>Learner name:</Text><View style={styles.fieldLine} /></View>
      <View style={styles.field}><Text>Class / stream:</Text><View style={styles.fieldLine} /></View>
      <Text style={styles.section}>Learning outcomes</Text>
      {candidate.outcomes.map(item => <Text key={item.id} style={styles.item}>- {item.text}</Text>)}
      <Text style={styles.section}>Task</Text>
      <Text>{candidate.assessment.candidateTask}</Text>
      {candidate.laboratory && <>
        <Text style={styles.section}>Materials and safety</Text>
        {candidate.laboratory.materials.map((item, index) =>
          <Text key={index} style={styles.item}>- {item}</Text>)}
        {candidate.laboratory.safetyInstructions.map((item, index) =>
          <Text key={index} style={styles.item}>Safety: {item}</Text>)}
        <Text style={styles.section}>Procedure</Text>
        {candidate.laboratory.procedure.map((item, index) =>
          <Text key={index} style={styles.item}>{index + 1}. {item}</Text>)}
        <View wrap={false}>
          <Text style={styles.section}>Record your results</Text>
          <RecordingTable columns={candidate.laboratory.recording.columns}
            rows={candidate.laboratory.recording.rows} />
        </View>
        <View wrap={false}>
          <Text style={styles.section}>Interpret your results</Text>
          {candidate.laboratory.interpretationPrompts.map((item, index) =>
            <Text key={index} style={styles.item}>{index + 1}. {item}</Text>)}
          <View style={{ marginTop: 7 }}>
            {Array.from({ length: candidate.laboratory.interpretationResponseLines }, (_, index) =>
              <View key={index} style={{ height: 21, borderBottomWidth: 0.4,
                borderBottomColor: "#777" }} wrap={false} />)}
          </View>
        </View>
      </>}
      <Text style={styles.section}>Evidence to provide</Text>
      {candidate.evidenceRequirements.map(item => <Text key={item.id} style={styles.item}>
        - {item.label}{item.optional ? " (optional)" : ""} ({item.medium.replaceAll("_", " ")}; {item.collector} collected)
      </Text>)}
      {candidate.assessment.evidenceInstructions.map((item, index) =>
        <Text key={index} style={styles.item}>{index + 1}. {item}</Text>)}
      <Text style={styles.section}>Assessment criteria</Text>
      {candidate.assessment.criteria.map(item => <Text key={item.id} style={styles.item}>
        {item.label} - {item.maxMarks} marks
      </Text>)}
      <Text style={[styles.muted, { marginTop: 12 }]}>Total attainable: {candidate.assessment.totalMarks} marks.</Text>
    </Page>
  </Document>;
}

function Assessor({ task, authorized, branding }: { task: CompetencyTask;
  authorized: CompetencyTaskAuthorization; branding?: CompetencyPdfBranding | null }) {
  const { teacher } = projectCompetencyTask(task, authorized);
  return <Document title={`${teacher.assessment.title} - assessor guide`}>
    <Page size="A4" style={styles.page} wrap>
      <Footer />
      <SchoolHeader branding={branding} />
      <Text style={styles.notice}>TEACHER COPY - SCHOOL TASK ASSESSOR GUIDE</Text>
      <Text style={styles.title}>{teacher.assessment.title}</Text>
      <Text style={styles.subtitle}>Grade {teacher.grade} | {teacher.learningAreaName} | {teacher.method}</Text>
      <Text style={styles.section}>Selected curriculum and provenance</Text>
      {teacher.curriculum.map(item => <View key={item.id} style={styles.item} wrap={false}>
        <Text>{teacher.outcomes.find(outcome => outcome.id === item.id)?.text}</Text>
        <Text style={styles.muted}>Source Grade {item.sourceGrade}; strand {item.strandId}; sub-strand {item.subStrandId}; {item.sourceRef ?? "source reference unavailable"}; {item.verificationStatus}</Text>
      </View>)}
      <Text style={styles.section}>Assessor guidance</Text>
      <Text>{teacher.assessment.teacherGuidance}</Text>
      {teacher.laboratory && <>
        <Text style={styles.section}>Preparation and expected observations</Text>
        {teacher.laboratory.teacherPreparation.map((item, index) =>
          <Text key={index} style={styles.item}>Preparation: {item}</Text>)}
        {teacher.laboratory.expectedObservations.map((item, index) =>
          <Text key={index} style={styles.item}>Expected: {item}</Text>)}
      </>}
      <Text style={styles.section}>Evidence and rubric</Text>
      {teacher.assessment.criteria.map(item => <View key={item.id} style={styles.rubric} wrap={false}>
        <Text style={{ fontFamily: "Times-Bold" }}>{item.label} - {item.maxMarks} marks</Text>
        <Text>Evidence: {item.observableEvidence}</Text>
        {item.levels.map(level => <Text key={level.score} style={styles.item}>
          {level.score}/{item.maxMarks}: {level.descriptor}
        </Text>)}
        <Text style={styles.muted}>Record evidence: {teacher.evidenceRequirements
          .filter(requirement => requirement.criterionIds.includes(item.id))
          .map(requirement => requirement.label).join("; ")}</Text>
      </View>)}
      <Text style={[styles.muted, { marginTop: 12 }]}>Total attainable: {teacher.assessment.totalMarks} marks. Record evidence, scored descriptors and teacher feedback in the SBA record.</Text>
    </Page>
  </Document>;
}

export async function renderCompetencyTaskPdf(task: CompetencyTask,
  authorization: CompetencyTaskAuthorization, view: "candidate" | "assessor",
  branding?: CompetencyPdfBranding | null): Promise<Buffer> {
  return renderToBuffer(view === "candidate"
    ? <Candidate task={task} authorized={authorization} branding={branding} />
    : <Assessor task={task} authorized={authorization} branding={branding} />);
}

/** Learner feedback includes scored criteria but no evidence IDs or assessor rubric. */
export async function renderSbaLearnerReportPdf(task: CompetencyTask,
  authorization: CompetencyTaskAuthorization, record: SbaRecord,
  learnerLabel: string, branding?: CompetencyPdfBranding | null): Promise<Buffer> {
  if (!isSafeEducationalText(learnerLabel, 160))
    throw new Error("A valid learner name or code is required for the report.");
  const report = learnerSbaReport(task, authorization, record);
  return renderToBuffer(<Document title={`${report.taskTitle} - learner feedback`}>
    <Page size="A4" style={styles.page} wrap>
      <Footer />
      <SchoolHeader branding={branding} />
      <Text style={styles.notice}>TEACHER-DEFINED CBC/CBE SCHOOL ASSESSMENT FEEDBACK</Text>
      <Text style={styles.title}>{report.taskTitle}</Text>
      <Text style={styles.subtitle}>Grade {report.grade} | {report.learningAreaName} | {report.method}</Text>
      <Text style={[styles.item, { marginTop: 18 }]}>Learner: {learnerLabel}</Text>
      <Text style={styles.section}>Assessment result</Text>
      <Text>{report.awardedMarks} of {report.attainableMarks} marks</Text>
      <Text style={styles.section}>Criteria and feedback</Text>
      {report.criteria.map(item => <View key={item.criterionId}>
        <View style={styles.result} wrap={false}>
          <Text style={{ fontFamily: "Times-Bold", maxWidth: "78%" }}>{item.criterion}</Text>
          <Text>{item.awardedMarks} / {item.maxMarks}</Text>
        </View>
        <Text style={[styles.item, { marginBottom: 5 }]}>{item.feedback}</Text>
      </View>)}
      <Text style={styles.section}>Teacher feedback</Text>
      <Text>{report.teacherFeedback}</Text>
      <Text style={[styles.muted, { marginTop: 18 }]}>This is a school task feedback report, not an official KNEC result.</Text>
    </Page>
  </Document>);
}

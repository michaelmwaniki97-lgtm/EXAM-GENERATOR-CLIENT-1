import {
  educationSystemLabel,
  examStructureLabel,
  getSchoolAssessmentType,
  resolveAssessmentRules,
  type AssessmentContext,
} from "@/lib/assessment/rules";
import { BlueprintSummary } from "./blueprint-summary";
import { SectionSourceEditor } from "./section-source-editor";
import type { SourceReadiness } from "./source-readiness-state";
import type { SourceGradeBooks, Strand, WizardData } from "./types";

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-normal text-foreground/65">{label}</span>
      <span className="text-sm font-semibold text-foreground sm:text-right">
        {value}
      </span>
    </div>
  );
}

export function StepReview({ data, strands, sourceGradeBooks = [], onChange, onReadinessChange, onSaveDraft, savingDraft, loadingDraft, draftMessage }: { data: WizardData; strands: Strand[]; sourceGradeBooks?: SourceGradeBooks[]; onChange: (patch: Partial<WizardData>) => void; onReadinessChange: (value: SourceReadiness) => void; onSaveDraft: () => void; savingDraft: boolean; loadingDraft: boolean; draftMessage: string | null }) {
  const context: AssessmentContext = {
    educationSystem: data.educationSystem || "CBC",
    level: data.level,
    gradeName: data.gradeName,
    subjectName: data.subjectName,
  };
  const assessmentType = getSchoolAssessmentType(data.examType);
  const assessmentRules = resolveAssessmentRules(
    context,
    data.examType,
    data.examStructure
  );
  const componentRule = assessmentRules.officialComponentRule;
  const component = componentRule?.components.find(
    (candidate) => candidate.id === data.componentId
  );
  const isKjseaPractice = data.examStructure === "kjsea_style";
  const selectedStrands = strands
    .map((strand) => ({
      ...strand,
      selectedSubStrands: strand.sub_strands.filter((subStrand) =>
        data.topicIds.includes(subStrand.id)
      ),
    }))
    .filter((strand) => strand.selectedSubStrands.length > 0);
  const selectedTopicCount = selectedStrands.reduce(
    (total, strand) => total + strand.selectedSubStrands.length,
    0
  );
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Review your exam plan</h2>
        <p className="mt-1 text-sm font-normal text-foreground/65">
          Check every setting before generating the teacher-review draft.
        </p>
      </div>

      <SectionSourceEditor data={data} strands={strands} sourceGradeBooks={sourceGradeBooks} onChange={onChange} onReadinessChange={onReadinessChange} />
      <div className="flex flex-col items-start gap-2">
  <button
    type="button"
    onClick={onSaveDraft}
    disabled={savingDraft || loadingDraft || !data.sectionSourceAssignments?.length}
    className="min-h-11 rounded border border-accent px-4 text-sm font-semibold disabled:opacity-40"
  >
    {savingDraft ? "Saving plan…" : "Save exam plan"}
  </button>
  {!data.sectionSourceAssignments?.length && (
    <p className="text-sm text-foreground/65">
      Assign sources to your paper sections above to enable saving this plan.
    </p>
  )}
  {draftMessage && <p role="status" className="text-sm">{draftMessage}</p>}
</div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Class details</h3>
        <ReviewRow
          label="Education system"
          value={data.educationSystem ? educationSystemLabel(data.educationSystem) : "—"}
        />
        <ReviewRow label="Education level" value={data.level} />
        <ReviewRow label="Grade / Form" value={data.gradeName} />
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Subject</h3>
        <ReviewRow label="Subject" value={data.subjectName} />
        {data.paperTitle && <ReviewRow label="Paper title" value={data.paperTitle} />}
        {data.textbookName && (
          <ReviewRow label={`${data.gradeName} reference textbook`} value={data.textbookName} />
        )}
        {(data.additionalTextbooks ?? []).map(source => {
          const grade = sourceGradeBooks.find(item => item.gradeId === source.gradeId);
          const book = grade?.textbooks.find(item => item.id === source.textbookId);
          return <ReviewRow key={source.gradeId} label={`${grade?.gradeName ?? "Earlier grade"} reference textbook`} value={book?.name ?? "Source unavailable"} />;
        })}
        <ReviewRow label="Source mode" value={data.sourceMode === "teacher_scan" ? "Confirmed scanned learning material" : "Authorized textbook"} />
        {data.sourceMode === "teacher_scan" && <><ReviewRow label="Scan package" value={data.scanPackageTitle ?? data.scanSessionId ?? "Not selected"}/><ReviewRow label="Confirmed revision" value={data.scanEvidenceRevision ? String(data.scanEvidenceRevision) : "Not selected"}/><ReviewRow label="Teacher instructions" value={data.scanAssessmentInstructions || "None supplied"}/><ReviewRow label="Selected evidence" value={data.scanEvidenceSummary || "No summary available"}/></>}
      </div>

      <div className="border-y border-border py-5">
        <h3 className="font-semibold">Classroom scope</h3>
        <ReviewRow label="Taught areas" value={strands.flatMap(s=>s.sub_strands).filter(t=>(data.taughtTopicIds ?? data.topicIds).includes(t.id)).map(t=>t.name).join(", ")} />
        <ReviewRow label="Scope detail" value={data.scopeDescription || "Selected taught areas"} />
        <ReviewRow label="Excluded" value={[strands.flatMap(s=>s.sub_strands).filter(t=>data.topicIds.includes(t.id)&&!(data.taughtTopicIds ?? data.topicIds).includes(t.id)).map(t=>t.name).join(", "),data.scopeExclusions].filter(Boolean).join("; ") || "No additional exclusions"} />
        <ReviewRow label="Private notes" value={data.noteTitles?.join(", ") || "None selected"} />
        <p className="mt-3 text-xs text-foreground/65">Source availability is rechecked before saving. Development samples are not Client1-authorized publisher content.</p>
      </div>
      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Assessment</h3>
        <ReviewRow
          label="Assessment type"
          value={assessmentType?.label ?? "—"}
        />
        <ReviewRow
          label="Structure"
          value={examStructureLabel(data.examStructure, data.examType)}
        />
        {component && (
          <>
            <ReviewRow
              label={`${isKjseaPractice ? "KJSEA" : "KCSE"}-style component`}
              value={component.label}
            />
            <ReviewRow label="Paper code" value={component.paperCode} />
            <ReviewRow
              label="Component type"
              value={
                component.componentType === "PRACTICAL"
                  ? "Practical"
                  : "Written"
              }
            />
            <ReviewRow
              label={`Verified ${isKjseaPractice ? "KJSEA" : "KCSE"} duration`}
              value={`${component.durationMinutes} minutes`}
            />
          </>
        )}
        {!component && componentRule?.verificationStatus === "SOURCE_REQUIRED" && (
          <ReviewRow
            label="Official paper / component"
            value="Not configured — authoritative source required"
          />
        )}
        {data.gradeName === "Form 3" &&
          data.examStructure === "kcse_style" &&
          component && (
            <p className="mt-3 rounded-lg bg-accent/5 px-3 py-2 text-xs leading-relaxed text-foreground/70">
              Uses a verified KCSE component identity and duration for school
              practice. Exact marks, sections and question counts remain unknown.
              This is not an official Form 3 KNEC examination.
            </p>
          )}
        {isKjseaPractice && component && (
          <p className="mt-3 rounded-lg bg-accent/5 px-3 py-2 text-xs leading-relaxed text-foreground/70">
            This is school-generated KJSEA-style practice material using a verified
            KJSEA profile. It is not issued or endorsed by KNEC.
          </p>
        )}
        <ReviewRow label="Term" value={data.term} />
        {data.year && <ReviewRow label="Year" value={String(data.year)} />}
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="mb-3 text-sm font-semibold text-foreground">
          Curriculum coverage ({selectedTopicCount} selected)
        </h3>
        <div className="flex flex-col gap-4">
          {selectedStrands.map((strand) => (
            <div key={strand.id}>
              <p className="text-sm font-semibold text-foreground">{strand.source_grade_name ? `${strand.source_grade_name} · ` : ""}{strand.name}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {strand.selectedSubStrands.map((subStrand) => (
                  <span
                    key={subStrand.id}
                    className="rounded-md border border-accent/20 bg-accent/5 px-2.5 py-1 text-xs font-medium text-foreground/75"
                  >
                    {subStrand.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Paper settings</h3>
        <ReviewRow label="Difficulty" value={data.difficulty} />
        <ReviewRow label="Total marks" value={data.marks ? String(data.marks) : "—"} />
        <ReviewRow
          label="Duration"
          value={data.duration ? `${data.duration} minutes` : "—"}
        />
      </div>

      <BlueprintSummary data={data} strands={strands} />

      <p className="rounded-lg border border-accent/20 bg-accent/5 px-4 py-3 text-xs leading-relaxed text-foreground/70">
        The generated exam is a draft. A teacher must review, edit or regenerate where
        necessary, and approve it before use.
      </p>
    </div>
  );
}

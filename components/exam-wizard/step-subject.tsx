import type { Subject, Textbook, WizardData } from "./types";
import { labelClass, selectClass } from "@/components/ui/field-styles";

export function StepSubject({
  data,
  onChange,
  subjects,
  textbooks,
  loadingSubjects,
  loadingTextbooks,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
  subjects: Subject[];
  textbooks: Textbook[];
  loadingSubjects: boolean;
  loadingTextbooks: boolean;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Subject</h2>
        <p className="mt-1 text-sm font-normal text-foreground/65">
          Choose a subject for {data.gradeName}, then select an authorized
          textbook or reviewed scan-evidence source.
        </p>
      </div>

      <fieldset>
        <legend className={labelClass}>Generation source</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="rounded-lg border border-border p-3 text-sm">
            <input className="mr-2" type="radio" name="sourceMode" checked={(data.sourceMode ?? "textbook") === "textbook"} onChange={() => onChange({ sourceMode: "textbook", scanSessionId: undefined, scanEvidenceRevision: undefined, scanPackageTitle: undefined, scanAssessmentInstructions: undefined, scanEvidenceSummary: undefined })} />
            <span className="font-medium">Textbook</span>
            <span className="mt-1 block text-xs text-foreground/65">Use an authorized ready textbook, its hierarchy, retrieval, and visual evidence.</span>
          </label>
          <label className="rounded-lg border border-border p-3 text-sm">
            <input className="mr-2" type="radio" name="sourceMode" checked={data.sourceMode === "teacher_scan"} onChange={() => onChange({ sourceMode: "teacher_scan", textbookId: "", textbookName: "", topicIds: [], bookTopicIds: [], taughtTopicIds: [], scopeConfirmed: false })} />
            <span className="font-medium">Pictures / scanned pages</span>
            <span className="mt-1 block text-xs text-foreground/65">Use a reviewed Scan-to-Exam package. A textbook and manual curriculum scope are not required.</span>
          </label>
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="subject" className={labelClass}>
            Subject <span className="text-accent">*</span>
          </label>
          <select
            id="subject"
            className={selectClass}
            value={data.subjectId}
            disabled={loadingSubjects}
            onChange={(event) => {
              const subject = subjects.find(
                (candidate) => candidate.id === event.target.value
              );
              onChange({
                subjectId: subject?.id ?? "",
                subjectName: subject?.name ?? "",
              });
            }}
          >
            <option value="">
              {loadingSubjects ? "Loading..." : "Select a subject"}
            </option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
          {!loadingSubjects && subjects.length === 0 && (
            <p className="mt-1.5 text-xs font-normal text-foreground/65">
              No subjects are available for {data.gradeName}.
            </p>
          )}
        </div>

        {data.sourceMode !== "teacher_scan" && <div>
          <label htmlFor="textbook" className={labelClass}>
            Primary textbook (required)
          </label>
          <select
            id="textbook"
            className={selectClass}
            value={data.textbookId}
            disabled={!data.subjectId || loadingTextbooks}
            onChange={(event) => {
              const textbook = textbooks.find(
                (candidate) => candidate.id === event.target.value
              );
              onChange({
                textbookId: textbook?.id ?? "",
                textbookName: textbook?.name ?? "",
              });
            }}
          >
            <option value="">
              {loadingTextbooks
                ? "Loading..."
                : textbooks.length === 0 && data.subjectId
                  ? "No ready textbook — generation unavailable"
                  : "Select a ready textbook"}
            </option>
            {textbooks.map((textbook) => (
              <option key={textbook.id} value={textbook.id}>
                {textbook.name}{textbook.development_only ? " — DEVELOPMENT SAMPLE ONLY" : ""}
                {textbook.publisher ? ` (${textbook.publisher})` : ""}
              </option>
            ))}
          </select>
        </div>}

        {data.sourceMode === "teacher_scan" && (
          <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-foreground/75">
            <p className="font-medium">Reviewed Scan-to-Exam evidence</p>
            <p className="mt-1 text-xs text-foreground/65">
              Select and review a teacher-owned scan package in the Scan-to-Exam step. A ready textbook and manual topic selection are not required for this source.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

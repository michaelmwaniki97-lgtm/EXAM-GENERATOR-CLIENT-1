"use client";

import {
  examStructureLabel,
  componentDisplayName,
  getSchoolAssessmentType,
  kpseaPracticeDuration,
  resolveApplicableAssessmentComponents,
  resolveAssessmentRules,
  resolveTeacherDefinedCbcComponents,
  type AssessmentContext,
  type ExamStructure,
  type SchoolAssessmentTypeId,
} from "@/lib/assessment/rules";
import type { WizardData } from "./types";
import { inputClass, labelClass, selectClass } from "@/components/ui/field-styles";
import { PrescribedTextSelector } from "./prescribed-text-selector";

export function StepAssessment({
  data,
  onChange,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
}) {
  const context: AssessmentContext = {
    educationSystem: data.educationSystem || "CBC",
    level: data.level,
    gradeName: data.gradeName,
    subjectName: data.subjectName,
  };
  const rules = resolveAssessmentRules(
    context,
    data.examType,
    data.examStructure
  );
  const selectedType = getSchoolAssessmentType(data.examType);
  const componentRule = rules.officialComponentRule;
  const applicableComponents = resolveApplicableAssessmentComponents(
    context,
    data.examType,
    data.examStructure
  );
  const verifiedComponents = applicableComponents.map((entry) => entry.component);
  const teacherDefinedComponents = resolveTeacherDefinedCbcComponents(
    context,
    data.examType
  );
  const generationReadyTeacherComponents = teacherDefinedComponents.filter(
    (component) => component.category === "WRITTEN" || component.category === "SBA_WRITTEN"
  );
  const selectedComponentEntry = applicableComponents.find(
    (entry) => entry.component.id === data.componentId
  );
  const selectedComponent = selectedComponentEntry?.component;
  const selectedTeacherComponent = teacherDefinedComponents.find(
    (component) => component.id === data.componentId
  );
  const selectedCanonicalComponent = selectedComponent ?? selectedTeacherComponent;
  const teacherCustomized = data.assessmentGenerationMode === "teacher_customized";
  const showTeacherDefinedComponents =
    data.examStructure === "standard" && teacherCustomized && teacherDefinedComponents.length > 0;
  const isKjseaPractice = data.examStructure === "kjsea_style";
  const showSchoolMcqChoice = Boolean(data.examType) && data.examStructure === "standard" && data.examType !== "kpsea_practice" && data.examType !== "kjsea_practice" && (!selectedCanonicalComponent || selectedCanonicalComponent.source === "teacher_defined" && ["WRITTEN", "SBA_WRITTEN"].includes(selectedCanonicalComponent.category));

  const selectAssessmentType = (value: string) => {
    const type = getSchoolAssessmentType(value);
    if (!type) {
      onChange({
        examType: "",
        examStructure: "standard",
        componentId: "",
        marks: null,
        duration: null,
      });
      return;
    }

    const nextRules = resolveAssessmentRules(context, type.id);
    const nextComponentRule = resolveAssessmentRules(
      context,
      type.id,
      nextRules.defaultExamStructure
    ).officialComponentRule;
    const soleComponent = nextComponentRule?.components.length === 1
      ? nextComponentRule.components[0]
      : null;
    onChange({
      examType: type.id as SchoolAssessmentTypeId,
      examStructure: nextRules.defaultExamStructure,
      componentId: soleComponent?.id ?? "",
      marks: soleComponent?.officialMarks ?? type.defaultMarks,
      duration: soleComponent?.durationMinutes ?? (type.id === "kpsea_practice" ? kpseaPracticeDuration(data.subjectName) : type.defaultDuration),
    });
  };

  const selectExamStructure = (value: string) => {
    const structure = value as ExamStructure;
    if (!rules.allowedExamStructures.includes(structure)) return;

    onChange({
      examStructure: structure,
      componentId: "",
      duration: selectedType?.defaultDuration ?? data.duration,
    });
  };

  const selectComponent = (componentId: string) => {
    const component = verifiedComponents.find(
      (candidate) => candidate.id === componentId
    );
    const teacherComponent = generationReadyTeacherComponents.find(
      (candidate) => candidate.id === componentId
    );
    onChange({
      componentId: component?.id ?? teacherComponent?.id ?? "",
      marks: component?.officialMarks ?? data.marks,
      duration: component?.durationMinutes ?? data.duration,
    });
  };

  const selectGenerationMode = (mode: "official_format" | "teacher_customized") => {
    onChange({ assessmentGenerationMode: mode });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">
          Assessment type &amp; term
        </h2>
        <p className="mt-1 text-sm font-normal text-foreground/65">
          These are school/application formats. They are not described as universal
          KICD assessment categories.
        </p>
        {data.sourceMode === "teacher_scan" && <p className="mt-3 rounded border border-accent/20 bg-accent/5 p-3 text-sm text-foreground/75">The paper sections are set by this assessment choice and the marks and duration on the next step. Assign reviewed scan pages and section instructions at the top of Review (Step 7).</p>}
      </div>

      {data.examStructure === "standard" && teacherDefinedComponents.length > 0 && (
        <fieldset className="rounded-lg border border-border p-4">
          <legend className={labelClass}>Assessment generation mode</legend>
          <label className="mr-5 text-sm">
            <input className="mr-2" type="radio" checked={!teacherCustomized} onChange={() => selectGenerationMode("official_format")} />
            Standard school assessment
          </label>
          <label className="text-sm">
            <input className="mr-2" type="radio" checked={teacherCustomized} onChange={() => selectGenerationMode("teacher_customized")} />
            Teacher-Customized CBC/CBE
          </label>
          <p className="mt-2 text-xs text-foreground/65">
            Teacher-Customized components are classroom assessment categories, not official KNEC national papers. Written assessments and SBA written tools are currently generation-ready.
          </p>
        </fieldset>
      )}

      {showSchoolMcqChoice && (
        <fieldset className="rounded-lg border border-border p-4">
          <legend className={labelClass}>School question format</legend>
          <label className="mr-5 text-sm"><input className="mr-2" type="radio" checked={(data.schoolMcqMode ?? "written") === "written"} onChange={() => onChange({ schoolMcqMode: "written" })} />Written questions</label>
          <label className="text-sm"><input className="mr-2" type="radio" checked={data.schoolMcqMode === "mcq"} onChange={() => onChange({ schoolMcqMode: "mcq" })} />Multiple-choice questions</label>
          <label className="ml-5 text-sm"><input className="mr-2" type="radio" checked={data.schoolMcqMode === "mixed"} onChange={() => onChange({ schoolMcqMode: "mixed", schoolMcqCount: data.schoolMcqCount ?? Math.min(10, Math.max(1, (data.marks ?? 20) - 1)) })} />Mixed MCQ and written</label>
          {data.schoolMcqMode === "mixed" && <div className="mt-3"><label htmlFor="schoolMcqCount" className={labelClass}>Number of one-mark MCQs in Section A</label><input id="schoolMcqCount" type="number" min={1} max={Math.min(100, Math.max(1, (data.marks ?? 2) - 1))} step={1} className={inputClass} value={data.schoolMcqCount ?? ""} onChange={event => onChange({ schoolMcqCount: event.target.value === "" ? undefined : Number(event.target.value) })} /><p className="mt-1 text-xs text-foreground/65">Section B receives the remaining {(data.marks ?? 0) - (data.schoolMcqCount ?? 0)} marks. Choose fewer MCQs than total marks.</p></div>}
          <p className="mt-2 text-xs text-foreground/65">Each MCQ is one mark with four school-convention options and a separate school answer sheet. This does not claim a KNEC paper format.</p>
        </fieldset>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="assessmentType" className={labelClass}>
            Assessment type <span className="text-accent">*</span>
          </label>
          <select
            id="assessmentType"
            className={selectClass}
            value={data.examType}
            onChange={(event) => selectAssessmentType(event.target.value)}
          >
            <option value="">Select an assessment type</option>
            {rules.allowedAssessmentTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </select>
          {selectedType && (
            <p className="mt-1.5 text-xs text-foreground/65">
              {selectedType.description}
            </p>
          )}
        </div>

        {rules.allowedExamStructures.length > 1 && (
          <div>
            <label htmlFor="examStructure" className={labelClass}>
              Exam structure <span className="text-accent">*</span>
            </label>
            <select
              id="examStructure"
              className={selectClass}
              value={data.examStructure}
              onChange={(event) => selectExamStructure(event.target.value)}
            >
              {rules.allowedExamStructures.map((structure) => (
                <option key={structure} value={structure}>
                  {examStructureLabel(structure, data.examType)}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-foreground/65">
              KCSE-style uses a verified KCSE component identity and duration for
              school practice. Exact marks and paper structure remain unknown unless
              separately verified; this is not an official KNEC examination.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="term" className={labelClass}>
            Term <span className="text-accent">*</span>
          </label>
          <select
            id="term"
            className={selectClass}
            value={data.term}
            onChange={(event) =>
              onChange({ term: event.target.value as WizardData["term"] })
            }
          >
            <option value="">Select a term</option>
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
          </select>
          <p className="mt-1.5 text-xs text-foreground/65">
            Term records the school period; it does not determine curriculum coverage.
          </p>
        </div>

        <div>
          <label htmlFor="year" className={labelClass}>
            Year
          </label>
          <input
            id="year"
            type="number"
            className={inputClass}
            value={data.year ?? ""}
            onChange={(event) =>
              onChange({
                year: event.target.value ? Number(event.target.value) : null,
              })
            }
          />
        </div>

        {(data.examStructure === "kcse_style" || data.examStructure === "kjsea_style") &&
          verifiedComponents.length > 1 && (
          <div>
            <label htmlFor="component" className={labelClass}>
              {isKjseaPractice ? "KJSEA" : "KCSE"}-style paper / component
              {componentRule?.componentSelectionRequired && (
                <span className="text-accent"> *</span>
              )}
            </label>
            <select
              id="component"
              className={selectClass}
              value={data.componentId}
              onChange={(event) => selectComponent(event.target.value)}
            >
              <option value="">Select a verified practice component</option>
              {applicableComponents.map(({ component, activationStatus }) => (
                <option key={component.id} value={component.id} disabled={isKjseaPractice && activationStatus !== "ACTIVE"}>
                  {componentDisplayName(component)} · {component.paperCode} ·{" "}
                  {component.durationMinutes} minutes · {activationStatus === "ACTIVE" ? "profile active" : "identity/duration verified"}
                </option>
              ))}
            </select>
            {selectedComponent && (
              <p className="mt-1.5 text-xs text-foreground/65">
                {componentDisplayName(selectedComponent)} · {selectedComponent.paperCode} ·
                verified duration {selectedComponent.durationMinutes} minutes
              </p>
            )}
            {selectedComponentEntry && (
              <p className="mt-1 text-xs text-foreground/65">
                {selectedComponentEntry.availabilityNote}
              </p>
            )}
            {isKjseaPractice && selectedComponentEntry?.activationStatus === "ACTIVE" && (
              <p className="mt-1 text-xs text-foreground/65">Continue will return to Curriculum once so you can review the verified Grade 7–9 source scope and select only taught areas.</p>
            )}
          </div>
        )}

        {showTeacherDefinedComponents && (
          <div>
            <label htmlFor="teacherDefinedComponent" className={labelClass}>
              Classroom assessment component <span className="text-accent">*</span>
            </label>
            <select
              id="teacherDefinedComponent"
              className={selectClass}
              value={data.componentId}
              onChange={(event) => selectComponent(event.target.value)}
            >
              <option value="">Select a teacher-defined component</option>
              {teacherDefinedComponents.map((component) => {
                const generationReady = component.category === "WRITTEN" || component.category === "SBA_WRITTEN";
                return (
                  <option key={component.id} value={component.id} disabled={!generationReady}>
                    {component.label} · {component.deliveryMode.toLowerCase()} · {generationReady ? "generation-ready" : "task/rubric contract required"}
                  </option>
                );
              })}
            </select>
            {selectedTeacherComponent && (
              <p className="mt-1.5 text-xs text-foreground/65">
                {selectedTeacherComponent.availabilityNote}
              </p>
            )}
          </div>
        )}
      </div>

      {selectedComponent && (
        <fieldset className="rounded-lg border border-border p-4">
          <legend className={labelClass}>Paper generation mode</legend>
          <label className="mr-5 text-sm"><input className="mr-2" type="radio" checked={(data.assessmentGenerationMode ?? "official_format") === "official_format"} onChange={() => selectGenerationMode("official_format")} />Official Format</label>
          <label className="text-sm"><input className="mr-2" type="radio" checked={data.assessmentGenerationMode === "teacher_customized"} onChange={() => selectGenerationMode("teacher_customized")} />Teacher-Customized</label>
          <p className="mt-2 text-xs text-foreground/65">Official Format requires a verified paper structure. Teacher-Customized keeps this paper’s verified identity and delivery mode, but uses teacher-selected marks, duration and scope and is not an official KNEC paper.</p>
        </fieldset>
      )}

      {selectedCanonicalComponent?.deliveryMode === "PRACTICAL" && data.assessmentGenerationMode === "teacher_customized" && (
        <label className={labelClass}>Candidate-facing practical task specification
          <textarea className={`${inputClass} mt-1`} rows={5} maxLength={2000} value={data.practicalTaskSpecification ?? ""} onChange={(event) => onChange({ practicalTaskSpecification: event.target.value })} placeholder="Describe the practical activity, apparatus/materials or specimens, observations or measurements, data table/results, and what candidates must do. Do not include confidential teacher preparation notes." />
          <span className="mt-1 block text-xs text-foreground/65">Required for a customized practical unless you use reviewed scan evidence. This text is candidate-facing; keep confidential preparation material out.</span>
        </label>
      )}

      <PrescribedTextSelector data={data} componentCode={selectedComponent?.paperCode ?? null} onChange={onChange} />

      {componentRule?.verificationStatus === "VERIFIED" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
          <p className="text-sm font-semibold text-emerald-900">
            {isKjseaPractice
              ? "Verified KJSEA practice profile"
              : "Verified KCSE component identity and duration"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-800">
            {isKjseaPractice
              ? "This configures school-generated KJSEA-style practice material using a verified KJSEA profile. It is not issued or endorsed by KNEC."
              : data.gradeName === "Form 3"
              ? "Uses a verified KCSE component identity and duration for school practice. Exact marks, sections and question counts remain unknown. This is not an official Form 3 KNEC examination."
              : data.examType === "mock"
                ? "This configures a KCSE-style Form 4 Mock using a verified component identity and duration; exact marks, sections and question counts remain unknown. It is not an official KNEC examination."
                : "This configures a KCSE-style school End Term paper using a verified component identity and duration; exact marks, sections and question counts remain unknown. It is not administered by KNEC."}{" "}
            Source: {componentRule.source?.title} (
            {componentRule.source?.reference}).
          </p>
        </div>
      )}

      {componentRule?.verificationStatus === "SOURCE_REQUIRED" && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            Official paper/component rule: source required
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-800">
            {componentRule.note} No official Paper 1, Paper 2, Paper 3, practical,
            oral, project, or SBA choice is being inferred.
          </p>
        </div>
      )}

      {selectedType && (
        <p className="text-xs text-foreground/65">
          {data.examStructure === "kcse_style"
            ? "Total marks remain teacher-configurable where the exact official total is unknown. The verified component duration is fixed."
            : data.examStructure === "kjsea_style"
              ? "Verified KJSEA component marks and duration are fixed for this school-generated practice paper."
            : "Marks and duration remain teacher-configurable for this school examination."}
        </p>
      )}
    </div>
  );
}

"use client";
import { generationIdentity, generationStorageKey, recoverGeneration } from "./generation-identity";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, FileCheck } from "lucide-react";
import { generateExam } from "@/app/actions/exams";
import { getConfirmedScanPackage } from "@/app/actions/scan-to-exam";
import { discardSectionSourceDraft, loadSectionSourceDraft, saveSectionSourceDraft } from "@/app/actions/section-source-drafts";
import { listWizardGrades } from "@/app/actions/catalog";
import {
  listActiveCurriculumGradeIds,
  listAssessmentCurriculum,
  listWizardSubjects,
} from "@/app/actions/curriculum";
import { listReadyTextbooks } from "@/app/actions/database-rpc";
import { listTextbookCoveredCurriculum } from "@/app/actions/textbook-coverage";
import {
  inferEducationSystem,
  isSupportedNewExamGrade,
  resolveAssessmentRules,
  resolveTeacherDefinedCbcComponents,
  type AssessmentContext,
} from "@/lib/assessment/rules";
import { validateAssessmentSelection } from "@/lib/assessment/validation";
import { orderActiveCurriculum, type CurriculumStrandRow } from "@/lib/curriculum/exam-selection";
import { isSeniorSchoolGrade } from "@/lib/curriculum/senior-school";
import { ProgressBar } from "./progress-bar";
import { StepClassDetails } from "./step-class-details";
import { StepSubject } from "./step-subject";
import { StepTeachingNotes } from "./step-teaching-notes";
import { StepAssessment } from "./step-assessment";
import { StepTopics } from "./step-topics";
import { StepSettings } from "./step-settings";
import { StepReview } from "./step-review";
import { generationReadinessBlock, type SourceReadiness } from "./source-readiness-state";
import { canProceedWizardStep, transitionWizardData } from "./state";
import {
  EMPTY_WIZARD_DATA,
  STEP_LABELS,
  type BookTopic,
  type Grade,
  type Strand,
  type Subject,
  type SourceGradeBooks,
  type Textbook,
  type TopicSelectionMode,
  type WizardData,
} from "./types";

function assessmentContext(data: WizardData): AssessmentContext | null {
  if (
    !data.educationSystem ||
    !data.level ||
    !data.gradeName ||
    !data.subjectName
  ) {
    return null;
  }
  return {
    educationSystem: data.educationSystem,
    level: data.level,
    gradeName: data.gradeName,
    subjectName: data.subjectName,
  };
}
function canProceed(step: number, data: WizardData): boolean {
  if (!canProceedWizardStep(step, data)) return false;
  if (step !== 5) return true;

  const context = assessmentContext(data);
  if (!context) return false;
  const rules = resolveAssessmentRules(
    context,
    data.examType,
    data.examStructure
  );
  return (
    validateAssessmentSelection({
      assessmentTypeId: data.examType,
      examStructureId: data.examStructure,
      componentId: data.componentId,
      allowedAssessmentTypeIds: rules.allowedAssessmentTypes.map((type) => type.id),
      componentRule: rules.officialComponentRule,
      allowedExamStructureIds: rules.allowedExamStructures,
      teacherDefinedComponentIds: resolveTeacherDefinedCbcComponents(context, data.examType).map((component) => component.id),
      allowTeacherDefinedComponents:
        data.examStructure === "standard" &&
        data.assessmentGenerationMode === "teacher_customized",
    }) === null
  );
}
export function ExamWizard({ teacherId }: { teacherId: string }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const wizardTopRef = useRef<HTMLDivElement>(null);
  useEffect(() => { wizardTopRef.current?.scrollIntoView({ block: "start" }); }, [step]);
  const [data, setData] = useState<WizardData>(EMPTY_WIZARD_DATA);
  const [reviewedCoverageKey, setReviewedCoverageKey] = useState("");
  const [generating, startGenerating] = useTransition();
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [sourceReadiness, setSourceReadiness] = useState<SourceReadiness | null>(null);
  const [generationProgress, setGenerationProgress] = useState("Preparing sources…");
  const [checkingScan, setCheckingScan] = useState(false);
  const [draftId, setDraftId] = useState<string>();
  const [draftMessage, setDraftMessage] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [discardingDraft, setDiscardingDraft] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);
  const generationRequestId = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!generating) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/teacher/generation-progress?requestId=${encodeURIComponent(generationRequestId.current)}`, { cache: "no-store" });
        if (!response.ok) return;
        const progress = await response.json() as { stage: string; batch_index: number; total_batches: number; accepted_slots: number; total_slots: number };
        if (cancelled) return;
        setGenerationProgress(progress.stage === "preparing_marking" ? "Preparing marking scheme…"
          : progress.stage === "validating_questions" ? "Validating questions…"
          : progress.stage === "generating_questions" ? `Generating batch ${Math.min(progress.batch_index + 1, progress.total_batches)} of ${progress.total_batches} · ${progress.accepted_slots}/${progress.total_slots} questions saved`
          : "Preparing sources…");
      } catch { /* Progress polling must never interrupt generation. */ }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 2_500);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [generating]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("draft");
    if (!id) {
      try {
        const saved = recoverGeneration(sessionStorage.getItem(generationStorageKey(teacherId)));
        if (saved?.id && saved?.plan) { generationRequestId.current = saved.id; setData(JSON.parse(saved.plan)); setStep(7); }
      } catch { /* Invalid local recovery data is never submitted automatically. */ }
      return;
    }
    setLoadingDraft(true);
    void loadSectionSourceDraft(id).then(async saved => {
      setDraftId(id);
      if (saved.sourceMode === "teacher_scan" && saved.scanSessionId && saved.scanEvidenceRevision) {
        try {
          const confirmed = await getConfirmedScanPackage(saved.scanSessionId, saved.scanEvidenceRevision, saved.gradeId, saved.subjectId);
          setData({ ...saved, scanEvidenceOptions: confirmed.evidenceOptions, scanVisualOptions: confirmed.visualOptions });
          setStep(7);
        } catch {
          setData({ ...saved, scanSessionId: undefined, scanEvidenceRevision: undefined, scanPackageTitle: undefined, scanAssessmentInstructions: undefined, scanEvidenceSummary: undefined, scanEvidenceOptions: undefined, scanVisualOptions: undefined, sectionSourceAssignments: undefined });
          setStep(4);
          setGenerateError("The saved scan revision changed. Review and confirm its current text before using this plan.");
        }
      } else { setData(saved); setStep(7); }
    }).catch(error => setGenerateError(error instanceof Error ? error.message : "Could not reopen the saved exam plan.")).finally(() => setLoadingDraft(false));
  }, []);

  const [grades, setGrades] = useState<Grade[]>([]);
  const [loadingGrades, setLoadingGrades] = useState(true);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const [textbooks, setTextbooks] = useState<Textbook[]>([]);
  const [loadingTextbooks, setLoadingTextbooks] = useState(false);

  const [strands, setStrands] = useState<Strand[]>([]);
  const [bookTopics, setBookTopics] = useState<BookTopic[]>([]);
  const [sourceGradeBooks, setSourceGradeBooks] = useState<SourceGradeBooks[]>([]);
  const [topicMode, setTopicMode] =
    useState<TopicSelectionMode>("kicd");
  const [loadingStrands, setLoadingStrands] = useState(false);
  const [curriculumError, setCurriculumError] = useState<string | null>(null);

  const onChange = (patch: Partial<WizardData>) => {
    setGenerateError(null);
    setDraftMessage(null);
    generationRequestId.current = crypto.randomUUID();

    const gradeContextChanged =
      "educationSystem" in patch || "level" in patch || "gradeId" in patch;
    if (gradeContextChanged) {
      setSubjects([]);
      setSubjectError(null);
      setLoadingSubjects("gradeId" in patch && Boolean(patch.gradeId));
      setTextbooks([]);
      setStrands([]);
      setSourceGradeBooks([]);
      setCurriculumError(null);
      setLoadingTextbooks(false);
      setLoadingStrands(false);
    }

    if ("subjectId" in patch) {
      const hasResourceContext = Boolean(patch.subjectId && data.gradeId);
      setTextbooks([]);
      setStrands([]);
      setSourceGradeBooks([]);
      setCurriculumError(null);
      setLoadingTextbooks(hasResourceContext);
      setLoadingStrands(hasResourceContext);
    }

    setData((previous) => {
      const tentative = { ...previous, ...patch };
      const context = assessmentContext(tentative);
      const rules = context
        ? resolveAssessmentRules(
            context,
            tentative.examType,
            tentative.examStructure
          )
        : null;

      return transitionWizardData(previous, patch, {
        allowedAssessmentTypeIds:
          rules?.allowedAssessmentTypes.map((type) => type.id) ?? [],
        allowedExamStructureIds:
          rules?.allowedExamStructures ?? ["standard"],
      });
    });
  };

  useEffect(() => {
    let cancelled = false;

    async function loadGrades() {
      setLoadingGrades(true);
      setGradeError(null);
      const activeRootsResult = await listActiveCurriculumGradeIds();
      if (activeRootsResult.error) {
        if (!cancelled) {
          setGrades([]);
          setGradeError("Could not load active curriculum contexts.");
          setLoadingGrades(false);
        }
        return;
      }

      const gradesResult = await listWizardGrades();
      if (cancelled) return;
      if (gradesResult.error || !gradesResult.data) {
        setGrades([]);
        setGradeError("Could not load supported Grades and Forms.");
        setLoadingGrades(false);
        return;
      }

      const activeGradeIds = new Set(
        activeRootsResult.data ?? []
      );
      const available = (gradesResult.data ?? [])
        .map((grade) => ({
          ...grade,
          sort_order: grade.sort_order ?? 0,
        }))
        .filter(
          (grade) =>
            (activeGradeIds.has(grade.id) || isSeniorSchoolGrade(grade.name, grade.level)) &&
            isSupportedNewExamGrade(grade.name, grade.level) &&
            inferEducationSystem(grade.name)
        );

      setGrades(available);
      setLoadingGrades(false);
    }

    void loadGrades();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!data.gradeId) {
      return () => {
        cancelled = true;
      };
    }

    void listWizardSubjects(data.gradeId)
      .then((result) => {
        if (cancelled) return;
        if (result.error) {
          setSubjectError("Could not load available subjects.");
          setLoadingSubjects(false);
          return;
        }

        const available = result.data ?? [];
        setSubjects(available);
        setData((previous) => {
          if (
            !previous.subjectId ||
            available.some((subject) => subject.id === previous.subjectId)
          ) {
            return previous;
          }
          return transitionWizardData(previous, {
            subjectId: "",
            subjectName: "",
          });
        });
        setLoadingSubjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data.gradeId]);

  useEffect(() => {
    let cancelled = false;

    if (!data.subjectId || !data.gradeId || data.sourceMode === "teacher_scan") {
      if (data.sourceMode === "teacher_scan") {
        setLoadingTextbooks(false);
        setLoadingStrands(false);
        setCurriculumError(null);
        setStrands([]);
        setSourceGradeBooks([]);
        setBookTopics([]);
      }
      return () => {
        cancelled = true;
      };
    }

    void listReadyTextbooks(data.subjectId, data.gradeId)
      .then((rows) => {
        if (cancelled) return;
        const available = rows as Textbook[];
        setTextbooks(available);
        setData((previous) => {
          if (
            !previous.textbookId ||
            available.some((textbook) => textbook.id === previous.textbookId)
          ) {
            return previous;
          }
          return {
            ...previous,
            textbookId: "",
            textbookName: "",
          };
        });
        setLoadingTextbooks(false);
      })
      .catch(() => {
        if (!cancelled) {
          setTextbooks([]);
          setData((previous) => ({
            ...previous,
            textbookId: "",
            textbookName: "",
          }));
          setLoadingTextbooks(false);
        }
      });

    if (((data.examType === "kjsea_practice" && data.componentId) || data.examType === "kpsea_practice") && data.year) {
      setLoadingStrands(true);
      void listAssessmentCurriculum(data.gradeId, data.subjectId, data.examType, data.componentId, data.year)
        .then((result) => {
          if (cancelled) return;
          if (result.error || !result.data) {
            setCurriculumError(result.error ?? "Could not load cumulative curriculum.");
            setStrands([]);
            setSourceGradeBooks([]);
            setBookTopics([]);
            setTopicMode("kicd");
            setLoadingStrands(false);
            return;
          }
          const available = orderActiveCurriculum(result.data.strands as CurriculumStrandRow[]);
          const validIds = new Set(available.flatMap(strand => strand.sub_strands.map(item => item.id)));
          setStrands(available);
          setSourceGradeBooks(result.data.sourceGradeBooks);
          setBookTopics([]);
          setTopicMode("kicd");
          setCurriculumError(null);
          setData(previous => {
            const topicIds = previous.topicIds.filter(id => validIds.has(id));
            const selectedSourceGradeIds = [...new Set(available.filter(strand => strand.sub_strands.some(item => topicIds.includes(item.id))).map(strand => strand.source_grade_id).filter((id): id is string => Boolean(id)))];
            return { ...previous, bookTopicIds: [], topicIds, selectedSourceGradeIds, additionalTextbooks: (previous.additionalTextbooks ?? []).filter(source => selectedSourceGradeIds.includes(source.gradeId)) };
          });
          setLoadingStrands(false);
        })
        .catch(() => { if (!cancelled) { setCurriculumError("Could not load cumulative curriculum."); setLoadingStrands(false); } });
      return () => { cancelled = true; };
    }

    void listTextbookCoveredCurriculum(
      data.gradeId,
      data.subjectId,
      data.textbookId
    )
      .then((result) => {
        if (cancelled) return;

        if (result.error || !result.data) {
          setCurriculumError(
            "Could not load topics for this textbook."
          );
          setStrands([]);
          setBookTopics([]);
          setTopicMode("kicd");
          setLoadingStrands(false);
          return;
        }

        const payload = result.data;

        const available = orderActiveCurriculum(
          payload.strands as unknown as CurriculumStrandRow[]
        );

        const nextBookTopics =
          payload.bookTopics as BookTopic[];

        const nextMode =
          payload.mode as TopicSelectionMode;

        setStrands(available);
        setSourceGradeBooks([]);
        setBookTopics(nextBookTopics);
        setTopicMode(nextMode);
        setCurriculumError(null);

        setData((previous) => {
          if (nextMode === "book") {
            return {
              ...previous,
              bookTopicIds: [],
              topicIds: [],
            };
          }

          const validIds = new Set(
            available.flatMap((strand) =>
              strand.sub_strands.map(
                (subStrand) => subStrand.id
              )
            )
          );

          return {
            ...previous,
            bookTopicIds: [],
            topicIds: previous.topicIds.filter((id) =>
              validIds.has(id)
            ),
          };
        });

        setLoadingStrands(false);
      })
      .catch(() => {
        if (cancelled) return;

        setCurriculumError(
          "Could not load topics for this textbook."
        );
        setStrands([]);
        setSourceGradeBooks([]);
        setBookTopics([]);
        setTopicMode("kicd");
        setLoadingStrands(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data.subjectId, data.gradeId, data.textbookId, data.sourceMode, data.examType, data.componentId, data.year]);

  const loadError =
    step === 1
      ? gradeError
      : step === 2
        ? subjectError
        : step === 3
          ? curriculumError
          : null;
  const goNext = async () => {
    if (step === 4 && data.sourceMode === "teacher_scan") {
      setCheckingScan(true);
      try {
        await getConfirmedScanPackage(data.scanSessionId ?? "", data.scanEvidenceRevision ?? 0, data.gradeId, data.subjectId);
      } catch (error) {
        setGenerateError(error instanceof Error ? error.message : "Scan evidence changed. Reopen and confirm the package before continuing.");
        setCheckingScan(false);
        return;
      }
      setCheckingScan(false);
    }
    const coverageKey = `${data.gradeId}:${data.subjectId}:${data.examType}:${data.componentId}:${data.year}`;
    if (step === 5 && ((data.examType === "kjsea_practice" && data.componentId) || data.examType === "kpsea_practice") && reviewedCoverageKey !== coverageKey) {
      setReviewedCoverageKey(coverageKey);
      setStep(3);
      return;
    }
    if (step === 4 && data.sourceMode !== "teacher_scan" && !data.scopeConfirmed) {
      onChange({
        taughtTopicIds: [...data.topicIds],
        scopeConfirmed: true,
      });
    }

    setStep((current) =>
      Math.min(current + 1, STEP_LABELS.length)
    );
  };
  const goBack = () => setStep((current) => Math.max(current - 1, 1));

  const saveDraft = async () => {
    setDraftMessage(null);
    setSavingDraft(true);
    try {
      const saved = await saveSectionSourceDraft(draftId, data);
      setDraftId(saved.id);
      const url = new URL(window.location.href);
      url.searchParams.set("draft", saved.id);
      window.history.replaceState(null, "", url);
      setDraftMessage("Section source plan saved. Reopen this page to continue editing it.");
    } catch (error) {
      setDraftMessage(error instanceof Error ? error.message : "Could not save the section source plan.");
    } finally { setSavingDraft(false); }
  };

  const discardDraft = async () => {
    if (!draftId || !window.confirm("Discard this unfinished saved exam plan? This cannot be undone. Generated exams, payment records, and source evidence will remain stored.")) return;
    setDiscardError(null);
    setDiscardingDraft(true);
    try {
      await discardSectionSourceDraft(draftId);
      sessionStorage.removeItem(`client1-generation-${teacherId}-${draftId}`);
      router.push("/teacher/scan-to-exam");
    } catch (error) {
      setDiscardError(error instanceof Error ? error.message : "Could not discard the saved exam plan.");
      setDiscardingDraft(false);
    }
  };

  const readinessBlock = generationReadinessBlock(data, sourceReadiness);
  const handleGenerate = () => {
    if (readinessBlock) return;
    setGenerateError(null);
    setGenerationProgress("Preparing sources…");
    const storageKey = generationStorageKey(teacherId, draftId);
    if (storageKey) {
      const plan = JSON.stringify(data);
      try {
        const saved = generationIdentity(sessionStorage.getItem(storageKey), plan, () => crypto.randomUUID());
        generationRequestId.current = saved.id;
        sessionStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {
        setGenerateError("Enable storage for this site before generating so your request can be recovered safely. Your exam settings are still here.");
        return;
      }
    }
    startGenerating(async () => {
      try {
        const result = await generateExam(data, generationRequestId.current);
        if (result?.error) {
          if (!result.preserveRequest) {
            generationRequestId.current = crypto.randomUUID();
            if (storageKey) sessionStorage.removeItem(storageKey);
          }
          setGenerateError(result.error);
        }
      } catch {
        setGenerateError(
          "The generation request was interrupted before it completed. Please try again."
        );
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div ref={wizardTopRef}><ProgressBar currentStep={step} /></div>

      {draftId && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <span>This saved exam plan can be reopened until you discard it. Discarding releases its scan collection; generated exams and payments remain stored.</span>
        <button type="button" disabled={discardingDraft || loadingDraft || generating} onClick={() => void discardDraft()} className="min-h-10 rounded border border-red-400 px-3 font-semibold text-red-800 disabled:opacity-40">{discardingDraft ? "Discarding…" : "Discard saved plan"}</button>
        {discardError && <p role="alert" className="basis-full text-red-700">{discardError}</p>}
      </div>}

      <div className="rounded-xl border border-border bg-card p-5 sm:p-7">
        {loadError && (
          <p
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {loadError}
          </p>
        )}

        {step === 1 && (
          <StepClassDetails
            data={data}
            onChange={onChange}
            grades={grades}
            loading={loadingGrades}
          />
        )}
        {step === 2 && (
          <StepSubject
            data={data}
            onChange={onChange}
            subjects={subjects}
            textbooks={textbooks}
            loadingSubjects={loadingSubjects}
            loadingTextbooks={loadingTextbooks}
          />
        )}
        {step === 3 && data.sourceMode === "teacher_scan" ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-foreground">Curriculum scope</h2>
            <p className="text-sm text-foreground/65">Scanned-page generation is grounded in the reviewed evidence package selected in the next step. Manual topics are optional and are not required for this source.</p>
          </div>
        ) : step === 3 && (
          <StepTopics
            data={data}
            onChange={onChange}
            strands={strands}
            loading={loadingStrands}
            mode={topicMode}
            bookTopics={bookTopics}
            sourceGradeBooks={sourceGradeBooks}
          />
        )}
        {step === 4 && <StepTeachingNotes data={data} onChange={onChange} strands={strands} />}
        {step === 5 && <StepAssessment data={data} onChange={onChange} />}
        {step === 6 && <StepSettings data={data} onChange={onChange} />}
        {step === 7 && <StepReview data={data} strands={strands} sourceGradeBooks={sourceGradeBooks} onChange={onChange} onReadinessChange={setSourceReadiness} onSaveDraft={() => void saveDraft()} savingDraft={savingDraft} loadingDraft={loadingDraft} draftMessage={draftMessage} />}
      </div>

      {generating && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-accent/20 bg-accent/5 px-4 py-3"
        >
          <p className="text-sm font-semibold text-foreground">Preparing your exam</p>
          <p className="mt-1 text-xs leading-relaxed text-foreground/65">
            Creating the candidate paper from your saved selections. Keep
            this page open.
          </p>
        </div>
      )}

      {generateError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3"
        >
          <p className="text-sm font-semibold text-red-800">Generation interrupted</p>
          <p className="mt-1 text-sm text-red-700">{generateError}</p>
        </div>
      )}
      {loadingDraft && <p role="status" className="text-sm">Opening saved exam plan…</p>}

      <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-sm sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <button
          type="button"
          onClick={goBack}
          disabled={step === 1 || generating}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground transition-all hover:border-accent/40 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 motion-reduce:transform-none"
        >
          <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
          Back
        </button>

        {step < STEP_LABELS.length ? (
          <button
            type="button"
            onClick={goNext}
            disabled={
              step === 2
                ? !data.subjectId || (data.sourceMode !== "teacher_scan" && (!data.textbookId || loadingTextbooks))
                : checkingScan || !canProceed(step, data) || Boolean(loadError) || (step === 3 && loadingStrands)
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-accent-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 motion-reduce:transform-none"
          >
            {step === 4 && !data.noteIds?.length ? "Continue without notes" : "Continue"}
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || Boolean(readinessBlock)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-accent-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 disabled:active:scale-100 motion-reduce:transform-none"
          >
            {generating ? (
              <>
                <Loader2
                  size={16}
                  strokeWidth={2}
                  className="animate-spin"
                  aria-hidden="true"
                />
                Generatingâ€¦
              </>
            ) : (
              <>
                <FileCheck size={16} strokeWidth={2} aria-hidden="true" />
                {generateError ? "Try generating again" : "Generate exam"}
              </>
            )}
          </button>
        )}
        {step === STEP_LABELS.length && readinessBlock && <p role="status" className="max-w-xs text-xs text-amber-800">{readinessBlock === "checking" ? "Checking selected pages before generation…" : data.sectionSourceAssignments?.some(section => !section.textbookPages?.length) ? "Add approved pages to each paper section above." : "Some selected pages cannot be used. Check the highlighted pages above."}</p>}
      </div>
      {generating && <p role="status" aria-live="polite" className="text-sm text-foreground/70">{generationProgress}</p>}
    </div>
  );
}



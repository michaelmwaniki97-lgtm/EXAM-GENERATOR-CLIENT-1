"use client";

import { useEffect, useRef } from "react";
import type {
  BookTopic,
  BookSubtopic,
  Strand,
  SourceGradeBooks,
  TopicSelectionMode,
  WizardData,
} from "./types";
import { toggleSelectedBookLeafIds } from "./topic-selection";

function StrandToggle({
  checked,
  partiallyChecked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  partiallyChecked: boolean;
  disabled: boolean;
  label: string;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partiallyChecked;
  }, [partiallyChecked]);

  return (
    <input
      ref={ref}
      type="checkbox"
      className="h-5 w-5 shrink-0 rounded border-border text-accent accent-accent"
      checked={checked}
      disabled={disabled}
      aria-label={`Select all sub-areas in ${label}`}
      onChange={onChange}
    />
  );
}

type SelectableBookItem = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  curriculumIds: string[];
  parentId?: string;
  parentName?: string;
};

function BookLeafRows({ nodes, selected, onToggle, depth = 0 }: { nodes: BookSubtopic[]; selected: string[]; onToggle: (ids: string[]) => void; depth?: number }) {
  return <div className="grid gap-1">{nodes.map(node => {
    const leaves = node.subtopics.length ? node.subtopics.flatMap(function collect(child): string[] { return child.subtopics.length ? child.subtopics.flatMap(collect) : [child.id]; }) : [node.id];
    const checked = leaves.length > 0 && leaves.every(id => selected.includes(id));
    return <div key={node.id} style={{ marginLeft: `${depth * 0.75}rem` }}>
      <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-background/60 ${checked ? "bg-accent/5" : ""}`}>
        <input type="checkbox" className="h-5 w-5 shrink-0 rounded border-border text-accent accent-accent" checked={checked} onChange={() => onToggle(leaves)} />
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-baseline justify-between gap-3"><span className="text-sm text-foreground">{node.name}</span><span className="text-xs text-foreground/50">{node.pageStart === node.pageEnd ? `Page ${node.pageStart}` : `Pages ${node.pageStart}–${node.pageEnd}`}</span></span></span>
      </label>
      {node.subtopics.length > 0 && <BookLeafRows nodes={node.subtopics} selected={selected} onToggle={onToggle} depth={depth + 1} />}
    </div>;
  })}</div>;
}

function BookTopics({
  data,
  onChange,
  bookTopics,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
  bookTopics: BookTopic[];
}) {
  const selectableItems = bookTopics.flatMap<SelectableBookItem>((topic) => {
    const leaves = (nodes: BookSubtopic[], parentName: string): SelectableBookItem[] => nodes.flatMap(node => node.subtopics.length ? leaves(node.subtopics, node.name) : [{ id: node.id, name: node.name, pageStart: node.pageStart, pageEnd: node.pageEnd, curriculumIds: node.curriculumIds, parentId: topic.id, parentName }]);
    return topic.subtopics.length ? leaves(topic.subtopics, topic.name) : [{ id: topic.id, name: topic.name, pageStart: topic.pageStart, pageEnd: topic.pageEnd, curriculumIds: topic.curriculumIds }];
  });

  const validIds = new Set(
    selectableItems.map((item) => item.id)
  );

  const selected = (data.bookTopicIds ?? []).filter(
    (id) => validIds.has(id)
  );

  const applySelection = (nextIds: string[]) => {
    const selectedIds = [
      ...new Set(
        nextIds.filter((id) => validIds.has(id))
      ),
    ];

    const selectedItems =
      selectableItems.filter((item) =>
        selectedIds.includes(item.id)
      );

    const curriculumIds = [
      ...new Set(
        selectedItems.flatMap(
          (item) => item.curriculumIds
        )
      ),
    ];

    onChange({
      bookTopicIds: selectedIds,
      topicIds: curriculumIds,
    });
  };

  const allIds = selectableItems.map(
    (item) => item.id
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Topics from {data.textbookName || "selected textbook"}
          </h2>

          <p className="mt-1 text-sm leading-relaxed text-foreground/65">
            Select the actual topics and sub-topics covered in the book.
            KICD curriculum mapping stays in the background for assessment
            validation.
          </p>

          <p className="mt-2 text-xs font-semibold text-accent">
            {selected.length} of {allIds.length} textbook areas selected
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium"
            onClick={() => applySelection(allIds)}
          >
            Select all
          </button>

          <button
            type="button"
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium"
            onClick={() => applySelection([])}
          >
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {bookTopics.map((topic) => {
          const childIds =
            topic.subtopics.length > 0
              ? topic.subtopics.map(
                  (subtopic) => subtopic.id
                )
              : [topic.id];

          const selectedCount =
            childIds.filter((id) =>
              selected.includes(id)
            ).length;

          const fullySelected =
            childIds.length > 0 &&
            selectedCount === childIds.length;

          const partiallySelected =
            selectedCount > 0 &&
            !fullySelected;

          const toggleTopic = () => {
            if (fullySelected) {
              applySelection(
                selected.filter(
                  (id) => !childIds.includes(id)
                )
              );
              return;
            }

            applySelection([
              ...selected,
              ...childIds,
            ]);
          };

          return (
            <section
              key={topic.id}
              className="rounded-xl border border-border bg-card p-4"
            >
              <label className="flex cursor-pointer items-start gap-3">
                <StrandToggle
                  checked={fullySelected}
                  partiallyChecked={partiallySelected}
                  disabled={childIds.length === 0}
                  label={topic.name}
                  onChange={toggleTopic}
                />

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold text-foreground">
                      {topic.name}
                    </span>

                    <span className="text-xs text-foreground/55">
                      Pages {topic.pageStart}
                      {topic.pageEnd !== topic.pageStart
                        ? `–${topic.pageEnd}`
                        : ""}
                    </span>
                  </span>

                  {topic.subtopics.length > 0 && (
                    <span className="mt-1 block text-xs text-foreground/55">
                      {selectedCount} of {topic.subtopics.length} sub-topics selected
                    </span>
                  )}
                </span>
              </label>

              {topic.subtopics.length > 0 && (
                <div className="mt-3 border-t border-border pt-3 pl-8">
                  <div className="grid gap-1">
                    {topic.subtopics.map((subtopic) => {
                      const leafIds = subtopic.subtopics.length
                        ? subtopic.subtopics.flatMap(function collect(child): string[] {
                            return child.subtopics.length ? child.subtopics.flatMap(collect) : [child.id];
                          })
                        : [subtopic.id];
                      const checked = leafIds.length > 0 && leafIds.every((id) => selected.includes(id));

                      return (
                        <div
                          key={subtopic.id}
                          className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-background/60 ${
                            checked
                              ? "bg-accent/5"
                              : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 rounded border-border text-accent accent-accent"
                            checked={checked}
                            onChange={() =>
                              applySelection(
                                checked
                                  ? selected.filter(
                                      (id) =>
                                        !leafIds.includes(id)
                                    )
                                  : [
                                      ...selected,
                                      ...leafIds,
                                    ]
                              )
                            }
                          />

                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline justify-between gap-3">
                              <span className="text-sm text-foreground">
                                {subtopic.name}
                              </span>

                              <span className="text-xs text-foreground/50">
                                {subtopic.pageStart === subtopic.pageEnd
                                  ? `Page ${subtopic.pageStart}`
                                  : `Pages ${subtopic.pageStart}–${subtopic.pageEnd}`}
                              </span>
                            </span>
                          </span>
                          {subtopic.subtopics.length > 0 && (
                            <div className="basis-full pl-6 pt-1">
                              <BookLeafRows
                                nodes={subtopic.subtopics}
                                selected={selected}
                                onToggle={(ids) => applySelection(toggleSelectedBookLeafIds(selected, ids))}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function KicdTopics({
  data,
  onChange,
  strands,
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
  strands: Strand[];
}) {
  const isForm = data.educationSystem === "8-4-4";
  const childLabel = isForm ? "sub-topics" : "sub-strands";

  const allIds = strands.flatMap((strand) =>
    strand.sub_strands.map((subStrand) => subStrand.id)
  );

  const toggleTopic = (id: string) => {
    const isSelected = data.topicIds.includes(id);

    onChange({
      bookTopicIds: [],
      topicIds: isSelected
        ? data.topicIds.filter((topicId) => topicId !== id)
        : [...data.topicIds, id],
    });
  };

  const toggleStrand = (strand: Strand) => {
    const subIds = strand.sub_strands.map(
      (subStrand) => subStrand.id
    );

    const allSelected =
      subIds.length > 0 &&
      subIds.every((id) => data.topicIds.includes(id));

    onChange({
      bookTopicIds: [],
      topicIds: allSelected
        ? data.topicIds.filter((id) => !subIds.includes(id))
        : [...new Set([...data.topicIds, ...subIds])],
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            {isForm ? "Topics & sub-topics" : "Strands & sub-strands"}
          </h2>

          <p className="mt-1 text-sm text-foreground/65">
            {data.examType === "kjsea_practice"
              ? "KNEC KJSEA scope covers Grades 7–9. Select only the verified areas actually taught and supported by your source material."
              : "No reliable textbook outline was found, so the active KICD curriculum is shown instead."}
          </p>

          {allIds.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-accent">
              {data.topicIds.length} of {allIds.length} {childLabel} selected
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium"
            onClick={() =>
              onChange({
                bookTopicIds: [],
                topicIds: allIds,
              })
            }
          >
            Select all
          </button>

          <button
            type="button"
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium"
            onClick={() =>
              onChange({
                bookTopicIds: [],
                topicIds: [],
              })
            }
          >
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {strands.map((strand) => {
          const subIds = strand.sub_strands.map(
            (subStrand) => subStrand.id
          );

          const selectedCount = subIds.filter((id) =>
            data.topicIds.includes(id)
          ).length;

          const allSelected =
            subIds.length > 0 && selectedCount === subIds.length;

          return (
            <section
              key={strand.id}
              className="rounded-xl border border-border bg-card p-4"
            >
              <label className="flex cursor-pointer items-center gap-3">
                <StrandToggle
                  checked={allSelected}
                  partiallyChecked={
                    selectedCount > 0 && !allSelected
                  }
                  disabled={subIds.length === 0}
                  label={strand.name}
                  onChange={() => toggleStrand(strand)}
                />

                <span className="font-semibold text-foreground">
                  {strand.source_grade_name && <span className="mr-2 text-xs text-foreground/60">{strand.source_grade_name}</span>}
                  {strand.source_code && (
                    <span className="mr-1.5 font-mono text-xs text-foreground/65">
                      {strand.source_code}
                    </span>
                  )}
                  {strand.name}
                </span>

                <span className="ml-auto text-xs font-medium text-foreground/55">
                  {selectedCount}/{subIds.length}
                </span>
              </label>

              <div className="mt-3 ml-2 flex flex-col gap-1 border-l border-border pl-4">
                {strand.sub_strands.map((subStrand) => (
                  <label
                    key={subStrand.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 transition-colors hover:bg-background/60 ${
                      data.topicIds.includes(subStrand.id)
                        ? "bg-accent/5"
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 rounded border-border text-accent accent-accent"
                      checked={data.topicIds.includes(subStrand.id)}
                      onChange={() => toggleTopic(subStrand.id)}
                    />

                    <span className="text-sm text-foreground">
                      {subStrand.source_code && (
                        <span className="mr-1.5 font-mono text-xs text-foreground/65">
                          {subStrand.source_code}
                        </span>
                      )}
                      {subStrand.name}
                    </span>
                  </label>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function StepTopics({
  data,
  onChange,
  strands,
  loading,
  mode,
  bookTopics,
  sourceGradeBooks = [],
}: {
  data: WizardData;
  onChange: (patch: Partial<WizardData>) => void;
  strands: Strand[];
  loading: boolean;
  mode: TopicSelectionMode;
  bookTopics: BookTopic[];
  sourceGradeBooks?: SourceGradeBooks[];
}) {
  const handleChange = (patch: Partial<WizardData>) => {
    if (!["kjsea_practice", "kpsea_practice"].includes(data.examType) || !patch.topicIds) return onChange(patch);
    const selectedSourceGradeIds = [...new Set(strands.filter(strand => strand.sub_strands.some(item => patch.topicIds!.includes(item.id))).map(strand => strand.source_grade_id).filter((id): id is string => Boolean(id)))];
    onChange({ ...patch, selectedSourceGradeIds, additionalTextbooks: (data.additionalTextbooks ?? []).filter(source => selectedSourceGradeIds.includes(source.gradeId)) });
  };
  if (loading) {
    return (
      <p className="text-sm text-foreground/65">
        Reading the selected textbook topics...
      </p>
    );
  }

  if (mode === "book" && bookTopics.length > 0) {
    return (
      <BookTopics
        data={data}
        onChange={onChange}
        bookTopics={bookTopics}
      />
    );
  }

  if (strands.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-background/40 px-4 py-4 text-sm text-foreground/65">
        Curriculum topics are not available yet for {data.gradeName} {data.subjectName}.
        Add the authorized curriculum source before creating an exam for this selection.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <KicdTopics data={data} onChange={handleChange} strands={strands} />
      {["kjsea_practice", "kpsea_practice"].includes(data.examType) && sourceGradeBooks.filter(source => source.gradeId !== data.gradeId && (data.selectedSourceGradeIds ?? []).includes(source.gradeId)).map(source => {
        const selected = (data.additionalTextbooks ?? []).find(item => item.gradeId === source.gradeId)?.textbookId ?? "";
        return <div key={source.gradeId} className="rounded-xl border border-border bg-card p-4">
          <label htmlFor={`source-book-${source.gradeId}`} className="block text-sm font-semibold text-foreground">Source textbook for {source.gradeName}</label>
          <p className="mt-1 text-xs text-foreground/65">Choose a ready authorized book for the selected {source.gradeName} areas.</p>
          <select id={`source-book-${source.gradeId}`} value={selected} onChange={event => {
            const next = (data.additionalTextbooks ?? []).filter(item => item.gradeId !== source.gradeId);
            if (event.target.value) next.push({ gradeId: source.gradeId, textbookId: event.target.value });
            onChange({ additionalTextbooks: next });
          }} className="mt-3 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm">
            <option value="">Select a ready textbook</option>
            {source.textbooks.map(book => <option key={book.id} value={book.id}>{book.name}{book.publisher ? ` · ${book.publisher}` : ""}</option>)}
          </select>
          {!source.textbooks.length && <p className="mt-2 text-sm text-red-700">No ready authorized textbook is available for this grade. Remove its topics or add a source before continuing.</p>}
        </div>;
      })}
    </div>
  );
}

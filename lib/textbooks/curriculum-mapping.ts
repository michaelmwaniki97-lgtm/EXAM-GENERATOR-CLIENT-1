export type CurriculumMappingCandidate = {
  curriculumId: string;
  score: number;
  lexical: boolean;

  // Best evidence found for this curriculum area
  // across all selectable book leaves.
  topicBest: number;
};

export type CurriculumMappingOptions = {
  strong: number;
  good: number;
  supporting: number;
  maxMappings?: number;
};

export function selectCurriculumMappings(
  candidates: readonly CurriculumMappingCandidate[],
  options: CurriculumMappingOptions
): string[] {
  const clean = candidates
    .filter(
      (candidate) =>
        candidate.curriculumId &&
        Number.isFinite(candidate.score) &&
        Number.isFinite(candidate.topicBest)
    )
    .sort((a, b) => b.score - a.score);

  if (!clean.length) {
    return [];
  }

  const nodeBest = clean[0].score;

  /*
   * A mapping must compete in BOTH directions:
   *
   * 1. It must be close to the best curriculum match
   *    for this exact book leaf.
   *
   * 2. It should also be reasonably close to this
   *    curriculum area's strongest evidence elsewhere
   *    in the same textbook.
   *
   * This prevents a generic page from collecting large
   * numbers of weak KICD mappings.
   */
  const accepted = clean.filter((candidate) => {
    const semanticReciprocal =
      candidate.score >= options.good &&
      candidate.score >= nodeBest - 0.04 &&
      candidate.score >= candidate.topicBest - 0.06;

    const veryStrongForNode =
      candidate.score >= options.strong &&
      candidate.score >= nodeBest - 0.025;

    const lexicalSupport =
      candidate.lexical &&
      (
        candidate.score >= options.supporting ||
        candidate.score >= nodeBest - 0.08
      );

    return (
      semanticReciprocal ||
      veryStrongForNode ||
      lexicalSupport
    );
  });

  /*
   * Lexical evidence gets only a small ranking bonus.
   * Semantic competitiveness still matters.
   */
  const ranked = accepted
    .map((candidate) => ({
      ...candidate,
      rank:
        candidate.score +
        (candidate.lexical ? 0.025 : 0),
    }))
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        b.score - a.score
    );

  const maxMappings =
    options.maxMappings ?? 3;

  const selected = [
    ...new Set(
      ranked
        .slice(0, maxMappings)
        .map(
          (candidate) =>
            candidate.curriculumId
        )
    ),
  ];

  if (selected.length > 0) {
    return selected;
  }

  /*
   * Conservative fallback:
   *
   * If the leaf has usable supporting evidence but no
   * candidate wins the reciprocal competition, retain
   * ONE strongest validation anchor.
   *
   * Never inherit an entire parent chapter's mappings.
   */
  if (nodeBest >= options.supporting) {
    return [clean[0].curriculumId];
  }

  return [];
}

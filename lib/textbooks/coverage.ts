export type TextbookCoverageTopic = {
  strandName: string;
  subStrandName: string;
  outcomes: readonly string[];
};

const STOP_WORDS = new Set([
  // English
  "the", "and", "for", "with", "from", "into", "that", "this",
  "these", "those", "are", "was", "were", "has", "have", "had",
  "will", "shall", "can", "could", "should", "would", "may",
  "learner", "learners", "identify", "use", "using", "explain",
  "describe", "demonstrate", "recognize", "recognise", "appropriate",
  "activities", "activity",

  // Kiswahili / curriculum instruction words
  "kwa", "katika", "hii", "hizi", "hiyo", "hizo", "huu", "haya",
  "yake", "zao", "lake", "wake", "cha", "vya", "wao", "yao",
  "mwanafunzi", "wanafunzi", "aweze", "waweze", "kutumia",
  "kutambua", "kueleza", "kujadili", "kuonyesha", "kuonesha",
  "kutaja", "kufanya", "kuhusu", "kupitia", "wakati",
]);

export function normalizeCoverageText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meaningfulTerms(value: string): string[] {
  return [
    ...new Set(
      normalizeCoverageText(value)
        .split(" ")
        .filter(
          (term) =>
            term.length >= 3 &&
            !STOP_WORDS.has(term)
        )
    ),
  ];
}

function countHits(terms: readonly string[], words: Set<string>): number {
  let count = 0;
  for (const term of terms) {
    if (words.has(term)) count += 1;
  }
  return count;
}

export function textbookCoversTopic(
  topic: TextbookCoverageTopic,
  chunks: readonly string[]
): boolean {
  const normalizedLabel = normalizeCoverageText(topic.subStrandName);
  const labelTerms = meaningfulTerms(topic.subStrandName);
  const strandTerms = meaningfulTerms(topic.strandName);

  const outcomeTerms = meaningfulTerms(topic.outcomes.join(" ")).filter(
    (term) => !labelTerms.includes(term) && !strandTerms.includes(term)
  );

  return chunks.some((chunk) => {
    const normalizedChunk = normalizeCoverageText(chunk);
    if (!normalizedChunk) return false;

    // Strongest signal: the KICD sub-strand label itself occurs in the book.
    if (
      normalizedLabel.length >= 5 &&
      normalizedChunk.includes(normalizedLabel)
    ) {
      return true;
    }

    const words = new Set(normalizedChunk.split(" "));
    const labelHits = countHits(labelTerms, words);
    const outcomeHits = countHits(outcomeTerms, words);

    // Multi-word labels such as "Maamkuzi na Maagano".
    if (
      labelTerms.length >= 2 &&
      labelHits >= Math.max(2, Math.ceil(labelTerms.length * 0.6))
    ) {
      return true;
    }

    // A short/single-word KICD label needs supporting outcome evidence.
    if (
      labelTerms.length === 1 &&
      labelHits === 1 &&
      outcomeHits >= 2
    ) {
      return true;
    }

    // Reworded textbook heading but strong curriculum-outcome support.
    if (labelHits >= 1 && outcomeHits >= 3) {
      return true;
    }

    return false;
  });
}

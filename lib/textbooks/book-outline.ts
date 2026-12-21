export type BookOutlineChunk = {
  text: string;
  page_start: number;
  page_end: number;
};

import { recoverDocumentHierarchy, type DocumentHierarchyNode, type HierarchyCandidate } from "./document-hierarchy.ts";
import type { ExtractedPdfStructure } from "./pdf.ts";

export type DetectedBookSubtopic = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
};

export type DetectedBookTopic = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  subtopics: DetectedBookSubtopic[];
};

function bodyHasHeading(chunks: readonly BookOutlineChunk[], title: string, page: number): boolean {
  const key = normalized(title);
  return chunks.some(chunk => chunk.page_start <= page + 2 && chunk.page_end >= Math.max(1, page - 1) && normalized(chunk.text).includes(key));
}

/** Reconciles native bookmarks, TOC, and body-layout evidence locally. */
export function recoverBookDocumentHierarchy(input: { chunks: readonly BookOutlineChunk[]; pageCount: number; structure?: ExtractedPdfStructure }): DocumentHierarchyNode[] {
  const candidates: HierarchyCandidate[] = [];
  for (const bookmark of input.structure?.bookmarks ?? []) candidates.push({ name: bookmark.title, page: bookmark.page, depth: bookmark.depth, source: "bookmark", bodyVerified: bodyHasHeading(input.chunks, bookmark.title, bookmark.page) });
  for (const signal of input.structure?.headingSignals ?? []) {
    const numbered = /^(\d+(?:\s*\.\s*\d+)*)\s+(.+)$/u.exec(signal.text);
    candidates.push({ name: numbered?.[2] ?? signal.text, page: signal.page, depth: numbered ? numbered[1].replace(/\s/g, "").split(".").length : 1, source: "body", bodyVerified: true, styleScore: signal.styleScore });
  }
  for (const topic of extractTocTopics(input.chunks)) {
    candidates.push({ name: topic.name, page: topic.printedPage, depth: 1, source: "toc", bodyVerified: bodyHasHeading(input.chunks, topic.name, topic.printedPage) });
    for (const subtopic of topic.subtopics) candidates.push({ name: subtopic.name, page: subtopic.printedPage, depth: subtopic.code.split(".").length, source: "toc", bodyVerified: bodyHasHeading(input.chunks, subtopic.name, subtopic.printedPage) });
  }
  return recoverDocumentHierarchy({ pageCount: input.pageCount, candidates });
}

type TocSubtopic = {
  code: string;
  name: string;
  printedPage: number;
};

type TocTopic = {
  code?: string;
  name: string;
  printedPage: number;
  subtopics: TocSubtopic[];
};

const GENERIC_HEADINGS = new Set([
  "sarufi",
  "soma",
  "soma maneno",
  "soma sentensi",
  "soma kifungu",
  "tamka sauti",
  "tumia silabi",
  "umoja",
  "wingi",
  "wakati uliopo",
  "wakati ujao",
  "kitabu cha mwanafunzi",
  "kiswahili",
  "zoezi",
  "shughuli",
]);

const TOC_HINT =
  /\b(?:yaliyomo|table\s+of\s+contents|contents)\b/iu;

const STRUCTURE_WORD =
  "(?:unit|chapter|topic|theme|sura|kitengo|strand)";

function clean(value: string): string {
  return value
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalized(value: string): string {
  return clean(value)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(value: string): string {
  return normalized(value)
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function displayTitle(value: string): string {
  const title = clean(value)
    .replace(/[.:;,\-–—]+$/g, "")
    .trim();

  const letters = title.replace(/[^\p{L}]/gu, "");

  if (
    letters.length >= 4 &&
    letters === letters.toLocaleUpperCase("en")
  ) {
    return title
      .toLocaleLowerCase("en")
      .replace(
        /(^|[\s/(-])(\p{L})/gu,
        (_, prefix: string, letter: string) =>
          prefix + letter.toLocaleUpperCase("en")
      );
  }

  return title;
}

function usefulTitle(value: string): boolean {
  const title = clean(value);

  if (title.length < 3 || title.length > 100) {
    return false;
  }

  const key = normalized(title);

  if (!key || GENERIC_HEADINGS.has(key)) {
    return false;
  }

  if (
    /^(?:soma|tamka|andika|tumia|jibu|zoezi|shughuli|read|listen|write|answer|complete|look\s+at|discuss|work\s+in\s+(?:pairs|groups)|activity|exercise)\b/u.test(
      key
    )
  ) {
    return false;
  }

  if (
    /^(?:page|contents|table\s+of\s+contents|previous|next|previous\s+next|copyright|all\s+rights\s+reserved|isbn|index|glossary)\b/u.test(
      key
    )
  ) {
    return false;
  }

  return /\p{L}/u.test(title);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function titleRegex(value: string): string {
  return clean(value)
    .split(/\s+/)
    .map(escapeRegex)
    .join("\\s+");
}

/* GENERIC_TOC_V5: multi-page contents detection */
function tocPageNumbers(
  chunks: readonly BookOutlineChunk[]
): Set<number> {
  const textByPage = new Map<number, string[]>();

  for (const chunk of chunks) {
    for (
      let page = chunk.page_start;
      page <= chunk.page_end;
      page += 1
    ) {
      const parts = textByPage.get(page) ?? [];
      parts.push(chunk.text);
      textByPage.set(page, parts);
    }
  }

  const joinedByPage = new Map<number, string>();

  for (const [page, parts] of textByPage) {
    joinedByPage.set(page, parts.join(" "));
  }

  const hasTocHint = (text: string): boolean => {
    TOC_HINT.lastIndex = 0;
    return TOC_HINT.test(text);
  };

  const explicitPages = [...joinedByPage.entries()]
    .filter(
      ([page, text]) =>
        page <= 20 && hasTocHint(text)
    )
    .map(([page]) => page)
    .sort((a, b) => a - b);

  const pages = new Set<number>(explicitPages);

  if (!explicitPages.length) return pages;

  const looksLikeContinuation = (text: string): boolean => {
    const parentPattern = new RegExp(
      String.raw`\b${STRUCTURE_WORD}\s*(?:ya\s+)?(?:\d{1,3}|[ivxlcdm]+)\s*[:.\-??]?`,
      "giu"
    );

    const parentCount =
      text.match(parentPattern)?.length ?? 0;

    const numberedEntryCount =
      text.match(
        /\b\d{1,3}(?:\s*\.\s*\d{1,3}){1,3}\s+/gu
      )?.length ?? 0;

    /*
     * A continuation contents page normally lists several
     * structural parents. A real chapter opening normally
     * contains only its own parent heading.
     */
    return parentCount >= 2 || numberedEntryCount >= 5;
  };

  const highestPage = Math.min(
    20,
    Math.max(...joinedByPage.keys())
  );

  for (const startPage of explicitPages) {
    for (
      let page = startPage + 1;
      page <= highestPage;
      page += 1
    ) {
      if (pages.has(page)) continue;

      const text = joinedByPage.get(page) ?? "";

      if (!looksLikeContinuation(text)) {
        break;
      }

      pages.add(page);
    }
  }

  return pages;
}

/*
 * GENERIC_TOC_V5_1
 *
 * Parse TOC entries structurally from the right-hand page
 * reference. Numeric suffixes may legitimately be part of
 * a title and must not be mistaken for page numbers.
 */

function displayTocTitle(
  raw: string
): string {
  const compact = raw
    .replace(/\s+/g, " ")
    .trim();

  const numericSuffix =
    compact.match(/\s+(\d{1,3})$/u)?.[1];

  if (!numericSuffix) {
    return displayTitle(compact);
  }

  const base = compact
    .slice(
      0,
      compact.length -
        numericSuffix.length
    )
    .trim();

  return `${displayTitle(base)} ${numericSuffix}`;
}

function parseTocLabelAndPage(
  raw: string
): {
  name: string;
  printedPage: number;
} | null {
  const compact = raw
    .replace(/\s+/g, " ")
    .trim();

  if (!compact) return null;

  /*
   * Strong form:
   *
   *   Some title 1 ........ 105
   *
   * Dot leaders explicitly separate the title from the
   * page reference.
   */
  const dotted = compact.match(
    /^(.+?)\s*(?:\.\s*){2,}(\d{1,4})\b/u
  );

  if (dotted) {
    const rawName =
      dotted[1]?.trim() ?? "";

    const printedPage =
      Number(dotted[2]);

    if (
      usefulTitle(rawName) &&
      Number.isInteger(printedPage) &&
      printedPage > 0
    ) {
      return {
        name:
          displayTocTitle(rawName),
        printedPage,
      };
    }
  }

  /*
   * Flattened PDF form:
   *
   *   Unit 1 Resources 3
   *   Some title 1 105
   *
   * Once the entry is isolated, the RIGHT-MOST integer
   * is its page reference.
   */
  const numbers = [
    ...compact.matchAll(
      /\b(\d{1,4})\b/gu
    ),
  ];

  const pageMatch =
    numbers.at(-1);

  if (
    !pageMatch ||
    pageMatch.index === undefined
  ) {
    return null;
  }

  const printedPage =
    Number(pageMatch[1]);

  if (
    !Number.isInteger(printedPage) ||
    printedPage <= 0
  ) {
    return null;
  }

  const rawName = compact
    .slice(0, pageMatch.index)
    .replace(/[.\s]+$/u, "")
    .trim();

  if (!usefulTitle(rawName)) {
    return null;
  }

  return {
    name:
      displayTocTitle(rawName),
    printedPage,
  };
}

/*
 * A surprising number of PDF extractors preserve a contents page as one
 * entry per line but discard the dot leaders.  Keep this separate from the
 * flattened parser below: a line boundary is strong evidence that the final
 * number is a page reference, rather than part of a heading.
 */
function extractNumberedLineTocTopics(
  chunks: readonly BookOutlineChunk[],
  pages: ReadonlySet<number>
): TocTopic[] {
  const parents = new Map<string, TocTopic>();

  for (const chunk of chunks) {
    if (!pages.has(chunk.page_start)) continue;

    for (const rawLine of chunk.text.split(/\r?\n/)) {
      const line = rawLine.trim();
      const match = line.match(
        /^(\d{1,3}(?:\s*\.\s*\d{1,3}){0,2})\s*(?:[):.\-–—]\s*|\s+)(.+)$/u
      );

      if (!match) continue;

      const code = (match[1] ?? "").replace(/\s+/g, "");
      const parsed = parseTocLabelAndPage(match[2] ?? "");

      if (!code || !parsed) continue;

      const segments = code.split(".");
      const major = segments[0];

      if (!major) continue;

      if (segments.length === 1) {
        const existing = parents.get(major);

        parents.set(major, {
          code,
          name: parsed.name,
          printedPage: parsed.printedPage,
          subtopics: existing?.subtopics ?? [],
        });
        continue;
      }

      const parent = parents.get(major);

      if (!parent) continue;

      parent.subtopics.push({
        code,
        name: parsed.name,
        printedPage: parsed.printedPage,
      });
    }
  }

  return [...parents.values()]
    .filter((topic) => topic.subtopics.length > 0)
    .sort((a, b) => a.printedPage - b.printedPage);
}

/*
 * PDF text extraction often removes every visual line boundary from a real
 * contents page.  Parse the numbered entry boundaries directly in that form.
 * Only depth-one entries become parents and only their direct depth-two
 * entries become selectable leaves; deeper numbering is retained as evidence
 * for the book structure but is not flattened into competing teacher topics.
 */
function extractFlattenedNumberedTocTopics(
  text: string
): TocTopic[] {
  const parents = new Map<string, TocTopic>();

  /* Parent entries have a bare number and no dot leaders in many books. */
  for (const match of text.matchAll(
    /\b(\d{1,3})\s+([\p{Lu}][\p{L}\p{M}\p{N}'?&()/,\- ]{2,100}?)\s+(\d{1,4})\s+(?=\d{1,3}\s*\.\s*\d{1,3}\b)/gu
  )) {
    const code = match[1] ?? "";
    const rawName = match[2] ?? "";
    const printedPage = Number(match[3]);

    if (
      !code ||
      !usefulTitle(rawName) ||
      !Number.isInteger(printedPage) ||
      printedPage <= 0
    ) {
      continue;
    }

    parents.set(code, {
      code,
      name: displayTitle(rawName),
      printedPage,
      subtopics: [],
    });
  }

  /* Direct children are unambiguous because their dotted leaders delimit page. */
  for (const match of text.matchAll(
    /(?<![\d.])(\d{1,3}(?:\s*\.\s*\d{1,3}){1,3})\s+([\p{L}(∗][\p{L}\p{M}\p{N}'?&()∗/,\- ]{1,130}?)\s*(?:\.\s*){2,}(\d{1,4})\b/giu
  )) {
    const code = (match[1] ?? "").replace(/\s+/g, "");
    const rawName = match[2] ?? "";
    const printedPage = Number(match[3]);
    const parts = code.split(".");

    if (
      parts.length !== 2 ||
      !usefulTitle(rawName) ||
      !Number.isInteger(printedPage) ||
      printedPage <= 0
    ) {
      continue;
    }

    const parent = parents.get(parts[0] ?? "");

    if (!parent) continue;

    parent.subtopics.push({
      code,
      name: displayTitle(rawName),
      printedPage,
    });
  }

  return [...parents.values()]
    .filter((topic) => topic.subtopics.length > 0)
    .sort((a, b) => a.printedPage - b.printedPage);
}

export function extractTocTopics(
  chunks: readonly BookOutlineChunk[]
): TocTopic[] {
  const pages =
    tocPageNumbers(chunks);

  if (!pages.size) return [];

  const text = chunks
    .filter((chunk) => {
      for (
        let page = chunk.page_start;
        page <= chunk.page_end;
        page += 1
      ) {
        if (pages.has(page)) {
          return true;
        }
      }

      return false;
    })
    .map((chunk) => chunk.text)
    .join(" ");

  /*
   * Find structural parent markers first. Parsing the
   * title/page boundary is deliberately separate.
   */
  const parentMarkerPattern =
    new RegExp(
      String.raw`\b${STRUCTURE_WORD}\s*(?:ya\s+)?(?:\d{1,3}|[ivxlcdm]+)?\s*[:.\-\u2013\u2014]?\s*`,
      "giu"
    );

  const parentMatches = [
    ...text.matchAll(
      parentMarkerPattern
    ),
  ];

  const topics: TocTopic[] = [];

  for (
    let index = 0;
    index < parentMatches.length;
    index += 1
  ) {
    const parentMatch =
      parentMatches[index];

    const sectionStart =
      (parentMatch.index ?? 0) +
      parentMatch[0].length;

    const sectionEnd =
      parentMatches[
        index + 1
      ]?.index ?? text.length;

    const section =
      text.slice(
        sectionStart,
        sectionEnd
      );

    const childMarkerPattern =
      /\b(\d{1,3})\s*\.\s*(\d{1,3})(?:\s*\.\s*\d{1,3})?\s+/giu;

    const childMatches = [
      ...section.matchAll(
        childMarkerPattern
      ),
    ];

    const parentHeaderEnd =
      childMatches[0]?.index ??
      section.length;

    const parentHeader =
      section.slice(
        0,
        parentHeaderEnd
      );

    const parsedParent =
      parseTocLabelAndPage(
        parentHeader
      );

    if (!parsedParent) {
      continue;
    }

    const subtopics:
      TocSubtopic[] = [];

    for (
      let childIndex = 0;
      childIndex <
      childMatches.length;
      childIndex += 1
    ) {
      const child =
        childMatches[childIndex];

      const childStart =
        (child.index ?? 0) +
        child[0].length;

      const childEnd =
        childMatches[
          childIndex + 1
        ]?.index ??
        section.length;

      const childText =
        section.slice(
          childStart,
          childEnd
        );

      const parsedChild =
        parseTocLabelAndPage(
          childText
        );

      if (!parsedChild) {
        continue;
      }

      subtopics.push({
        code:
          `${child[1]}.${child[2]}`,
        name:
          parsedChild.name,
        printedPage:
          parsedChild.printedPage,
      });
    }

    topics.push({
      name:
        parsedParent.name,
      printedPage:
        parsedParent.printedPage,
      subtopics,
    });
  }

  const merged =
    new Map<string, TocTopic>();

  for (const topic of topics) {
    const key =
      `${normalized(topic.name)}:${topic.printedPage}`;

    const existing =
      merged.get(key);

    if (!existing) {
      merged.set(key, {
        ...topic,
        subtopics:
          [...topic.subtopics],
      });

      continue;
    }

    const existingChildren =
      new Set(
        existing.subtopics.map(
          (subtopic) =>
            `${subtopic.code}:${normalized(subtopic.name)}:${subtopic.printedPage}`
        )
      );

    for (
      const subtopic
      of topic.subtopics
    ) {
      const childKey =
        `${subtopic.code}:${normalized(subtopic.name)}:${subtopic.printedPage}`;

      if (
        existingChildren.has(
          childKey
        )
      ) {
        continue;
      }

      existingChildren.add(
        childKey
      );

      existing.subtopics.push(
        subtopic
      );
    }
  }

  const mergedTopics = [
    ...merged.values(),
  ].sort(
    (a, b) =>
      a.printedPage -
      b.printedPage
  );

  const structuralTopics = mergedTopics.map(
    (topic, index) => {
      const nextPrintedPage =
        mergedTopics
          .slice(index + 1)
          .map(
            (candidate) =>
              candidate.printedPage
          )
          .find(
            (page) =>
              page >
              topic.printedPage
          ) ??
        Number.POSITIVE_INFINITY;

      const childKeys =
        new Set<string>();

      const subtopics =
        topic.subtopics
          .filter(
            (subtopic) =>
              subtopic.printedPage >=
                topic.printedPage &&
              subtopic.printedPage <
                nextPrintedPage
          )
          .sort(
            (a, b) =>
              a.printedPage -
                b.printedPage ||
              a.code.localeCompare(
                b.code
              )
          )
          .filter((subtopic) => {
            const key =
              `${subtopic.code}:${normalized(subtopic.name)}:${subtopic.printedPage}`;

            if (
              childKeys.has(key)
            ) {
              return false;
            }

            childKeys.add(key);
            return true;
          });

      return {
        ...topic,
        subtopics,
      };
    }
  );

  const numberedLineTopics = extractNumberedLineTocTopics(
    chunks,
    pages
  );
  const flattenedNumberedTopics =
    extractFlattenedNumberedTocTopics(text);

  const structuralChildren = structuralTopics.reduce(
    (total, topic) => total + topic.subtopics.length,
    0
  );
  const numberedChildren = numberedLineTopics.reduce(
    (total, topic) => total + topic.subtopics.length,
    0
  );
  const flattenedChildren = flattenedNumberedTopics.reduce(
    (total, topic) => total + topic.subtopics.length,
    0
  );

  const numberedTopics =
    flattenedNumberedTopics.length >= numberedLineTopics.length &&
    flattenedChildren >= numberedChildren
      ? flattenedNumberedTopics
      : numberedLineTopics;

  return numberedTopics.length >= 2 &&
    Math.max(numberedChildren, flattenedChildren) > structuralChildren
    ? numberedTopics
    : structuralTopics;
}

function findTopicBodyPages(
  chunks: readonly BookOutlineChunk[],
  name: string,
  code: string | undefined,
  ignoredPages: Set<number>
): number[] {
  const numericHeading = code
    ? String.raw`|\b${code.split(".").map(escapeRegex).join("\\s*\\.\\s*")}\s*[:.)\-–—]?\s*${titleRegex(name)}\b`
    : "";

  const pattern = new RegExp(
    String.raw`(?:\b${STRUCTURE_WORD}\s*(?:ya\s+)?(?:\d{1,3}|[ivxlcdm]+)?\s*[:.\-–—]?\s*${titleRegex(name)}\b${numericHeading})`,
    "iu"
  );

  const pages = new Set<number>();

  for (const chunk of chunks) {
    if (ignoredPages.has(chunk.page_start)) continue;
    if (!pattern.test(chunk.text)) continue;

    for (
      let page = chunk.page_start;
      page <= chunk.page_end;
      page += 1
    ) {
      pages.add(page);
    }
  }

  return [...pages].sort((a, b) => a - b);
}

function findSubtopicBodyPages(
  chunks: readonly BookOutlineChunk[],
  code: string,
  name: string,
  ignoredPages: Set<number>
): number[] {
  const codePattern = code
    .split(".")
    .map(escapeRegex)
    .join("\\s*\\.\\s*");

  const pattern = new RegExp(
    String.raw`\b${codePattern}\s+${titleRegex(name)}\b`,
    "iu"
  );

  const pages = new Set<number>();

  for (const chunk of chunks) {
    if (ignoredPages.has(chunk.page_start)) continue;
    if (!pattern.test(chunk.text)) continue;

    for (
      let page = chunk.page_start;
      page <= chunk.page_end;
      page += 1
    ) {
      pages.add(page);
    }
  }

  return [...pages].sort((a, b) => a - b);
}

/*
 * GENERIC_TOC_V5:
 * Some textbooks keep only chapters in the global TOC
 * and place numbered subsection contents on each chapter
 * opening page. Learn those local subsections generically.
 */
/* GENERIC_BODY_HEADING_RECONCILIATION_V5_3 */
function compactTitleForComparison(
  value: string
): string {
  return normalized(value)
    .replace(/\s+/g, "");
}

function titleEditSimilarity(
  left: string,
  right: string
): number {
  const a = [
    ...compactTitleForComparison(left),
  ];

  const b = [
    ...compactTitleForComparison(right),
  ];

  if (!a.length || !b.length) {
    return 0;
  }

  let previous = Array.from(
    { length: b.length + 1 },
    (_, index) => index
  );

  for (
    let i = 1;
    i <= a.length;
    i += 1
  ) {
    const current =
      new Array<number>(b.length + 1);

    current[0] = i;

    for (
      let j = 1;
      j <= b.length;
      j += 1
    ) {
      const substitutionCost =
        a[i - 1] === b[j - 1]
          ? 0
          : 1;

      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] +
          substitutionCost
      );
    }

    previous = current;
  }

  const distance =
    previous[b.length];

  return (
    1 -
    distance /
      Math.max(a.length, b.length)
  );
}

function findVerifiedSubtopicBodyHeading(
  chunks: readonly BookOutlineChunk[],
  code: string,
  roughName: string,
  expectedPage: number,
  parentPageStart: number,
  parentPageEnd: number,
  ignoredPages: Set<number>
): {
  name: string;
  page: number;
  score: number;
} | null {
  const codeParts = code.split(".");

  if (codeParts.length < 2 || codeParts.some((part) => !part)) {
    return null;
  }

  const pattern = new RegExp(
    String.raw`\b${codeParts.map(escapeRegex).join("\\s*\\.\\s*")}\s+`,
    "giu"
  );

  const roughWordCount =
    clean(roughName)
      .split(/\s+/)
      .filter(Boolean)
      .length;

  const searchStart = Math.max(
    parentPageStart,
    expectedPage - 1
  );

  const searchEnd = Math.min(
    parentPageEnd,
    expectedPage + 3
  );

  let best: {
    name: string;
    page: number;
    score: number;
    distance: number;
  } | null = null;

  for (const chunk of chunks) {
    if (
      chunk.page_end < searchStart ||
      chunk.page_start > searchEnd
    ) {
      continue;
    }

    let allPagesIgnored = true;

    for (
      let page = chunk.page_start;
      page <= chunk.page_end;
      page += 1
    ) {
      if (!ignoredPages.has(page)) {
        allPagesIgnored = false;
        break;
      }
    }

    if (allPagesIgnored) {
      continue;
    }

    for (
      const match of
      chunk.text.matchAll(pattern)
    ) {
      const matchEnd =
        (match.index ?? 0) +
        match[0].length;

      const tail = clean(
        chunk.text.slice(
          matchEnd,
          matchEnd + 240
        )
      );

      const words =
        tail.split(/\s+/)
          .filter(Boolean);

      const minimumWords = Math.max(
        1,
        roughWordCount - 3
      );

      const maximumWords = Math.min(
        words.length,
        Math.min(
          18,
          roughWordCount + 4
        )
      );

      for (
        let count = minimumWords;
        count <= maximumWords;
        count += 1
      ) {
        const candidate =
          displayTitle(
            words
              .slice(0, count)
              .join(" ")
          );

        if (!usefulTitle(candidate)) {
          continue;
        }

        const score =
          titleEditSimilarity(
            roughName,
            candidate
          );

        const page = Math.max(
          chunk.page_start,
          Math.min(
            expectedPage,
            chunk.page_end
          )
        );

        const distance =
          Math.abs(
            page - expectedPage
          );

        if (
          !best ||
          score > best.score + 0.001 ||
          (
            Math.abs(
              score - best.score
            ) <= 0.001 &&
            distance < best.distance
          )
        ) {
          best = {
            name: candidate,
            page,
            score,
            distance,
          };
        }
      }
    }
  }

  if (!best || best.score < 0.82) {
    return null;
  }

  return {
    name: best.name,
    page: best.page,
    score: best.score,
  };
}
function extractLocalTocSubtopics(
  chunks: readonly BookOutlineChunk[],
  pageStart: number,
  pageEnd: number,
  ignoredPages: Set<number>
): TocSubtopic[] {
  const probeEnd = Math.min(pageEnd, pageStart + 2);

  const text = chunks
    .filter(
      (chunk) =>
        chunk.page_end >= pageStart &&
        chunk.page_start <= probeEnd &&
        !ignoredPages.has(chunk.page_start)
    )
    .map((chunk) => chunk.text)
    .join(" ");

  const pattern =
    /\b(\d{1,3})\s*\.\s*(\d{1,3})(?:\s*\.\s*\d{1,3})?\s+([\p{L}\p{N}][\p{L}\p{M}\p{N}'?&()/,\- ]{1,110}?)\s*(?:\.\s*){2,}(\d{1,4})\b/giu;

  const grouped = new Map<string, TocSubtopic[]>();

  for (const match of text.matchAll(pattern)) {
    const major = match[1];
    const minor = match[2];
    const rawName = match[3] ?? "";
    const printedPage = Number(match[4]);

    if (
      !major ||
      !minor ||
      !usefulTitle(rawName) ||
      !Number.isInteger(printedPage) ||
      printedPage <= 0
    ) {
      continue;
    }

    const item: TocSubtopic = {
      code: `${major}.${minor}`,
      name: displayTitle(rawName),
      printedPage,
    };

    const group = grouped.get(major) ?? [];
    group.push(item);
    grouped.set(major, group);
  }

  const bestGroup = [...grouped.values()]
    .sort((a, b) => b.length - a.length)[0] ?? [];

  if (bestGroup.length < 2) return [];

  const seen = new Set<string>();

  return bestGroup
    .sort(
      (a, b) =>
        a.printedPage - b.printedPage ||
        a.code.localeCompare(b.code)
    )
    .filter((item) => {
      const key =
        `${item.code}:${normalized(item.name)}:${item.printedPage}`;

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });
}

/* GENERIC_TOC_BOUNDARIES_V5_2 */
function extractTocPrintedPageReferences(
  chunks: readonly BookOutlineChunk[]
): number[] {
  const tocPages = tocPageNumbers(chunks);

  if (!tocPages.size) return [];

  const text = chunks
    .filter((chunk) => {
      for (
        let page = chunk.page_start;
        page <= chunk.page_end;
        page += 1
      ) {
        if (tocPages.has(page)) {
          return true;
        }
      }

      return false;
    })
    .map((chunk) => chunk.text)
    .join(" ");

  const references = new Set<number>();

  for (
    const match of text.matchAll(
      /(?:\.\s*){2,}(\d{1,4})\b/gu
    )
  ) {
    const page = Number(match[1]);

    if (
      Number.isInteger(page) &&
      page > 0
    ) {
      references.add(page);
    }
  }

  return [...references].sort(
    (a, b) => a - b
  );
}
function buildTopicsFromToc(
  chunks: readonly BookOutlineChunk[],
  toc: readonly TocTopic[]
): DetectedBookTopic[] {
  if (toc.length < 2) return [];

  const tocPages = tocPageNumbers(chunks);

  const maxPage = Math.max(
    ...chunks.map((chunk) => chunk.page_end)
  );

  const tocPrintedPageReferences =
    extractTocPrintedPageReferences(chunks);

  /*
   * A contents entry is only a candidate.  Its parent heading has to be
   * found outside the contents pages before it can become teacher-facing
   * structure; printed page numbers alone are not evidence.
   */
  const resolved = toc.flatMap((topic) => {
    const bodyPages = findTopicBodyPages(
      chunks,
      topic.name,
      topic.code,
      tocPages
    );

    if (!bodyPages.length) {
      return [];
    }

    const pageStart =
      bodyPages[0];

    const offset =
      pageStart - topic.printedPage;

    return [{
      ...topic,
      pageStart,
      bodyEnd: bodyPages.at(-1) ?? pageStart,
      offset,
    }];
  });

  if (resolved.length < 2) return [];

  return resolved.map((topic, topicIndex) => {
    const next = resolved[topicIndex + 1];

    const nextParentPrintedPage =
      next?.printedPage ??
      Number.POSITIVE_INFINITY;

    const childPrintedPages = new Set(
      topic.subtopics.map(
        (subtopic) => subtopic.printedPage
      )
    );

    /*
     * An explicit TOC page reference between this
     * parent and the next parent may be a revision,
     * assessment, appendix or other boundary.
     *
     * It terminates the current parent unless that
     * page belongs to one of its selectable children.
     */
    const auxiliaryBoundaryPrintedPage =
      topic.code
        ? undefined
        : tocPrintedPageReferences.find(
        (printedPage) =>
          printedPage > topic.printedPage &&
          printedPage < nextParentPrintedPage &&
          !childPrintedPages.has(printedPage)
          );

    const nextParentPageEnd = next
      ? Math.max(
          topic.pageStart,
          next.pageStart - 1
        )
      : maxPage;

    const auxiliaryPageEnd =
      auxiliaryBoundaryPrintedPage !== undefined
        ? auxiliaryBoundaryPrintedPage +
          topic.offset -
          1
        : nextParentPageEnd;

    const pageEnd = Math.max(
      topic.pageStart,
      Math.min(
        nextParentPageEnd,
        auxiliaryPageEnd
      )
    );

    const localSubtopics =
      topic.subtopics.length >= 2
        ? topic.subtopics
        : extractLocalTocSubtopics(
            chunks,
            topic.pageStart,
            pageEnd,
            tocPages
          );

    const childSeen = new Set<string>();

    const children = localSubtopics
      .filter((subtopic) => {
        const key =
          `${subtopic.code}:${normalized(subtopic.name)}:${subtopic.printedPage}`;

        if (childSeen.has(key)) return false;

        childSeen.add(key);
        return true;
      })
      .flatMap((subtopic) => {
        const expectedStart = Math.max(
          topic.pageStart,
          Math.min(
            pageEnd,
            subtopic.printedPage +
              topic.offset
          )
        );

        /*
         * Prefer a structurally verified body heading
         * near the expected printed-page offset.
         *
         * Identity comes from section code + page
         * proximity. Character similarity only decides
         * how much text after the code belongs to the
         * heading; it is not a dictionary/spellchecker.
         */
        const verifiedHeading =
          findVerifiedSubtopicBodyHeading(
            chunks,
            subtopic.code,
            subtopic.name,
            expectedStart,
            topic.pageStart,
            pageEnd,
            tocPages
          );

        const bodyPages =
          findSubtopicBodyPages(
            chunks,
            subtopic.code,
            subtopic.name,
            tocPages
          ).filter(
            (page) =>
              page >= topic.pageStart &&
              page <= pageEnd
          );

        const nearbyBodyPage =
          verifiedHeading?.page ??
          bodyPages.find(
            (page) =>
              page >= expectedStart - 1 &&
              page <= expectedStart + 3
          );

        /*
         * Never manufacture a leaf range from a TOC page reference.  A
         * verified numbered heading, or an exact heading at the expected
         * location, is required before a child is exposed.
         */
        if (nearbyBodyPage === undefined) {
          return [];
        }

        return [{
          ...subtopic,
          name:
            verifiedHeading?.name ??
            subtopic.name,
          pageStart: nearbyBodyPage,
        }];
      })
      .sort(
        (a, b) =>
          a.pageStart - b.pageStart ||
          a.code.localeCompare(b.code)
      );

    const subtopics: DetectedBookSubtopic[] =
      children.map((child, childIndex) => {
        const nextChild = children[childIndex + 1];

        const childEnd = nextChild
          ? Math.max(
              child.pageStart,
              nextChild.pageStart - 1
            )
          : pageEnd;

        return {
          id: `book-sub:${slug(topic.name)}:${slug(child.name)}:${child.pageStart}-${childEnd}`,
          name: child.name,
          pageStart: child.pageStart,
          pageEnd: Math.max(
            child.pageStart,
            Math.min(pageEnd, childEnd)
          ),
        };
      });

    return {
      id: `book:${slug(topic.name)}:${topic.pageStart}-${pageEnd}`,
      name: topic.name,
      pageStart: topic.pageStart,
      pageEnd,
      subtopics,
    };
  });
}

function structuredBodyTopics(
  chunks: readonly BookOutlineChunk[]
): DetectedBookTopic[] {
  const found = new Map<
    string,
    {
      name: string;
      pages: Set<number>;
      subtopics: Map<
        string,
        {
          name: string;
          pages: Set<number>;
        }
      >;
    }
  >();

  const parentPattern = new RegExp(
    String.raw`\b${STRUCTURE_WORD}\s*(?:ya\s+)?(?:\d{1,3}|[ivxlcdm]+)?\s*[:.\-–—]?\s*([\p{L}][\p{L}\p{M}'’&()/,\- ]{1,80}?)(?=\s+(?:\d{1,3}\s*\.\s*\d{1,3}|mada\s+kuu\s*:|•|zoezi\b)|$)`,
    "giu"
  );

  const childPattern =
    /\b(\d{1,3})\s*\.\s*(\d{1,3})\s+([\p{L}][\p{L}\p{M}'’&()/,\- ]{1,100}?)(?=\s+(?:mada\s+kuu\s*:|•|zoezi\b|soma\b|tamka\b|andika\b|taja\b)|$)/giu;

  for (const chunk of chunks) {
    if (TOC_HINT.test(chunk.text)) continue;

    for (const parentMatch of chunk.text.matchAll(parentPattern)) {
      const rawParent = parentMatch[1] ?? "";

      if (!usefulTitle(rawParent)) continue;

      const name = displayTitle(rawParent);
      const key = normalized(name);

      const parent = found.get(key) ?? {
        name,
        pages: new Set<number>(),
        subtopics: new Map(),
      };

      for (
        let page = chunk.page_start;
        page <= chunk.page_end;
        page += 1
      ) {
        parent.pages.add(page);
      }

      /*
       * Search the same page for numbered child sections.
       */
      for (const childMatch of chunk.text.matchAll(childPattern)) {
        const childName = childMatch[3] ?? "";

        if (!usefulTitle(childName)) continue;

        const childKey = normalized(childName);

        const child =
          parent.subtopics.get(childKey) ?? {
            name: displayTitle(childName),
            pages: new Set<number>(),
          };

        for (
          let page = chunk.page_start;
          page <= chunk.page_end;
          page += 1
        ) {
          child.pages.add(page);
        }

        parent.subtopics.set(childKey, child);
      }

      found.set(key, parent);
    }
  }

  const parents = [...found.values()]
    .map((parent) => {
      const pages = [...parent.pages].sort(
        (a, b) => a - b
      );

      return {
        ...parent,
        pageStart: pages[0] ?? 0,
        pageLastSeen: pages.at(-1) ?? 0,
      };
    })
    .filter((parent) => parent.pageStart > 0)
    .sort((a, b) => a.pageStart - b.pageStart);

  if (parents.length < 2) return [];

  const maxPage = Math.max(
    ...chunks.map((chunk) => chunk.page_end)
  );

  return parents.map((parent, index) => {
    const next = parents[index + 1];

    const pageEnd = next
      ? Math.max(parent.pageStart, next.pageStart - 1)
      : Math.max(parent.pageLastSeen, maxPage);

    const children = [...parent.subtopics.values()]
      .map((child) => {
        const pages = [...child.pages].sort(
          (a, b) => a - b
        );

        return {
          name: child.name,
          pageStart: pages[0] ?? parent.pageStart,
          pageLastSeen:
            pages.at(-1) ?? parent.pageStart,
        };
      })
      .sort((a, b) => a.pageStart - b.pageStart);

    const subtopics = children.map(
      (child, childIndex) => {
        const nextChild = children[childIndex + 1];

        const childEnd = nextChild
          ? Math.max(
              child.pageStart,
              nextChild.pageStart - 1
            )
          : pageEnd;

        return {
          id: `book-sub:${slug(parent.name)}:${slug(child.name)}:${child.pageStart}-${childEnd}`,
          name: child.name,
          pageStart: child.pageStart,
          pageEnd: Math.min(pageEnd, childEnd),
        };
      }
    );

    return {
      id: `book:${slug(parent.name)}:${parent.pageStart}-${pageEnd}`,
      name: parent.name,
      pageStart: parent.pageStart,
      pageEnd,
      subtopics,
    };
  });
}

/*
 * Last fallback for books with no explicit UNIT/CHAPTER syntax
 * but whose extractor preserves standalone headings on lines.
 *
 * Critical rule:
 * a plain heading MUST appear on at least two different pages.
 * This prevents story titles such as "Koki na Mugambi" or
 * "Tai Mkuu" from becoming top-level textbook topics.
 */
function repeatedStandaloneTopics(
  chunks: readonly BookOutlineChunk[]
): DetectedBookTopic[] {
  const sightings = new Map<
    string,
    {
      name: string;
      pages: Set<number>;
    }
  >();

  for (const chunk of chunks) {
    const lines = chunk.text.split(/\r?\n/);

    if (lines.length <= 1) continue;

    for (const rawLine of lines) {
      const line = clean(rawLine);

      if (
        line.length < 3 ||
        line.length > 55 ||
        /[.!?:;]$/.test(line)
      ) {
        continue;
      }

      if (line.split(/\s+/).length > 6) continue;

      if (
        !/^[\p{L}][\p{L}\p{M}'’&()/ -]*$/u.test(
          line
        )
      ) {
        continue;
      }

      if (!usefulTitle(line)) continue;

      const key = normalized(line);

      const value = sightings.get(key) ?? {
        name: displayTitle(line),
        pages: new Set<number>(),
      };

      for (
        let page = chunk.page_start;
        page <= chunk.page_end;
        page += 1
      ) {
        value.pages.add(page);
      }

      sightings.set(key, value);
    }
  }

  const candidates = [...sightings.values()]
    .map((value) => {
      const pages = [...value.pages].sort(
        (a, b) => a - b
      );

      return {
        name: value.name,
        pageStart: pages[0] ?? 0,
        pageLastSeen: pages.at(-1) ?? 0,
        occurrences: pages.length,
      };
    })
    .filter(
      (item) =>
        item.occurrences >= 2 &&
        item.pageStart > 0
    )
    .sort((a, b) => a.pageStart - b.pageStart);

  if (candidates.length < 2) return [];

  const maxPage = Math.max(
    ...chunks.map((chunk) => chunk.page_end)
  );

  return candidates.slice(0, 30).map(
    (item, index, all) => {
      const next = all[index + 1];

      const pageEnd = next
        ? Math.max(item.pageStart, next.pageStart - 1)
        : Math.max(item.pageLastSeen, maxPage);

      return {
        id: `book:${slug(item.name)}:${item.pageStart}-${pageEnd}`,
        name: item.name,
        pageStart: item.pageStart,
        pageEnd,
        subtopics: [],
      };
    }
  );
}

export function detectBookTopics(
  chunks: readonly BookOutlineChunk[]
): DetectedBookTopic[] {
  if (!chunks.length) return [];

  /*
   * 1. Strongest signal: explicit table of contents.
   */
  const toc = extractTocTopics(chunks);

  const fromToc = buildTopicsFromToc(
    chunks,
    toc
  );

  if (fromToc.length >= 2) {
    return fromToc;
  }

  /*
   * 2. Explicit UNIT / CHAPTER / THEME / TOPIC / SURA
   * headings in body text.
   */
  const fromBody = structuredBodyTopics(chunks);

  if (fromBody.length >= 2) {
    return fromBody;
  }

  /*
   * 3. Plain repeated headings.
   */
  return repeatedStandaloneTopics(chunks);
}

/* UNIVERSAL_OUTLINE_USABILITY_GATE_V6 */
export function isUsableTeacherBookOutline(
  topics: readonly DetectedBookTopic[]
): boolean {
  if (topics.length < 2) {
    return false;
  }

  const ordered = [...topics].sort(
    (a, b) =>
      a.pageStart - b.pageStart ||
      a.pageEnd - b.pageEnd
  );

  for (
    let index = 0;
    index < ordered.length;
    index += 1
  ) {
    const topic = ordered[index];
    const previous = ordered[index - 1];

    if (
      !Number.isInteger(topic.pageStart) ||
      !Number.isInteger(topic.pageEnd) ||
      topic.pageStart <= 0 ||
      topic.pageEnd < topic.pageStart ||
      topic.pageEnd > 10_000
    ) {
      return false;
    }

    if (
      previous &&
      topic.pageStart <= previous.pageEnd
    ) {
      return false;
    }

    let previousChildEnd = 0;

    for (const child of topic.subtopics) {
      if (
        !Number.isInteger(child.pageStart) ||
        !Number.isInteger(child.pageEnd) ||
        child.pageStart < topic.pageStart ||
        child.pageEnd > topic.pageEnd ||
        child.pageEnd < child.pageStart ||
        child.pageEnd - child.pageStart + 1 > 30
      ) {
        return false;
      }

      if (
        previousChildEnd > 0 &&
        child.pageStart <= previousChildEnd
      ) {
        return false;
      }

      previousChildEnd = child.pageEnd;
    }
  }

  const childCount = ordered.reduce(
    (sum, topic) =>
      sum + topic.subtopics.length,
    0
  );

  const parentsWithChildren =
    ordered.filter(
      (topic) =>
        topic.subtopics.length > 0
    ).length;

  const parentCoverage =
    parentsWithChildren / ordered.length;

  /*
   * Strong hierarchical evidence.
   *
   * This is preferred for teacher-facing scope because
   * the teacher can select actual book sections rather
   * than one giant chapter-sized range.
   */
  if (
    childCount >= 2 &&
    parentsWithChildren >= 2 &&
    parentCoverage >= 0.4
  ) {
    return true;
  }

  /*
   * A book can legitimately be flat, but only expose it
   * directly when its entries are already granular enough
   * to behave like teacher-selectable teaching areas.
   *
   * Large flat chapter ranges are deliberately rejected.
   * They are structurally plausible, but too coarse to be
   * presented as verified topic scope.
   */
  if (childCount === 0 && ordered.length >= 4) {
    const spans = ordered
      .map(
        (topic) =>
          topic.pageEnd -
          topic.pageStart +
          1
      )
      .sort((a, b) => a - b);

    const middle =
      Math.floor(spans.length / 2);

    const medianSpan =
      spans.length % 2 === 0
        ? (
            spans[middle - 1] +
            spans[middle]
          ) / 2
        : spans[middle];

    const maxSpan =
      spans.at(-1) ??
      Number.POSITIVE_INFINITY;

    return (
      medianSpan <= 12 &&
      maxSpan <= 24
    );
  }

  return false;
}
export function pageRangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

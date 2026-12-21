export type BookPageRange = {
  pageStart: number;
  pageEnd: number;
};

type OutlineChild = {
  id: string;
  pageStart: number;
  pageEnd: number;
  subtopics?: readonly OutlineChild[];
};

type OutlineTopic = {
  id: string;
  pageStart: number;
  pageEnd: number;
  subtopics: readonly OutlineChild[];
};

export function resolveBookPageRanges(
  topics: readonly OutlineTopic[],
  selectedIds: readonly string[]
): BookPageRange[] {
  const requested = [
    ...new Set(
      selectedIds
        .map((id) => id.trim())
        .filter(Boolean)
    ),
  ];

  if (!requested.length) {
    return [];
  }

  const nodes = new Map<
    string,
    BookPageRange
  >();

  for (const topic of topics) {
    const add = (node: OutlineChild) => {
      nodes.set(node.id, { pageStart: node.pageStart, pageEnd: node.pageEnd });
      node.subtopics?.forEach(add);
    };
    add(topic);
  }

  const missing = requested.filter(
    (id) => !nodes.has(id)
  );

  if (missing.length) {
    throw new Error(
      "The selected textbook scope is no longer available. Re-open Curriculum and select the book areas again."
    );
  }

  const ranges = requested
    .map((id) => nodes.get(id)!)
    .sort(
      (a, b) =>
        a.pageStart - b.pageStart ||
        a.pageEnd - b.pageEnd
    );

  const merged: BookPageRange[] = [];

  for (const range of ranges) {
    const previous = merged.at(-1);

    if (
      previous &&
      range.pageStart <= previous.pageEnd + 1
    ) {
      previous.pageEnd = Math.max(
        previous.pageEnd,
        range.pageEnd
      );

      continue;
    }

    merged.push({
      ...range,
    });
  }

  return merged;
}

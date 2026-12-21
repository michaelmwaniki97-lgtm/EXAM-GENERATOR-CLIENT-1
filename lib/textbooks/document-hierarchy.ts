/**
 * Local-only recovery of a textbook's document structure.  This deliberately
 * keeps evidence and confidence with every node; callers must not turn a
 * plausible heading into teacher-facing scope without the safety check.
 */
export type HierarchySource = "bookmark" | "toc" | "body";

export type HierarchyEvidence = {
  source: HierarchySource;
  page?: number;
  reason: string;
};

export type DocumentHierarchyNode = {
  id: string;
  name: string;
  depth: number;
  pageStart: number;
  pageEnd: number;
  confidence: number;
  accepted: boolean;
  reason: string;
  evidence: HierarchyEvidence[];
  children: DocumentHierarchyNode[];
};

export type HierarchyCandidate = {
  name: string;
  page: number;
  depth: number;
  source: HierarchySource;
  /** Numbering is evidence, never sufficient evidence on its own. */
  number?: string;
  bodyVerified?: boolean;
  styleScore?: number;
};

export type HierarchyRecoveryInput = {
  pageCount: number;
  candidates: readonly HierarchyCandidate[];
  minimumConfidence?: number;
  maximumSelectableLeafPages?: number;
};

const NOISE = /^(?:exercise|activity|example|worked example|question|answer|review|assessment|learning objective|figure|table|page)\b/iu;
const normal = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const slug = (value: string) => normal(value).replace(/\s+/g, "-").slice(0, 60);

function candidateConfidence(candidate: HierarchyCandidate): number {
  if (!candidate.name || candidate.name.length > 140 || NOISE.test(candidate.name.trim())) return 0;
  // A verified, repeated body style is usable when typography/layout support
  // it. Numbering alone has no style contribution and remains below threshold.
  const base = candidate.source === "bookmark" ? 0.62 : candidate.source === "toc" ? 0.48 : 0.56;
  return Math.min(1, base + (candidate.bodyVerified ? 0.26 : 0) + Math.min(0.14, candidate.styleScore ?? 0));
}

function sourceReason(candidate: HierarchyCandidate): string {
  if (candidate.source === "bookmark") return candidate.bodyVerified ? "bookmark destination confirmed in body" : "bookmark destination requires body confirmation";
  if (candidate.source === "toc") return candidate.bodyVerified ? "printed TOC entry confirmed in body" : "printed TOC page requires body confirmation";
  return candidate.styleScore && candidate.styleScore >= 0.08 ? "body heading has repeated layout evidence" : "body heading has weak layout evidence";
}

/**
 * Reconciles candidates by normalized title and nearby destination, preserving
 * source provenance.  A bookmark plus TOC plus body heading is stronger than
 * any individual parser.  Returned nodes retain rejected candidates so audit
 * tooling can explain why a structure was not exposed.
 */
export function recoverDocumentHierarchy(input: HierarchyRecoveryInput): DocumentHierarchyNode[] {
  const min = input.minimumConfidence ?? 0.7;
  const pageCount = Math.max(1, input.pageCount);
  const grouped = new Map<string, HierarchyCandidate[]>();
  for (const candidate of input.candidates) {
    if (!Number.isInteger(candidate.page) || candidate.page < 1 || candidate.page > pageCount) continue;
    const key = `${candidate.depth}:${normal(candidate.name)}:${candidate.page}`;
    grouped.set(key, [...(grouped.get(key) ?? []), candidate]);
  }

  const drafted = [...grouped.values()].map((items, order) => {
    const first = items[0];
    const sources = new Set(items.map(item => item.source));
    const bodyVerified = items.some(item => item.bodyVerified);
    const confidence = Math.min(1, Math.max(...items.map(candidateConfidence)) + Math.max(0, sources.size - 1) * 0.13 + (bodyVerified && sources.size > 1 ? 0.05 : 0));
    const accepted = confidence >= min && bodyVerified;
    return {
      id: `${slug(first.name) || "section"}-${first.page}-${order + 1}`,
      name: first.name.trim().replace(/\s+/g, " "),
      depth: Math.max(1, first.depth),
      pageStart: first.page,
      pageEnd: pageCount,
      confidence,
      accepted,
      reason: accepted ? "cross-signal structural evidence passed" : bodyVerified ? "structural confidence below teacher-facing threshold" : "no verified body heading at claimed destination",
      evidence: items.map(item => ({ source: item.source, page: item.page, reason: sourceReason(item) })),
      children: [] as DocumentHierarchyNode[],
    };
  }).sort((a, b) => a.pageStart - b.pageStart || a.depth - b.depth || a.name.localeCompare(b.name));

  const roots: DocumentHierarchyNode[] = [];
  const stack: DocumentHierarchyNode[] = [];
  for (const node of drafted) {
    while (stack.length && (stack.at(-1)!.depth >= node.depth || stack.at(-1)!.pageStart > node.pageStart)) stack.pop();
    const parent = stack.at(-1);
    if (parent) parent.children.push(node); else roots.push(node);
    stack.push(node);
  }

  const closeRanges = (nodes: DocumentHierarchyNode[], parentEnd: number) => {
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      const next = nodes[index + 1];
      node.pageEnd = Math.max(node.pageStart, Math.min(parentEnd, (next?.pageStart ?? parentEnd + 1) - 1));
      if (node.children.length) closeRanges(node.children, node.pageEnd);
      // A large structural group is valid. Only leaves are teacher-selectable.
      if (node.children.length === 0 && node.pageEnd - node.pageStart + 1 > (input.maximumSelectableLeafPages ?? 30)) {
        node.accepted = false;
        node.reason = "selectable leaf range is too broad without verified child boundaries";
      }
    }
  };
  closeRanges(roots, pageCount);
  return roots;
}

export function hasUsableDocumentHierarchy(nodes: readonly DocumentHierarchyNode[]): boolean {
  const walk = (entries: readonly DocumentHierarchyNode[]): boolean => entries.some(node =>
    node.accepted && (node.children.length === 0 || walk(node.children)));
  return walk(nodes);
}

export function selectableHierarchyLeaves(nodes: readonly DocumentHierarchyNode[]): DocumentHierarchyNode[] {
  return nodes.flatMap(node => node.children.length ? selectableHierarchyLeaves(node.children) : node.accepted ? [node] : []);
}

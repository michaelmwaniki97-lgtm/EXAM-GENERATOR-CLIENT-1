import type { PdfVisualBounds, TextbookVisualCaptionCandidate, TextbookVisualContextBlock, TextbookVisualHierarchyContext, TextbookVisualRegion } from "./pdf-core.ts";

export type TextbookVisualEvidence = {
  visualRegionId: string;
  page: number;
  bounds: PdfVisualBounds;
  sourceType: TextbookVisualRegion["sourceType"];
  extractionMethod: TextbookVisualRegion["extractionMethod"];
  caption?: TextbookVisualCaptionCandidate;
  nearbyText: TextbookVisualContextBlock[];
  hierarchy?: TextbookVisualHierarchyContext;
  hierarchyPath: TextbookVisualHierarchyContext[];
  hierarchyPageRange?: { pageStart: number; pageEnd: number };
  confidence: { caption?: number };
  evidence: string[];
};

const copyBounds = (bounds: PdfVisualBounds): PdfVisualBounds => ({ ...bounds });
const copyCaption = (caption: TextbookVisualCaptionCandidate): TextbookVisualCaptionCandidate => ({ ...caption, bounds: copyBounds(caption.bounds), evidence: [...caption.evidence] });
const copyNearby = (block: TextbookVisualContextBlock): TextbookVisualContextBlock => ({ ...block, bounds: copyBounds(block.bounds) });
const copyHierarchy = (node: TextbookVisualHierarchyContext): TextbookVisualHierarchyContext => ({ ...node });

/** Creates local source evidence only; it never infers a caption or hierarchy. */
export function linkTextbookVisualEvidence(region: TextbookVisualRegion): TextbookVisualEvidence {
  const caption = region.captionCandidates[0] ? copyCaption(region.captionCandidates[0]) : undefined;
  const hierarchy = region.hierarchy ? copyHierarchy(region.hierarchy) : undefined;
  return {
    visualRegionId: region.id,
    page: region.page,
    bounds: copyBounds(region.bounds),
    sourceType: region.sourceType,
    extractionMethod: region.extractionMethod,
    ...(caption ? { caption } : {}),
    nearbyText: region.nearbyText.map(copyNearby),
    ...(hierarchy ? { hierarchy, hierarchyPageRange: { pageStart: hierarchy.pageStart, pageEnd: hierarchy.pageEnd } } : {}),
    hierarchyPath: hierarchy ? [copyHierarchy(hierarchy)] : [],
    confidence: { ...(caption ? { caption: caption.confidence } : {}) },
    evidence: [region.extractionMethod, ...(caption?.evidence ?? []), ...(hierarchy ? ["extracted hierarchy context"] : [])],
  };
}

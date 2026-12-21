export type AssessmentStyleEvidenceKind =
  | "question_paper"
  | "marking_scheme";

export type AssessmentStyleEvidence = {
  id: string;
  level: string;
  subject: string;
  assessmentType: string;
  kind: AssessmentStyleEvidenceKind;
  evidenceText: string;
};

export type AssessmentStyleQuery = {
  level: string;
  subject: string;
  assessmentType: string;
  kind: AssessmentStyleEvidenceKind;
};

export type StyleMatchTier =
  | "exact"
  | "same_level_subject"
  | "adjacent_same_band_subject"
  | "same_band_subject"
  | "none";

export type RankedStyleEvidence = {
  tier: StyleMatchTier;
  evidence: AssessmentStyleEvidence[];
};

type Band =
  | "early_lower_primary"
  | "lower_primary"
  | "upper_primary"
  | "junior_school"
  | "lower_secondary"
  | "upper_secondary"
  | "unknown";

function levelNumber(
  level: string
): { system: "grade" | "form"; number: number } | null {
  const grade = level.match(/^grade\s+(\d+)$/i);

  if (grade) {
    return {
      system: "grade",
      number: Number(grade[1]),
    };
  }

  const form = level.match(/^form\s+(\d+)$/i);

  if (form) {
    return {
      system: "form",
      number: Number(form[1]),
    };
  }

  return null;
}

export function developmentalBand(
  level: string
): Band {
  const parsed = levelNumber(level);

  if (!parsed) return "unknown";

  if (parsed.system === "grade") {
    if (parsed.number <= 2) {
      return "early_lower_primary";
    }

    if (parsed.number === 3) {
      return "lower_primary";
    }

    if (
      parsed.number >= 4 &&
      parsed.number <= 6
    ) {
      return "upper_primary";
    }

    if (
      parsed.number >= 7 &&
      parsed.number <= 9
    ) {
      return "junior_school";
    }

    return "unknown";
  }

  if (
    parsed.number >= 1 &&
    parsed.number <= 2
  ) {
    return "lower_secondary";
  }

  if (
    parsed.number >= 3 &&
    parsed.number <= 4
  ) {
    return "upper_secondary";
  }

  return "unknown";
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameSubject(
  a: string,
  b: string
) {
  return normalize(a) === normalize(b);
}

function sameAssessmentType(
  a: string,
  b: string
) {
  return normalize(a) === normalize(b);
}

function distance(
  a: string,
  b: string
): number {
  const left = levelNumber(a);
  const right = levelNumber(b);

  if (
    !left ||
    !right ||
    left.system !== right.system
  ) {
    return Number.POSITIVE_INFINITY;
  }

  return Math.abs(
    left.number - right.number
  );
}

export function selectStyleEvidence(
  query: AssessmentStyleQuery,
  all: readonly AssessmentStyleEvidence[],
  limit = 3
): RankedStyleEvidence {
  const candidates = all.filter(
    (row) =>
      row.kind === query.kind &&
      sameSubject(
        row.subject,
        query.subject
      )
  );

  const exact = candidates.filter(
    (row) =>
      normalize(row.level) ===
        normalize(query.level) &&
      sameAssessmentType(
        row.assessmentType,
        query.assessmentType
      )
  );

  if (exact.length) {
    return {
      tier: "exact",
      evidence: exact.slice(0, limit),
    };
  }

  const sameLevel = candidates.filter(
    (row) =>
      normalize(row.level) ===
      normalize(query.level)
  );

  if (sameLevel.length) {
    return {
      tier: "same_level_subject",
      evidence: sameLevel.slice(
        0,
        limit
      ),
    };
  }

  const queryBand =
    developmentalBand(query.level);

  if (queryBand === "unknown") {
    return {
      tier: "none",
      evidence: [],
    };
  }

  const sameBand = candidates.filter(
    (row) =>
      developmentalBand(row.level) ===
      queryBand
  );

  const adjacent = sameBand
    .filter(
      (row) =>
        distance(
          row.level,
          query.level
        ) === 1
    )
    .sort(
      (a, b) =>
        distance(
          a.level,
          query.level
        ) -
        distance(
          b.level,
          query.level
        )
    );

  if (adjacent.length) {
    return {
      tier:
        "adjacent_same_band_subject",
      evidence: adjacent.slice(
        0,
        limit
      ),
    };
  }

  const withinBand = sameBand
    .sort(
      (a, b) =>
        distance(
          a.level,
          query.level
        ) -
        distance(
          b.level,
          query.level
        )
    );

  if (withinBand.length) {
    return {
      tier: "same_band_subject",
      evidence: withinBand.slice(
        0,
        limit
      ),
    };
  }

  return {
    tier: "none",
    evidence: [],
  };
}

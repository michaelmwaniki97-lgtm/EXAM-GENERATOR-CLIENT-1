import test from "node:test";
import assert from "node:assert/strict";

import {
  selectCurriculumMappings,
} from "./curriculum-mapping.ts";

const options = {
  strong: 0.24,
  good: 0.20,
  supporting: 0.18,
  maxMappings: 3,
};

test("does not let one book leaf absorb many weak curriculum areas", () => {
  const result = selectCurriculumMappings(
    [
      {
        curriculumId: "best",
        score: 0.31,
        lexical: true,
        topicBest: 0.32,
      },
      {
        curriculumId: "second",
        score: 0.29,
        lexical: false,
        topicBest: 0.30,
      },
      {
        curriculumId: "weak-1",
        score: 0.24,
        lexical: false,
        topicBest: 0.35,
      },
      {
        curriculumId: "weak-2",
        score: 0.22,
        lexical: false,
        topicBest: 0.33,
      },
      {
        curriculumId: "weak-3",
        score: 0.20,
        lexical: false,
        topicBest: 0.31,
      },
    ],
    options
  );

  assert.deepEqual(
    result,
    ["best", "second"]
  );
});

test("allows multiple genuinely competitive curriculum mappings", () => {
  const result = selectCurriculumMappings(
    [
      {
        curriculumId: "a",
        score: 0.30,
        lexical: true,
        topicBest: 0.31,
      },
      {
        curriculumId: "b",
        score: 0.295,
        lexical: true,
        topicBest: 0.30,
      },
      {
        curriculumId: "c",
        score: 0.285,
        lexical: false,
        topicBest: 0.29,
      },
    ],
    options
  );

  assert.deepEqual(
    result,
    ["a", "b", "c"]
  );
});

test("caps ambiguous mappings instead of selecting the whole curriculum", () => {
  const result = selectCurriculumMappings(
    [
      {
        curriculumId: "a",
        score: 0.30,
        lexical: false,
        topicBest: 0.30,
      },
      {
        curriculumId: "b",
        score: 0.299,
        lexical: false,
        topicBest: 0.30,
      },
      {
        curriculumId: "c",
        score: 0.298,
        lexical: false,
        topicBest: 0.30,
      },
      {
        curriculumId: "d",
        score: 0.297,
        lexical: false,
        topicBest: 0.30,
      },
      {
        curriculumId: "e",
        score: 0.296,
        lexical: false,
        topicBest: 0.30,
      },
    ],
    options
  );

  assert.equal(result.length, 3);
});

test("uses only one conservative fallback anchor", () => {
  const result = selectCurriculumMappings(
    [
      {
        curriculumId: "best",
        score: 0.19,
        lexical: false,
        topicBest: 0.40,
      },
      {
        curriculumId: "other",
        score: 0.185,
        lexical: false,
        topicBest: 0.38,
      },
    ],
    options
  );

  assert.deepEqual(
    result,
    ["best"]
  );
});

test("rejects a leaf with no supporting curriculum evidence", () => {
  const result = selectCurriculumMappings(
    [
      {
        curriculumId: "noise",
        score: 0.17,
        lexical: false,
        topicBest: 0.32,
      },
    ],
    options
  );

  assert.deepEqual(result, []);
});

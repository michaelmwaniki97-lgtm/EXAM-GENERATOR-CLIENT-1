import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveBookPageRanges,
} from "./book-scope.ts";

const outline = [
  {
    id: "topic-home",
    pageStart: 4,
    pageEnd: 6,
    subtopics: [
      {
        id: "people",
        pageStart: 4,
        pageEnd: 4,
      },
      {
        id: "things",
        pageStart: 5,
        pageEnd: 5,
      },
      {
        id: "sentences",
        pageStart: 6,
        pageEnd: 6,
      },
    ],
  },
];

test("resolves an exact child page", () => {
  assert.deepEqual(
    resolveBookPageRanges(
      outline,
      ["things"]
    ),
    [
      {
        pageStart: 5,
        pageEnd: 5,
      },
    ]
  );
});

test("merges contiguous child pages", () => {
  assert.deepEqual(
    resolveBookPageRanges(
      outline,
      ["people", "things"]
    ),
    [
      {
        pageStart: 4,
        pageEnd: 5,
      },
    ]
  );
});

test("rejects unknown client supplied IDs", () => {
  assert.throws(
    () =>
      resolveBookPageRanges(
        outline,
        ["fake-node"]
      ),
    /no longer available/i
  );
});

import test from "node:test";
import assert from "node:assert/strict";

import { textbookCoversTopic } from "./coverage.ts";

test("matches an exact KICD sub-strand phrase", () => {
  assert.equal(
    textbookCoversTopic(
      {
        strandName: "Kusikiliza na Kuzungumza",
        subStrandName: "Maamkuzi na Maagano",
        outcomes: [],
      },
      ["Katika somo hili tunajifunza maamkuzi na maagano ya kila siku."]
    ),
    true
  );
});

test("matches strong multi-word label evidence", () => {
  assert.equal(
    textbookCoversTopic(
      {
        strandName: "Kusikiliza na Kuzungumza",
        subStrandName: "Maneno ya Adabu na Heshima",
        outcomes: [],
      },
      ["Watoto watumie maneno ya adabu wanapozungumza na kuonyesha heshima."]
    ),
    true
  );
});

test("single-word label requires supporting outcome evidence", () => {
  assert.equal(
    textbookCoversTopic(
      {
        strandName: "Kusoma",
        subStrandName: "Msamiati",
        outcomes: ["Kutumia msamiati unaohusu shule na darasa."],
      },
      ["Msamiati wa shule: darasa, mwalimu, dawati na ubao."]
    ),
    true
  );
});

test("does not mark unrelated content as covered", () => {
  assert.equal(
    textbookCoversTopic(
      {
        strandName: "Kusikiliza na Kuzungumza",
        subStrandName: "Maamkuzi na Maagano",
        outcomes: ["Kutumia maamkuzi yanayofaa."],
      },
      ["Mimea huhitaji maji na mwanga wa jua ili kukua."]
    ),
    false
  );
});

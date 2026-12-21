import test from "node:test";
import assert from "node:assert/strict";

import {
  detectBookTopics,
  isUsableTeacherBookOutline,
  pageRangesOverlap,
} from "./book-outline.ts";

test("extracts topic and subtopic hierarchy from flattened TOC", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "Page 2 YALIYOMO / TABLE OF CONTENTS " +
        "UNIT 1: NYUMBANI ........................................ 4 " +
        "1. 1 Watu wa nyumbani ........................................ 4 " +
        "1. 2 Vitu vya nyumbani ........................................ 5 " +
        "1. 3 Sentensi rahisi kuhusu nyumbani ........................................ 6 " +
        "UNIT 2: SHULENI ........................................ 7 " +
        "2. 1 Watu wa shuleni ........................................ 7 " +
        "2. 2 Vifaa vya shule ........................................ 8 " +
        "2. 3 Maagizo darasani ........................................ 9",
    },
    {
      page_start: 4,
      page_end: 4,
      text:
        "Page 4 UNIT 1: NYUMBANI 1. 1 Watu wa nyumbani Mada kuu: Nyumbani.",
    },
    {
      page_start: 5,
      page_end: 5,
      text:
        "Page 5 UNIT 1: NYUMBANI 1. 2 Vitu vya nyumbani Mada kuu: Nyumbani.",
    },
    {
      page_start: 6,
      page_end: 6,
      text:
        "Page 6 UNIT 1: NYUMBANI 1. 3 Sentensi rahisi kuhusu nyumbani Mada kuu: Nyumbani.",
    },
    {
      page_start: 7,
      page_end: 7,
      text:
        "Page 7 UNIT 2: SHULENI 2. 1 Watu wa shuleni Mada kuu: Shuleni.",
    },
    {
      page_start: 8,
      page_end: 8,
      text:
        "Page 8 UNIT 2: SHULENI 2. 2 Vifaa vya shule Mada kuu: Shuleni.",
    },
    {
      page_start: 9,
      page_end: 9,
      text:
        "Page 9 UNIT 2: SHULENI 2. 3 Maagizo darasani Mada kuu: Shuleni.",
    },
  ]);

  assert.equal(topics.length, 2);

  assert.deepEqual(
    {
      name: topics[0].name,
      start: topics[0].pageStart,
      end: topics[0].pageEnd,
      children: topics[0].subtopics.map(
        (subtopic) => ({
          name: subtopic.name,
          start: subtopic.pageStart,
          end: subtopic.pageEnd,
        })
      ),
    },
    {
      name: "Nyumbani",
      start: 4,
      end: 6,
      children: [
        {
          name: "Watu wa nyumbani",
          start: 4,
          end: 4,
        },
        {
          name: "Vitu vya nyumbani",
          start: 5,
          end: 5,
        },
        {
          name: "Sentensi rahisi kuhusu nyumbani",
          start: 6,
          end: 6,
        },
      ],
    }
  );

  assert.deepEqual(
    topics[1].subtopics.map(
      (subtopic) => subtopic.name
    ),
    [
      "Watu wa shuleni",
      "Vifaa vya shule",
      "Maagizo darasani",
    ]
  );
});

test("works generically with English chapters and sections", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "CHAPTER 1: NUMBERS ........ 4 " +
        "1.1 Counting numbers ........ 4 " +
        "1.2 Place value ........ 8 " +
        "CHAPTER 2: FRACTIONS ........ 12 " +
        "2.1 Proper fractions ........ 12 " +
        "2.2 Equivalent fractions ........ 16",
    },
    {
      page_start: 4,
      page_end: 4,
      text: "CHAPTER 1: NUMBERS 1.1 Counting numbers",
    },
    {
      page_start: 8,
      page_end: 8,
      text: "CHAPTER 1: NUMBERS 1.2 Place value",
    },
    {
      page_start: 12,
      page_end: 12,
      text: "CHAPTER 2: FRACTIONS 2.1 Proper fractions",
    },
    {
      page_start: 16,
      page_end: 16,
      text: "CHAPTER 2: FRACTIONS 2.2 Equivalent fractions",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => topic.name),
    ["Numbers", "Fractions"]
  );

  assert.deepEqual(
    topics[0].subtopics.map((item) => item.name),
    ["Counting numbers", "Place value"]
  );
});

test("detects structured body headings without TOC", () => {
  const topics = detectBookTopics([
    {
      page_start: 3,
      page_end: 3,
      text:
        "Page 3 CHAPTER 1: PLANTS 1. 1 Parts of a plant Mada kuu: Plants",
    },
    {
      page_start: 4,
      page_end: 4,
      text:
        "Page 4 CHAPTER 1: PLANTS 1. 2 Uses of plants Mada kuu: Plants",
    },
    {
      page_start: 5,
      page_end: 5,
      text:
        "Page 5 CHAPTER 2: ANIMALS 2. 1 Domestic animals Mada kuu: Animals",
    },
    {
      page_start: 6,
      page_end: 6,
      text:
        "Page 6 CHAPTER 2: ANIMALS 2. 2 Wild animals Mada kuu: Animals",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => topic.name),
    ["Plants", "Animals"]
  );

  assert.deepEqual(
    topics[0].subtopics.map((item) => item.name),
    ["Parts of a plant", "Uses of plants"]
  );
});

test("plain heading fallback requires repetition and rejects one-off story titles", () => {
  const topics = detectBookTopics([
    {
      page_start: 4,
      page_end: 4,
      text:
        "Nyumbani\nTamka sauti.\nKoki na Mugambi",
    },
    {
      page_start: 5,
      page_end: 5,
      text:
        "Nyumbani\nSoma maneno.",
    },
    {
      page_start: 19,
      page_end: 19,
      text:
        "Mazingira\nTamka sauti.",
    },
    {
      page_start: 20,
      page_end: 20,
      text:
        "Mazingira\nTai Mkuu",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => topic.name),
    ["Nyumbani", "Mazingira"]
  );
});

test("does not promote recurring instruction labels", () => {
  const topics = detectBookTopics([
    {
      page_start: 1,
      page_end: 1,
      text: "Tamka sauti\nSarufi\nZoezi",
    },
    {
      page_start: 2,
      page_end: 2,
      text: "Tamka sauti\nSarufi\nZoezi",
    },
  ]);

  assert.equal(topics.length, 0);
});

test("merges overlapping TOC chunks and keeps children inside the correct topic page window", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "YALIYOMO " +
        "UNIT 5: MAZINGIRA ........ 16 " +
        "5. 1 Vitu katika mazingira ........ 16 " +
        "5. 2 Kutunza mazingira ........ 17 " +
        "5. 3 Kifungu cha ufahamu ........ 18 " +
        "UNIT 6: USAFI ........ 19 " +
        "6. 1 Usafi wa mwili ........ 19 6.",
    },
    {
      page_start: 2,
      page_end: 2,
      text:
        "5. 3 Kifungu cha ufahamu ........ 18 " +
        "UNIT 6: USAFI ........ 19 " +
        "6. 1 Usafi wa mwili ........ 19 " +
        "6. 2 Vifaa vya usafi ........ 20 " +
        "6. 3 Mpangilio wa vitendo ........ 21",
    },

    {
      page_start: 16,
      page_end: 16,
      text:
        "UNIT 5: MAZINGIRA 5. 1 Vitu katika mazingira Mada kuu: Mazingira.",
    },
    {
      page_start: 17,
      page_end: 17,
      text:
        "UNIT 5: MAZINGIRA 5. 2 Kutunza mazingira Mada kuu: Mazingira.",
    },
    {
      page_start: 18,
      page_end: 18,
      text:
        "UNIT 5: MAZINGIRA 5. 3 Kifungu cha ufahamu Mada kuu: Mazingira.",
    },

    {
      page_start: 19,
      page_end: 19,
      text:
        "UNIT 6: USAFI 6. 1 Usafi wa mwili Mada kuu: Usafi.",
    },
    {
      page_start: 20,
      page_end: 20,
      text:
        "UNIT 6: USAFI 6. 2 Vifaa vya usafi Mada kuu: Usafi.",
    },
    {
      page_start: 21,
      page_end: 21,
      text:
        "UNIT 6: USAFI 6. 3 Mpangilio wa vitendo Mada kuu: Usafi.",
    },
  ]);

  const mazingira = topics.find(
    (topic) => topic.name === "Mazingira"
  );

  const usafi = topics.find(
    (topic) => topic.name === "Usafi"
  );

  assert.ok(mazingira);
  assert.ok(usafi);

  assert.deepEqual(
    mazingira.subtopics.map(
      (subtopic) => subtopic.name
    ),
    [
      "Vitu katika mazingira",
      "Kutunza mazingira",
      "Kifungu cha ufahamu",
    ]
  );

  assert.deepEqual(
    usafi.subtopics.map((subtopic) => ({
      name: subtopic.name,
      start: subtopic.pageStart,
      end: subtopic.pageEnd,
    })),
    [
      {
        name: "Usafi wa mwili",
        start: 19,
        end: 19,
      },
      {
        name: "Vifaa vya usafi",
        start: 20,
        end: 20,
      },
      {
        name: "Mpangilio wa vitendo",
        start: 21,
        end: 21,
      },
    ]
  );
});


test("parses whitespace-separated TOC entries generically", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "UNIT 1: RESOURCES 3 " +
        "1.1 Soil Care 3 " +
        "1.2 Water Storage 4 " +
        "UNIT 2: PRODUCTION 5 " +
        "2.1 Kitchen Gardening 5 " +
        "2.2 Cooking: Balanced Meals 6",
    },
    {
      page_start: 3,
      page_end: 3,
      text:
        "UNIT 1: RESOURCES 1.1 Soil Care Body text.",
    },
    {
      page_start: 4,
      page_end: 4,
      text:
        "1.2 Water Storage Body text.",
    },
    {
      page_start: 5,
      page_end: 5,
      text:
        "UNIT 2: PRODUCTION 2.1 Kitchen Gardening Body text.",
    },
    {
      page_start: 6,
      page_end: 6,
      text:
        "2.2 Cooking: Balanced Meals Body text.",
    },
  ]);

  assert.equal(topics.length, 2);

  assert.deepEqual(
    topics.map((topic) => ({
      name: topic.name,
      start: topic.pageStart,
      end: topic.pageEnd,
      children: topic.subtopics.map((child) => ({
        name: child.name,
        start: child.pageStart,
        end: child.pageEnd,
      })),
    })),
    [
      {
        name: "Resources",
        start: 3,
        end: 4,
        children: [
          {
            name: "Soil Care",
            start: 3,
            end: 3,
          },
          {
            name: "Water Storage",
            start: 4,
            end: 4,
          },
        ],
      },
      {
        name: "Production",
        start: 5,
        end: 6,
        children: [
          {
            name: "Kitchen Gardening",
            start: 5,
            end: 5,
          },
          {
            name: "Cooking: Balanced Meals",
            start: 6,
            end: 6,
          },
        ],
      },
    ]
  );
});


test("handles multi-page global TOC plus chapter-local subsection TOC", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "CHAPTER 1: NUMBERS ........ 1 " +
        "CHAPTER 2: INTEGERS ........ 29",
    },
    {
      page_start: 3,
      page_end: 3,
      text:
        "CHAPTER 3: PATTERNS ........ 51 " +
        "CHAPTER 4: FUNCTIONS ........ 77",
    },
    {
      page_start: 7,
      page_end: 7,
      text:
        "CHAPTER 1: NUMBERS " +
        "1.1 Properties of numbers ........ 3 " +
        "1.2 Calculations with numbers ........ 7",
    },
    {
      page_start: 9,
      page_end: 9,
      text: "1.1 Properties of numbers body",
    },
    {
      page_start: 13,
      page_end: 13,
      text: "1.2 Calculations with numbers body",
    },
    {
      page_start: 35,
      page_end: 35,
      text: "CHAPTER 2: INTEGERS",
    },
    {
      page_start: 57,
      page_end: 57,
      text: "CHAPTER 3: PATTERNS",
    },
    {
      page_start: 83,
      page_end: 83,
      text: "CHAPTER 4: FUNCTIONS",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => topic.name),
    ["Numbers", "Integers", "Patterns", "Functions"]
  );

  assert.equal(topics[0].pageStart, 7);
  assert.equal(topics[1].pageStart, 35);
  assert.equal(topics[2].pageStart, 57);
  assert.equal(topics[3].pageStart, 83);

  assert.deepEqual(
    topics[0].subtopics.map((child) => ({
      name: child.name,
      start: child.pageStart,
    })),
    [
      {
        name: "Properties of numbers",
        start: 9,
      },
      {
        name: "Calculations with numbers",
        start: 13,
      },
    ]
  );
});

test("keeps numeric title suffixes separate from TOC page references", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "CHAPTER 1: METHODS 1 ........ 12 " +
        "CHAPTER 2: METHODS 2 ........ 30",
    },
    {
      page_start: 14,
      page_end: 14,
      text: "CHAPTER 1: METHODS 1",
    },
    {
      page_start: 32,
      page_end: 32,
      text: "CHAPTER 2: METHODS 2",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => ({
      name: topic.name,
      start: topic.pageStart,
    })),
    [
      { name: "Methods 1", start: 14 },
      { name: "Methods 2", start: 32 },
    ]
  );
});


test("reconciles noisy TOC child names with nearby coded body headings", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "CHAPTER 1: METHODS ........ 1 " +
        "CHAPTER 2: RESULTS ........ 29",
    },
    {
      page_start: 7,
      page_end: 7,
      text:
        "CHAPTER 1: METHODS " +
        "1.1 d ata collection ........ 3 " +
        "1.2 Analysis ........ 7",
    },
    {
      page_start: 9,
      page_end: 9,
      text: "1. 1 Data collection introductory material begins here",
    },
    {
      page_start: 13,
      page_end: 13,
      text: "1. 2 Analysis worked examples begin here",
    },
    {
      page_start: 35,
      page_end: 35,
      text: "CHAPTER 2: RESULTS",
    },
  ]);

  assert.equal(
    topics[0]?.subtopics[0]?.name,
    "Data collection"
  );

  assert.equal(
    topics[0]?.subtopics[0]?.pageStart,
    9
  );
});
test("uses non-topic TOC entries as generic parent range boundaries", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS " +
        "CHAPTER 1: NUMBERS ........ 1 " +
        "Revision ........ 20 " +
        "CHAPTER 2: INTEGERS ........ 29 " +
        "Appendix ........ 40",
    },
    {
      page_start: 7,
      page_end: 7,
      text: "CHAPTER 1: NUMBERS",
    },
    {
      page_start: 35,
      page_end: 35,
      text: "CHAPTER 2: INTEGERS",
    },
    {
      page_start: 60,
      page_end: 60,
      text: "End matter",
    },
  ]);

  assert.deepEqual(
    topics.map((topic) => ({
      name: topic.name,
      start: topic.pageStart,
      end: topic.pageEnd,
    })),
    [
      { name: "Numbers", start: 7, end: 25 },
      { name: "Integers", start: 35, end: 45 },
    ]
  );
});

test("accepts a verified hierarchical teacher outline", () => {
  assert.equal(
    isUsableTeacherBookOutline([
      {
        id: "book:a:1-30",
        name: "Area A",
        pageStart: 1,
        pageEnd: 30,
        subtopics: [
          {
            id: "book-sub:a:a1:2-10",
            name: "Area A1",
            pageStart: 2,
            pageEnd: 10,
          },
          {
            id: "book-sub:a:a2:11-30",
            name: "Area A2",
            pageStart: 11,
            pageEnd: 30,
          },
        ],
      },
      {
        id: "book:b:31-60",
        name: "Area B",
        pageStart: 31,
        pageEnd: 60,
        subtopics: [
          {
            id: "book-sub:b:b1:32-45",
            name: "Area B1",
            pageStart: 32,
            pageEnd: 45,
          },
        ],
      },
    ]),
    true
  );
});

test("rejects a coarse flat outline with giant inferred ranges", () => {
  assert.equal(
    isUsableTeacherBookOutline([
      {
        id: "book:a:12-27",
        name: "Area A",
        pageStart: 12,
        pageEnd: 27,
        subtopics: [],
      },
      {
        id: "book:b:28-59",
        name: "Area B",
        pageStart: 28,
        pageEnd: 59,
        subtopics: [],
      },
      {
        id: "book:c:60-91",
        name: "Area C",
        pageStart: 60,
        pageEnd: 91,
        subtopics: [],
      },
      {
        id: "book:d:92-151",
        name: "Area D",
        pageStart: 92,
        pageEnd: 151,
        subtopics: [],
      },
    ]),
    false
  );
});

test("allows a genuinely granular flat book outline", () => {
  assert.equal(
    isUsableTeacherBookOutline([
      {
        id: "book:a:1-5",
        name: "Area A",
        pageStart: 1,
        pageEnd: 5,
        subtopics: [],
      },
      {
        id: "book:b:6-12",
        name: "Area B",
        pageStart: 6,
        pageEnd: 12,
        subtopics: [],
      },
      {
        id: "book:c:13-18",
        name: "Area C",
        pageStart: 13,
        pageEnd: 18,
        subtopics: [],
      },
      {
        id: "book:d:19-25",
        name: "Area D",
        pageStart: 19,
        pageEnd: 25,
        subtopics: [],
      },
    ]),
    true
  );
});
test("detects overlapping page ranges", () => {
  assert.equal(
    pageRangesOverlap(4, 20, 19, 22),
    true
  );

  assert.equal(
    pageRangesOverlap(4, 18, 19, 22),
    false
  );
});

test("preserves numbered hierarchy from tabbed TOC lines without dot leaders", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text: [
        "TABLE OF CONTENTS",
        "1.  Algebra\t4",
        "1 . 1   Expressions\t4",
        "1.1.1 Simplifying expressions\t5",
        "2) Geometry  9",
        "2. 1 Lines and angles\t9",
        "2 . 1 . 1 Measuring angles  10",
      ].join("\n"),
    },
    { page_start: 4, page_end: 4, text: "1. Algebra" },
    { page_start: 4, page_end: 4, text: "1.1 Expressions" },
    { page_start: 5, page_end: 5, text: "1.1.1 Simplifying expressions" },
    { page_start: 9, page_end: 9, text: "2) Geometry" },
    { page_start: 9, page_end: 9, text: "2.1 Lines and angles" },
    { page_start: 10, page_end: 10, text: "2.1.1 Measuring angles" },
  ]);

  assert.deepEqual(
    topics.map((topic) => ({
      name: topic.name,
      children: topic.subtopics.map((child) => child.name),
    })),
    [
      {
        name: "Algebra",
        children: ["Expressions", "Simplifying expressions"],
      },
      {
        name: "Geometry",
        children: ["Lines and angles", "Measuring angles"],
      },
    ]
  );
});

test("does not promote TOC candidates whose headings are absent from the body", () => {
  const topics = detectBookTopics([
    {
      page_start: 2,
      page_end: 2,
      text:
        "TABLE OF CONTENTS CHAPTER 1: REAL TOPIC ........ 4 " +
        "1.1 Read the story ........ 4 " +
        "CHAPTER 2: ALSO REAL ........ 8 " +
        "2.1 Activity 1 ........ 8",
    },
    {
      page_start: 4,
      page_end: 4,
      text: "A story instruction that does not contain a chapter heading.",
    },
    {
      page_start: 8,
      page_end: 8,
      text: "Previous Next\nCopyright Publisher",
    },
  ]);

  assert.deepEqual(topics, []);
});

test("does not promote repeated navigation or footer text as a body outline", () => {
  const topics = detectBookTopics([
    {
      page_start: 4,
      page_end: 4,
      text: "Previous Next\nCopyright\nAll rights reserved",
    },
    {
      page_start: 5,
      page_end: 5,
      text: "Previous Next\nCopyright\nAll rights reserved",
    },
    {
      page_start: 6,
      page_end: 6,
      text: "Previous Next\nCopyright\nAll rights reserved",
    },
  ]);

  assert.deepEqual(topics, []);
});

test("rejects impossible hierarchical leaf ranges even when parent ranges are valid", () => {
  assert.equal(
    isUsableTeacherBookOutline([
      {
        id: "book:a:1-80",
        name: "Area A",
        pageStart: 1,
        pageEnd: 80,
        subtopics: [
          {
            id: "book-sub:a:a1:2-40",
            name: "Overly broad leaf",
            pageStart: 2,
            pageEnd: 40,
          },
          {
            id: "book-sub:a:a2:41-80",
            name: "Another broad leaf",
            pageStart: 41,
            pageEnd: 80,
          },
        ],
      },
      {
        id: "book:b:81-90",
        name: "Area B",
        pageStart: 81,
        pageEnd: 90,
        subtopics: [
          {
            id: "book-sub:b:b1:81-90",
            name: "Leaf B",
            pageStart: 81,
            pageEnd: 90,
          },
        ],
      },
    ]),
    false
  );
});

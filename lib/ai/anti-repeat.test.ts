import assert from "node:assert/strict";
import test from "node:test";

import type { ExamBlueprint } from "../blueprint/types.ts";
import {
  generateQuestionContentWithCompletion,
  materiallyDuplicatesQuestion,
} from "./generation-core.ts";


function antiRepeatBlueprint(): ExamBlueprint {
  return {
    blueprintVersion: 1,
    totalMarks: 6,
    durationMinutes: 20,

    component: {
      id: "component-practical",
      paperCode: "233/3",
      displayName: "Practical",
      componentType: "PRACTICAL",
    },

    sections: [
      {
        id: "section-01",
        label: "Practical task planning",
        slotIds: ["slot-01", "slot-02"],
      },
    ],

    topicAllocations: [
      {
        curriculumId: "curriculum-a",
        parentId: "parent-a",
        parentName: "Matter",
        displayName: "Mixtures",
      },
      {
        curriculumId: "curriculum-b",
        parentId: "parent-b",
        parentName: "Measurement",
        displayName: "Length",
      },
    ],

    questionSlots: [
      {
        id: "slot-01",
        sectionId: "section-01",
        targetMarks: 2,
        questionFamily: "practical_observation",
        questionFamilyLabel: "Observation",
        curriculumTargetIds: ["curriculum-a"],
        cognitiveDemand: "FOUNDATIONAL",
        constraints: [
          "KEEP_WITHIN_COMPONENT_PROFILE",
          "NO_DANGEROUS_OR_UNSUPPORTED_PROCEDURE",
        ],
      },
      {
        id: "slot-02",
        sectionId: "section-01",
        targetMarks: 4,
        questionFamily: "practical_measurement",
        questionFamilyLabel: "Measurement",
        curriculumTargetIds: ["curriculum-b"],
        cognitiveDemand: "APPLICATION",
        constraints: [
          "KEEP_WITHIN_COMPONENT_PROFILE",
          "NO_DANGEROUS_OR_UNSUPPORTED_PROCEDURE",
        ],
      },
    ],
  } as unknown as ExamBlueprint;
}


test("changed numbers do not make the same whole question unique", () => {
  const oldQuestion =
    "A farmer has 56 mangoes and packs them equally into 7 boxes. How many mangoes are in each box?";

  const candidate =
    "A farmer has 72 mangoes and packs them equally into 8 boxes. How many mangoes are in each box?";

  assert.equal(
    materiallyDuplicatesQuestion(candidate, [oldQuestion]),
    true
  );
});


test("sharing one number does not make unrelated whole questions duplicates", () => {
  const oldQuestion =
    "A shopkeeper sold 56 books on Monday. Calculate the total revenue earned.";

  const candidate =
    "Calculate the area of a rectangle measuring 56 cm by 12 cm.";

  assert.equal(
    materiallyDuplicatesQuestion(candidate, [oldQuestion]),
    false
  );
});


test("near-identical whole-question wording is detected", () => {
  const oldQuestion =
    "Explain why separating mixtures is useful in everyday life.";

  const candidate =
    "Explain why separation of mixtures is useful in everyday life.";

  assert.equal(
    materiallyDuplicatesQuestion(candidate, [oldQuestion]),
    true
  );
});


test("genuinely different questions are not treated as duplicates", () => {
  const oldQuestion =
    "Explain why separating mixtures is useful in everyday life.";

  const candidate =
    "Using a ruler, measure the length of the sample and record the result in centimetres.";

  assert.equal(
    materiallyDuplicatesQuestion(candidate, [oldQuestion]),
    false
  );
});


test("historical duplicate retries only the current batch and clears partial attempt content", async () => {
  let calls = 0;

  const historicalQuestion =
    "Using a ruler, measure the length of the sample and record the result in centimetres.";

  const firstQuestion =
    "Observe the supplied mixture and state two visible properties.";

  const correctedSecondQuestion =
    "Measure the width of the supplied object and record the result using the appropriate metric unit.";

  const sections = await generateQuestionContentWithCompletion(
    {
      blueprint: antiRepeatBlueprint(),
      topics: [],
      avoidQuestions: [historicalQuestion],
    },

    async (messages) => {
      calls++;

      if (calls === 1) {
        return JSON.stringify({
          questions: [
            {
              slotId: "slot-01",
              text: firstQuestion,
              topic: "Mixtures",
              options: [],
              visual: null,
            },
            {
              slotId: "slot-02",
              text: historicalQuestion,
              topic: "Length",
              options: [],
              visual: null,
            },
          ],
        });
      }

      const retryPrompt = messages.at(-1)?.content ?? "";

      assert.match(
        retryPrompt,
        /materially duplicates a recent or current exam question/i
      );

      return JSON.stringify({
        questions: [
          {
            slotId: "slot-01",
            text: firstQuestion,
            topic: "Mixtures",
            options: [],
            visual: null,
          },
          {
            slotId: "slot-02",
            text: correctedSecondQuestion,
            topic: "Length",
            options: [],
            visual: null,
          },
        ],
      });
    }
  );

  assert.equal(calls, 2);

  assert.equal(
    sections[0].questions[0].text,
    firstQuestion
  );

  assert.equal(
    sections[0].questions[1].text,
    correctedSecondQuestion
  );
});


test("two questions generated in the same batch cannot duplicate each other", async () => {
  let calls = 0;

  const duplicateOne =
    "Observe the supplied mixture and state two visible properties.";

  const duplicateTwo =
    "Observe the supplied mixture and state two visible properties.";

  const correctedOne =
    "Observe the supplied mixture and describe its visible appearance.";

  const correctedTwo =
    "Using a ruler, determine the length of the supplied object in centimetres.";

  const sections = await generateQuestionContentWithCompletion(
    {
      blueprint: antiRepeatBlueprint(),
      topics: [],
      avoidQuestions: [],
    },

    async () => {
      calls++;

      return JSON.stringify({
        questions:
          calls === 1
            ? [
                {
                  slotId: "slot-01",
                  text: duplicateOne,
                  topic: "Mixtures",
                  options: [],
                  visual: null,
                },
                {
                  slotId: "slot-02",
                  text: duplicateTwo,
                  topic: "Length",
                  options: [],
                  visual: null,
                },
              ]
            : [
                {
                  slotId: "slot-01",
                  text: correctedOne,
                  topic: "Mixtures",
                  options: [],
                  visual: null,
                },
                {
                  slotId: "slot-02",
                  text: correctedTwo,
                  topic: "Length",
                  options: [],
                  visual: null,
                },
              ],
      });
    }
  );

  assert.equal(calls, 2);

  assert.equal(
    sections[0].questions[0].text,
    correctedOne
  );

  assert.equal(
    sections[0].questions[1].text,
    correctedTwo
  );
});

test("recent questions are included in the staged prompt as compact anti-repeat guidance", async () => {
  const recentQuestion =
    "A farmer has 56 mangoes and packs them equally into 7 boxes. How many mangoes are in each box?";

  let prompt = "";

  await generateQuestionContentWithCompletion(
    {
      blueprint: antiRepeatBlueprint(),
      topics: [],
      avoidQuestions: [recentQuestion],
    },

    async (messages) => {
      prompt = messages.at(-1)?.content ?? "";

      return JSON.stringify({
        questions: [
          {
            slotId: "slot-01",
            text: "Observe the supplied mixture and record two visible properties.",
            topic: "Mixtures",
            options: [],
            visual: null,
          },
          {
            slotId: "slot-02",
            text: "Using a ruler, determine the width of the supplied object in centimetres.",
            topic: "Length",
            options: [],
            visual: null,
          },
        ],
      });
    }
  );

  assert.match(prompt, /ANTI_REPEAT:/);
  assert.match(prompt, /RECENT_QUESTIONS=/);
  assert.match(prompt, /farmer has 56 mangoes/i);
  assert.match(prompt, /Changing only names, numbers, units, objects, or surface wording does not make a question new/i);
});

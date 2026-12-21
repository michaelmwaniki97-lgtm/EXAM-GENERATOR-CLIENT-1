import assert from "node:assert/strict";
import test from "node:test";
import { eligiblePrescribedTexts, prescribedTextProvenance, validatePrescribedTextSelection, type PrescribedTextRecord } from "./registry.ts";

const work: PrescribedTextRecord = { id: "work-1", registryVersion: "2026.1", educationSystem: "8-4-4", subjectId: "english", gradeId: "form-4", effectiveFromYear: 2026, effectiveToYear: 2030, officialTitle: "Verified work", officialAuthor: "Verified author", literaryCategory: "novel", componentCode: "101/3", verificationStatus: "verified_official", lifecycleStatus: "active", officialSourceReference: "Official schedule", officialSourceUrl: null };
const context = { educationSystem: "8-4-4" as const, subjectId: "english", gradeId: "form-4", year: 2026, componentCode: "101/3" };
test("registry admits only active verified works matching year, subject, grade and component", () => {
  assert.deepEqual(eligiblePrescribedTexts([work, { ...work, id: "pending", verificationStatus: "pending_verification" }], context).map((row) => row.id), ["work-1"]);
  assert.equal(validatePrescribedTextSelection([work], "work-1", { ...context, componentCode: "101/2" })?.id, "work-1");
});
test("legacy component_code is not an eligibility authority", () => {
  assert.equal(eligiblePrescribedTexts([work], { ...context, componentCode: "101/2" }).length, 1);
});
test("provenance freezes the selected registry version without granting text access", () => {
  assert.deepEqual(prescribedTextProvenance(work), { prescribedTextId: "work-1", registryVersion: "2026.1", title: "Verified work", author: "Verified author", category: "novel", componentCode: "101/3", sourceReference: "Official schedule", verificationStatus: "verified_official" });
});

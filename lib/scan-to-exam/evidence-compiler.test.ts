import assert from "node:assert/strict";
import test from "node:test";
import type { ScanSession } from "./contracts.ts";
import { compileScanTextEvidence, compileScanVisualEvidence, parseScanEvidenceSnapshot, snapshotScanEvidence } from "./evidence-compiler.ts";
import { assertOwnedConfirmedScanRevision } from "./revision-policy.ts";
import { MAX_SCAN_EVIDENCE_CHARACTERS } from "./config.ts";

const page = (id: string, position: number, text: string) => ({ id, position, versionId: `version-${id}`, version: 2, filename: `${id}.png`, mimeType: "image/png" as const, rotation: 0, extractionStatus: "corrected", extractedText: "", correctedText: text, uncertainNotes: [] });
const selection = (id: string, pageId: string) => ({ id, type: "whole_page" as const, pageId, pageVersionId: `version-${pageId}`, instructions: "", stale: false });
const session: ScanSession = { id: "teacher-session", title: "Pages", permissionConfirmed: true, status: "draft", reviewedRevision: null, assessmentInstructions: "Test knowledge", pages: [page("one", 0, "First page."), page("two", 1, "Second page.")], crops: [], selections: [selection("first", "one"), selection("second", "two")] };

test("confirmed multi-page text reaches generation in source page order", () => {
  const snapshot = parseScanEvidenceSnapshot(JSON.parse(JSON.stringify(snapshotScanEvidence(session))));
  const evidence = compileScanTextEvidence(snapshot, session.id);
  assert.deepEqual(evidence.map(e => [e.pageStart, e.text]), [[1, "First page."], [2, "Second page."]]);
  assert.equal(snapshot.assessmentInstructions, "Test knowledge");
});
test("large collections require a bounded selection before generation", () => {
  const pages = Array.from({ length: 30 }, (_, index) => page(`page-${index}`, index, "A".repeat(5000)));
  const input: ScanSession = { ...session, pages, selections: pages.map(item => selection(item.id, item.id)) };
  assert.ok(pages.reduce((total, item) => total + item.correctedText.length, 0) > MAX_SCAN_EVIDENCE_CHARACTERS);
  assert.throws(() => compileScanTextEvidence(snapshotScanEvidence(input), input.id), /too large for one exam/);
});

test("whole-page and text-span exclusions never reach compiled generation evidence", () => {
  const input = { ...session, pages: [page("one", 0, "Keep this. SECRET Remove. Keep that."), page("two", 1, "Do not send.")], selections: [...session.selections, { id: "block", type: "exclude_text_span" as const, pageId: "one", pageVersionId: "version-one", textStart: 11, textEnd: 26, instructions: "", stale: false }, { id: "page-block", type: "exclude_page" as const, pageId: "two", pageVersionId: "version-two", instructions: "", stale: false }] };
  const output = compileScanTextEvidence(snapshotScanEvidence(input), input.id);
  assert.equal(output.map(e => e.text).join(" "), "Keep this. Keep that.");
  assert.equal(output.some(e => e.text.includes("SECRET") || e.text.includes("Do not send")), false);
});

test("empty and crop-only selections cannot be confirmed for text generation", () => {
  assert.throws(() => compileScanTextEvidence(snapshotScanEvidence({ ...session, pages: [page("one", 0, "")], selections: [selection("first", "one")] }), session.id), /nonempty/);
  assert.throws(() => compileScanTextEvidence(snapshotScanEvidence({ ...session, selections: [{ id: "crop", type: "crop", cropId: "crop-1", cropMode: "exact", instructions: "", stale: false }] }), session.id), /Crops alone/);
  assert.throws(() => compileScanTextEvidence(snapshotScanEvidence({ ...session, pages: [{ ...page("one", 0, "Unreviewed"), extractionStatus: "machine_extracted" }], selections: [selection("first", "one")] }), session.id), /teacher-reviewed/);
});

test("stale page selections and earlier revision formats require reconfirmation", () => {
  assert.throws(() => snapshotScanEvidence({ ...session, selections: [{ ...session.selections[0], stale: true }] }), /stale/);
  assert.throws(() => parseScanEvidenceSnapshot({ ...snapshotScanEvidence(session), version: 2 }), /reconfirmation/);
});

test("tenant and revision policy denies unauthorized or stale evidence", () => {
  const row = { teacher_id: "teacher-a", revision: 3, reviewed_revision: 3, status: "reviewed" };
  assert.doesNotThrow(() => assertOwnedConfirmedScanRevision(row, "teacher-a", 3));
  assert.throws(() => assertOwnedConfirmedScanRevision(row, "teacher-b", 3), /does not belong/);
  assert.throws(() => assertOwnedConfirmedScanRevision({ ...row, reviewed_revision: null, status: "draft" }, "teacher-a", 3), /changed/);
  assert.throws(() => assertOwnedConfirmedScanRevision(row, "teacher-a", 2), /changed/);
});

test("only exact, reviewed crops survive visual compilation and page exclusions", () => {
  const visualSession: ScanSession = { ...session, crops: [
    { id: "crop-1", pageId: "one", pageVersionId: "version-one", name: "Triangle", instructions: "Use the triangle", bounds: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 } },
    { id: "crop-2", pageId: "two", pageVersionId: "version-two", name: "Private", instructions: "", bounds: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 } },
  ], selections: [
    { id: "exact", type: "crop", cropId: "crop-1", cropMode: "exact", instructions: "", stale: false },
    { id: "excluded", type: "crop", cropId: "crop-2", cropMode: "exact", instructions: "", stale: false },
    { id: "block", type: "exclude_page", pageId: "two", pageVersionId: "version-two", instructions: "", stale: false },
  ] };
  const snapshot = snapshotScanEvidence(visualSession, true);
  assert.deepEqual(compileScanVisualEvidence(snapshot, visualSession.id).map(crop => crop.cropId), ["crop-1"]);
  assert.deepEqual(compileScanTextEvidence(snapshot, visualSession.id, true), []);
  assert.throws(() => compileScanVisualEvidence({ ...snapshot, crops: snapshot.crops?.map(crop => crop.cropId === "crop-1" ? { ...crop, pageVersionId: "stale" } : crop) }, visualSession.id), /stale/);
  assert.deepEqual(compileScanVisualEvidence(snapshotScanEvidence(visualSession, false), visualSession.id), []);
});

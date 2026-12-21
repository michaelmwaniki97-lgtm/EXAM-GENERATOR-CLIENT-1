import assert from "node:assert/strict";
import test from "node:test";
import { hasUsableDocumentHierarchy, recoverDocumentHierarchy, selectableHierarchyLeaves } from "./document-hierarchy.ts";

test("reconciles native bookmarks, printed TOC and body heading into a deep verified tree", () => {
  const tree = recoverDocumentHierarchy({ pageCount: 59, candidates: [
    { name: "Chapter One", page: 1, depth: 1, source: "bookmark", bodyVerified: true },
    { name: "Chapter One", page: 1, depth: 1, source: "toc", bodyVerified: true },
    { name: "Chapter One", page: 1, depth: 1, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "1.1 Fractions", page: 3, depth: 2, source: "bookmark", bodyVerified: true },
    { name: "Equivalent fractions", page: 4, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "Adding fractions", page: 18, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "1.2 Decimals", page: 35, depth: 2, source: "bookmark", bodyVerified: true },
    { name: "Place value", page: 36, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
  ] });
  assert.equal(tree[0].children[0].children.length, 2);
  assert.equal(tree[0].pageEnd, 59);
  assert.equal(tree[0].children[0].pageEnd, 34);
  assert.equal(hasUsableDocumentHierarchy(tree), true);
  assert.equal(selectableHierarchyLeaves(tree).length, 3);
});

test("keeps broad parents but rejects broad selectable leaves", () => {
  const tree = recoverDocumentHierarchy({ pageCount: 68, candidates: [
    { name: "Measurement", page: 1, depth: 1, source: "bookmark", bodyVerified: true },
    { name: "Area", page: 2, depth: 2, source: "bookmark", bodyVerified: true },
    { name: "Rectangle", page: 3, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "Triangle", page: 20, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "Circle", page: 40, depth: 3, source: "body", bodyVerified: true, styleScore: .14 },
  ] });
  assert.equal(tree[0].accepted, true);
  assert.equal(tree[0].children[0].accepted, true);
  assert.equal(selectableHierarchyLeaves(tree).length, 3);
});

test("rejects stale TOC destinations, exercise noise and guessed-only structure", () => {
  const tree = recoverDocumentHierarchy({ pageCount: 40, candidates: [
    { name: "Exercise 7", page: 4, depth: 1, source: "body", bodyVerified: true, styleScore: .14 },
    { name: "Stale chapter", page: 10, depth: 1, source: "bookmark", bodyVerified: false },
    { name: "Copied contents", page: 15, depth: 1, source: "toc", bodyVerified: false },
  ] });
  assert.equal(hasUsableDocumentHierarchy(tree), false);
  assert.equal(tree.some(node => node.accepted), false);
});

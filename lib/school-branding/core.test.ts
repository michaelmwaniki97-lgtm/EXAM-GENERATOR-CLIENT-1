import test from "node:test";
import assert from "node:assert/strict";
import { MAX_BADGE_BYTES, parseSchoolBrandingSnapshot, validateBadge } from "./core.ts";

test("badge validation accepts real image signatures and rejects unsupported or oversized content", () => {
  assert.equal(validateBadge(new Uint8Array([0x89,0x50,0x4e,0x47,0,0,0,0,0,0,0,0,0x49,0x48,0x44,0x52,0,0,0,0,0,0,0,0])), "image/png");
  assert.equal(validateBadge(new Uint8Array([0xff,0xd8,0xff,0,0])), "image/jpeg");
  assert.equal(validateBadge(new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50])), "image/webp");
  assert.throws(() => validateBadge(new Uint8Array([1,2,3])), /valid PNG, JPEG, or WebP/);
  assert.throws(() => validateBadge(new Uint8Array(MAX_BADGE_BYTES + 1)), /smaller than 900 KB/);
});

test("only a bounded versioned branding snapshot is accepted for historical documents", () => {
  const valid = { version: 1, enabled: true, schoolName: "Example School", motto: null, address: null, contactDetails: null, badgeId: null, badgeMime: null };
  assert.deepEqual(parseSchoolBrandingSnapshot(valid), valid);
  assert.equal(parseSchoolBrandingSnapshot({ ...valid, schoolName: "x".repeat(161) }), null);
  assert.equal(parseSchoolBrandingSnapshot({ ...valid, badgeMime: "image/webp" }), null);
  assert.equal(parseSchoolBrandingSnapshot({ ...valid, version: 2 }), null);
});

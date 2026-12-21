import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBankFilters, ownedBankRow } from "./listing.ts";
test("normalizes combined filters safely",()=>assert.deepEqual(normalizeBankFilters({grade:" g ",marks:"4",visual:"1",q:"  algebra  "}).marks,4));
test("rejects invalid marks",()=>assert.equal(normalizeBankFilters({marks:"-2"}).marks,null));
test("direct item and version ownership cannot be bypassed",()=>assert.equal(ownedBankRow({teacher_id:"teacher-b",id:"version-b"},"teacher-a"),null));

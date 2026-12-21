import assert from "node:assert/strict";
import test from "node:test";
import { prescribedTextSelectorState } from "./prescribed-text-state.ts";
const context={educationSystem:"8-4-4" as const,subjectId:"english",gradeId:"form-4",year:2026,componentCode:"101/3"};
test("selector remains dormant when production component rules are not verified",()=>{assert.deepEqual(prescribedTextSelectorState(context,[],false,false),{visible:false,reason:"unsupported",works:[]});});

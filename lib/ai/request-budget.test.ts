import test from "node:test";import assert from "node:assert/strict";import {assertRequestBudget,estimateRequestBudget} from "./request-budget.ts";
test("budget accepts a small text-only request",()=>assert.equal(estimateRequestBudget({system:"a",assessment:"b",teacher:"c",sourceText:["d"],imageCount:0,structuredOverhead:"e"}).fits,true));
test("budget rejects an oversized request without truncation",()=>assert.throws(()=>assertRequestBudget({system:"",assessment:"",teacher:"x".repeat(200000),sourceText:[],imageCount:4,structuredOverhead:""}))); 

import assert from "node:assert/strict";
import test from "node:test";
import { selectOwnedVersion } from "./detail.ts";
const rows=[{itemId:"a",version:1,payload:{text:"v1",visuals:["one"]}},{itemId:"a",version:2,payload:{text:"v2",visuals:["one","two"]}},{itemId:"b",version:1,payload:{text:"foreign"}}];
test("current and older immutable versions select their own snapshot",()=>{assert.equal(selectOwnedVersion(rows,"a")?.payload.text,"v2");assert.equal(selectOwnedVersion(rows,"a",1)?.payload.text,"v1")});
test("item/version swapping is rejected",()=>assert.equal(selectOwnedVersion(rows,"a",3),null));
test("foreign item is unavailable",()=>assert.equal(selectOwnedVersion(rows,"x"),null));

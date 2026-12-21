import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { recognizePrintedEnglish, runLocalScanOcr } from "./local-ocr.ts";

function image(label:string) {
  const canvas=createCanvas(1100,320),context=canvas.getContext("2d");
  context.fillStyle="white";context.fillRect(0,0,1100,320);
  context.fillStyle="black";context.font="44px Arial";context.fillText(label,35,145);
  return new Uint8Array(canvas.toBuffer("image/png"));
}
function page(bytes:Uint8Array,id:string) {return {id,storage_key:`private-${id}`,byte_size:bytes.length,content_sha256:createHash("sha256").update(bytes).digest("hex"),mime_type:"image/png" as const,rotation:0};}

test("local English OCR reads a known printed page without a provider",async()=>{
  const bytes=image("The rectangular garden is 8 metres long.");
  const result=await runLocalScanOcr({page:page(bytes,"one"),readPrivate:async()=>bytes,recognize:recognizePrintedEnglish,save:async()=>{}});
  assert.match(result,/rectangular garden is 8 metres long/i);
});

test("sequential multi-page OCR keeps page identities and allows retry after partial failure",async()=>{
  const first=image("Page one has circles."),second=image("Page two has triangles.");
  const saved=new Map<string,string>();let failSecond=true;
  const run=(id:string,bytes:Uint8Array)=>runLocalScanOcr({page:page(bytes,id),readPrivate:async()=>bytes,
    recognize:async()=>{if(id==="two"&&failSecond)throw new Error("temporary failure");return id==="one"?"Page one has circles.":"Page two has triangles.";},
    save:async(version,text)=>{saved.set(version,text);}});
  await run("one",first);
  await assert.rejects(()=>run("two",second),/temporary failure/);
  assert.deepEqual([...saved.keys()],["one"]);
  failSecond=false;await run("two",second);
  assert.match(saved.get("two")??"",/triangles/);
});

test("failed integrity and empty OCR never save or replace a transcription",async()=>{
  const bytes=image("Teacher source text");let saves=0;
  const input={page:page(bytes,"one"),readPrivate:async()=>bytes,recognize:async()=>" ",save:async()=>{saves++}};
  await assert.rejects(()=>runLocalScanOcr(input),/No readable printed text/);
  await assert.rejects(()=>runLocalScanOcr({...input,page:{...input.page,content_sha256:"0".repeat(64)}}),/integrity/);
  assert.equal(saves,0);
});

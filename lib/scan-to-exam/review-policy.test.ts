import assert from "node:assert/strict";
import test from "node:test";
import type { ScanSession } from "./contracts.ts";
import { assertSelectedScanTextReviewed } from "./review-policy.ts";

const base: ScanSession = { id:"s",title:"s",permissionConfirmed:true,status:"draft",reviewedRevision:null,assessmentInstructions:"",crops:[],pages:[{id:"p",position:0,versionId:"v",version:2,filename:"p.png",mimeType:"image/png",rotation:0,extractionStatus:"machine_extracted",extractedText:"OCR text",correctedText:"",uncertainNotes:[]}],selections:[{id:"e",type:"whole_page",pageId:"p",pageVersionId:"v",instructions:"",stale:false}] };
test("selected raw AI transcription cannot be confirmed",()=>assert.throws(()=>assertSelectedScanTextReviewed(base),/correction/));
test("saving nonempty teacher correction permits confirmation",()=>assert.doesNotThrow(()=>assertSelectedScanTextReviewed({...base,pages:[{...base.pages[0],extractionStatus:"corrected",correctedText:"Teacher checked text"}]})));
test("empty correction cannot approve selected AI text",()=>assert.throws(()=>assertSelectedScanTextReviewed({...base,pages:[{...base.pages[0],extractionStatus:"corrected"}]}),/nonempty/));
test("excluded and crop-only evidence do not require text correction",()=>{
  assert.doesNotThrow(()=>assertSelectedScanTextReviewed({...base,selections:[{...base.selections[0],type:"exclude_page"}]}));
  assert.doesNotThrow(()=>assertSelectedScanTextReviewed({...base,selections:[{id:"c",type:"crop",cropId:"crop",cropMode:"exact",instructions:"",stale:false}]}));
});

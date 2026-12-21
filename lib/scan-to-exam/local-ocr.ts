import { createHash } from "node:crypto";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import englishData from "@tesseract.js-data/eng";
import { MAX_SCAN_IMAGE_BYTES } from "./config.ts";
import { imageSignatureType, validateScanImageDimensions } from "./validation.ts";
import type { ScanImageType } from "./contracts.ts";

export type LocalOcrPage = { id:string; storage_key:string; byte_size:number; content_sha256:string; mime_type:ScanImageType; rotation:number };

/** Owner-scoped reads and a version checked save are supplied by the caller. */
export async function runLocalScanOcr(input: {
  page: LocalOcrPage;
  readPrivate: (key:string)=>Promise<Uint8Array>;
  recognize: (bytes:Uint8Array, rotation:number)=>Promise<string>;
  save: (versionId:string, text:string)=>Promise<void>;
}) {
  const bytes = await input.readPrivate(input.page.storage_key);
  if (bytes.length !== input.page.byte_size || bytes.length < 1 || bytes.length > MAX_SCAN_IMAGE_BYTES ||
      imageSignatureType(bytes) !== input.page.mime_type || validateScanImageDimensions(bytes, input.page.mime_type) ||
      createHash("sha256").update(bytes).digest("hex") !== input.page.content_sha256) {
    throw new Error("Private scan image failed integrity validation.");
  }
  const text = (await input.recognize(bytes, input.page.rotation)).replace(/\r\n?/g,"\n").replace(/\u0000/g,"").trim();
  if (!text) throw new Error("No readable printed text found. Enter the transcription manually or retry with a clearer picture.");
  if (text.length > 50000) throw new Error("OCR text is too long for one page. Transcribe the relevant portion manually.");
  await input.save(input.page.id,text);
  return text;
}

let active = false;
/** One bounded worker per server process; all assets are installed locally. */
export async function recognizePrintedEnglish(bytes:Uint8Array, rotation:number):Promise<string> {
  if (active) throw new Error("OCR is busy. Retry this page in a moment.");
  if (![0,90,180,270].includes(rotation)) throw new Error("Rotate the page to a supported orientation before OCR.");
  active = true;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  try {
    const image = await loadImage(Buffer.from(bytes));
    const scale = Math.min(1, 2400 / Math.max(image.width,image.height), Math.sqrt(4_000_000 / (image.width*image.height)));
    const width = Math.max(1,Math.floor(image.width*scale)), height = Math.max(1,Math.floor(image.height*scale));
    const canvas = createCanvas(rotation % 180 ? height : width, rotation % 180 ? width : height);
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.rotate(rotation*Math.PI/180);
    ctx.drawImage(image,-width/2,-height/2,width,height);
    const language = englishData as {langPath:string;gzip:boolean};
    const deadline = new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(new Error("OCR timed out. Retry this page or transcribe it manually."));},60_000);});
    const creating = createWorker("eng",1,{langPath:language.langPath,gzip:language.gzip,cacheMethod:"none"}).then(created=>{
      if (expired) void created.terminate();
      return created;
    });
    worker = await Promise.race([creating,deadline]);
    const result = await Promise.race([worker.recognize(canvas.toBuffer("image/png")),deadline]);
    return result.data.text;
  } finally {
    if (timer) clearTimeout(timer);
    await worker?.terminate().catch(()=>{});
    active = false;
  }
}

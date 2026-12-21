import "server-only";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readPrivateScan } from "./storage";
import { MAX_SCAN_IMAGE_BYTES } from "./config";
import { imageSignatureType, validateScanImageDimensions } from "./validation";
import type { ScanBounds } from "./contracts";
/** Crops server-side from the teacher-owned original. Bounds are normalized and validated before this call. */
export async function cropTeacherScan(storageKey:string, bounds:ScanBounds) {
  const bytes=await readPrivateScan(storageKey),type=imageSignatureType(bytes);
  if(!type||bytes.length>MAX_SCAN_IMAGE_BYTES||validateScanImageDimensions(bytes,type))throw new Error("Scan picture dimensions are unsupported for cropping.");
  const image=await loadImage(Buffer.from(bytes));
  const sx=Math.floor(bounds.x*image.width), sy=Math.floor(bounds.y*image.height), sw=Math.max(1,Math.floor(bounds.width*image.width)), sh=Math.max(1,Math.floor(bounds.height*image.height));
  if(sx<0||sy<0||sx+sw>image.width||sy+sh>image.height) throw new Error("Crop is outside the source page.");
  const scale=Math.min(1,1280/Math.max(sw,sh)), canvas=createCanvas(Math.max(1,Math.floor(sw*scale)),Math.max(1,Math.floor(sh*scale)));
  canvas.getContext("2d").drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
  const data=canvas.toBuffer("image/png"); if(!data.length||data.length>2*1024*1024) throw new Error("Crop is too large."); return data;
}

import { MAX_SCAN_IMAGE_BYTES, MAX_SCAN_IMAGE_PIXELS, MAX_SCAN_UPLOAD_BATCH } from "./config.ts";
import { SCAN_IMAGE_TYPES, type ScanBounds, type ScanImageType } from "./contracts.ts";
export function validateScanImage(file: { type?: string; size?: number } | null) {
  if (!file || !SCAN_IMAGE_TYPES.includes(file.type as ScanImageType)) return "Upload a JPEG, PNG, or WebP image.";
  if (!Number.isFinite(file.size) || file.size! < 1 || file.size! > MAX_SCAN_IMAGE_BYTES) return "Each image must be no larger than 5 MiB.";
  return null;
}
export function validateScanBatch(files: Array<{ type?: string; size?: number }>): string | null {
  if (files.length < 1 || files.length > MAX_SCAN_UPLOAD_BATCH) return `Choose one to ${MAX_SCAN_UPLOAD_BATCH} pictures per batch.`;
  for (const file of files) {
    const invalid = validateScanImage(file);
    if (invalid) return invalid;
  }
  return null;
}
export function imageSignatureType(bytes: Uint8Array): ScanImageType | null {
  if (bytes.length >= 3 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return "image/jpeg";
  if (bytes.length >= 8 && String.fromCharCode(...bytes.slice(1,4)) === "PNG" && bytes[0]===0x89) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP") return "image/webp";
  return null;
}
export function validateScanImageDimensions(bytes: Uint8Array, type: ScanImageType): string | null {
  let width = 0, height = 0;
  if (type === "image/png" && bytes.length >= 24 && String.fromCharCode(...bytes.slice(12, 16)) === "IHDR") {
    width = (bytes[16] * 2 ** 24 + bytes[17] * 2 ** 16 + bytes[18] * 256 + bytes[19]) >>> 0;
    height = (bytes[20] * 2 ** 24 + bytes[21] * 2 ** 16 + bytes[22] * 256 + bytes[23]) >>> 0;
  } else if (type === "image/jpeg") {
    for (let offset = 2; offset + 9 < bytes.length;) {
      if (bytes[offset] !== 0xff) break;
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
      if (offset + 2 > bytes.length) break;
      const length = bytes[offset] * 256 + bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) {
        height = bytes[offset + 3] * 256 + bytes[offset + 4];
        width = bytes[offset + 5] * 256 + bytes[offset + 6];
        break;
      }
      offset += length;
    }
  } else if (type === "image/webp" && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === "VP8X") {
      width = 1 + bytes[24] + bytes[25] * 256 + bytes[26] * 65536;
      height = 1 + bytes[27] + bytes[28] * 256 + bytes[29] * 65536;
    } else if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      width = (bytes[26] + bytes[27] * 256) & 0x3fff;
      height = (bytes[28] + bytes[29] * 256) & 0x3fff;
    } else if (chunk === "VP8L" && bytes[20] === 0x2f) {
      width = 1 + bytes[21] + ((bytes[22] & 0x3f) << 8);
      height = 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10);
    }
  }
  return width > 0 && height > 0 && width <= 8000 && height <= 8000 && width * height <= MAX_SCAN_IMAGE_PIXELS ? null : "Picture dimensions are unsupported or exceed 24 megapixels or 8000 pixels on one side.";
}
export function validBounds(value: unknown): value is ScanBounds { const v=value as ScanBounds; return !!v && [v.x,v.y,v.width,v.height].every(n=>typeof n==="number"&&Number.isFinite(n)) && v.x>=0&&v.y>=0&&v.width>0&&v.height>0&&v.x+v.width<=1&&v.y+v.height<=1; }

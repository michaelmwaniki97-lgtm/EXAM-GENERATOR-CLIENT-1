import "server-only";

import path from "node:path";
import { mkdir, readFile, writeFile, lstat, rm } from "node:fs/promises";
import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const SBA_MEDIA_MAX_BYTES = 30_000_000;
export const sbaMime = (bytes: Uint8Array): { mime: string; extension: string; medium: "photo" | "video" | "audio" } | null => {
  const str = (start: number, end: number) => Buffer.from(bytes.subarray(start, end)).toString("ascii");
  if (bytes.length >= 16 && bytes[0] === 0x89 && str(1, 4) === "PNG" &&
      bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10 &&
      str(12, 16) === "IHDR")
    return { mime: "image/png", extension: "png", medium: "photo" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return { mime: "image/jpeg", extension: "jpg", medium: "photo" };
  if (bytes.length >= 12 && str(0, 4) === "RIFF" && str(8, 12) === "WEBP")
    return { mime: "image/webp", extension: "webp", medium: "photo" };
  if (bytes.length >= 12 && str(4, 8) === "ftyp")
    return { mime: "video/mp4", extension: "mp4", medium: "video" };
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return { mime: "video/webm", extension: "webm", medium: "video" };
  if (bytes.length >= 12 && str(0, 4) === "RIFF" && str(8, 12) === "WAVE")
    return { mime: "audio/wav", extension: "wav", medium: "audio" };
  if (bytes.length >= 3 && str(0, 3) === "ID3")
    return { mime: "audio/mpeg", extension: "mp3", medium: "audio" };
  return null;
};

export function sbaAssetKey(owner: string, record: string, asset: string, extension: string) {
  if (![owner, record, asset].every(value => UUID.test(value)) ||
      !/^(png|jpg|webp|mp4|webm|wav|mp3)$/.test(extension))
    throw new Error("Invalid private SBA asset identity.");
  return `school-sba/${owner}/${record}/${asset}.${extension}`;
}

async function target(key: string) {
  if (!/^school-sba\/[0-9a-f-]+\/[0-9a-f-]+\/[0-9a-f-]+\.(png|jpg|webp|mp4|webm|wav|mp3)$/i.test(key))
    throw new Error("Invalid private SBA asset path.");
  const configured = process.env.SBA_STORAGE_ROOT ||
    (process.env.NODE_ENV === "production" ? "" : path.resolve(process.cwd(), ".next", "development-sba-assets"));
  if (!configured || !path.isAbsolute(configured)) throw new Error("Private SBA storage is not configured.");
  const root = path.resolve(/* turbopackIgnore: true */ configured);
  const publicRoot = path.resolve(process.cwd(), "public");
  if (root === path.parse(root).root || root === publicRoot || root.startsWith(publicRoot + path.sep))
    throw new Error("SBA storage must be private.");
  const result = path.resolve(root, key);
  if (!result.startsWith(root + path.sep)) throw new Error("Invalid private SBA asset path.");
  for (let current = root;;) {
    try { if ((await lstat(current)).isSymbolicLink()) throw new Error("Unsafe private SBA storage path."); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    if (current === result) break;
    const next = path.relative(current, result).split(path.sep)[0];
    current = path.join(current, next);
  }
  return result;
}

export async function putSbaAsset(key: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > SBA_MEDIA_MAX_BYTES) throw new Error("SBA media must be under 30 MB.");
  const file = await target(key);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, bytes, { flag: "wx", mode: 0o600 });
}
export async function readSbaAsset(key: string, expectedSize: number, expectedSha: string) {
  const file = await target(key);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== expectedSize ||
      stat.size > SBA_MEDIA_MAX_BYTES) throw new Error("Private SBA asset is unavailable.");
  const bytes = new Uint8Array(await readFile(file));
  if (createHash("sha256").update(bytes).digest("hex") !== expectedSha)
    throw new Error("Private SBA asset failed its integrity check.");
  return bytes;
}
export async function deleteSbaAsset(key: string) { await rm(await target(key), { force: true }); }

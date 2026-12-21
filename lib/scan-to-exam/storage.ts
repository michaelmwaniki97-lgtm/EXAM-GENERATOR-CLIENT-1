import "server-only";
import path from "node:path";
import { mkdir, readFile, writeFile, lstat, unlink } from "node:fs/promises";
import { UUID_PATTERN } from "../admin/validation";
function checked(...ids:string[]) { if (!ids.every(id=>UUID_PATTERN.test(id))) throw new Error("Invalid private storage identity."); }
export function scanKey(owner:string, session:string, page:string, version:number, extension:string) { checked(owner,session,page); if(!Number.isInteger(version)||version<1||!/^(jpg|png|webp)$/i.test(extension)) throw new Error("Invalid scan storage key."); return `teacher-scans/${owner}/${session}/pages/${page}/v${version}.${extension}`; }
export function cropKey(owner:string, session:string, crop:string) { checked(owner,session,crop); return `teacher-scans/${owner}/${session}/crops/${crop}.png`; }
async function target(key:string) { const configured=process.env.SCAN_TO_EXAM_STORAGE_ROOT ?? process.env.TEACHER_NOTES_STORAGE_ROOT; if(!configured||!path.isAbsolute(configured)) throw new Error("Private scan storage is not configured."); const root=path.resolve(configured), p=path.resolve(root,key); if(root===path.parse(root).root||root===path.resolve("public")||root.startsWith(path.resolve("public")+path.sep)||!p.startsWith(root+path.sep)) throw new Error("Scan storage must be private."); return p; }
export async function putPrivateScan(key:string, bytes:Uint8Array) { const p=await target(key); await mkdir(path.dirname(p),{recursive:true,mode:0o700}); await writeFile(p,bytes,{flag:"wx",mode:0o600}); }
export async function discardUncommittedScan(key:string) { const p=await target(key); await unlink(p); }
export async function readPrivateScan(key:string) { const p=await target(key), s=await lstat(p); if(!s.isFile()||s.isSymbolicLink()) throw new Error("Scan file is unavailable."); return new Uint8Array(await readFile(p)); }

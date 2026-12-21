import "server-only";
import path from "node:path";
import { mkdir, readFile, writeFile, rm, lstat } from "node:fs/promises";
import { UUID_PATTERN } from "../admin/validation";
import { MAX_PDF_BYTES } from "../textbooks/constants";
export function noteKey(owner: string, id: string) {
    if (!UUID_PATTERN.test(owner) || !UUID_PATTERN.test(id))
        throw new Error("Invalid private storage identity.");
    return `teacher-notes/${owner}/${id}/source.pdf`;
}
async function target(owner: string, id: string) {
    const configured = process.env.TEACHER_NOTES_STORAGE_ROOT;
    if (!configured || !path.isAbsolute(configured))
        throw new Error("Private teaching-note storage is not configured.");
    const root = path.resolve(configured);
    if (root === path.parse(root).root || root.startsWith(path.resolve('public') + path.sep) || root === path.resolve('public'))
        throw new Error("Teaching notes require private storage.");
    const result = path.resolve(root, noteKey(owner, id));
    // Do not follow an existing symlink in the private path.
    for (let current = root;;) {
        try {
            if ((await lstat(current)).isSymbolicLink())
                throw new Error("Unsafe private storage path.");
        }
        catch (e) {
            if ((e as NodeJS.ErrnoException).code !== "ENOENT")
                throw e;
        }
        if (current === result)
            break;
        const next = path.relative(current, result).split(path.sep)[0];
        current = path.join(current, next);
    }
    return result;
}
export async function putNote(owner: string, id: string, bytes: Uint8Array) { if (!bytes.length || bytes.length > MAX_PDF_BYTES)
    throw new Error("Invalid PDF size."); const p = await target(owner, id); await mkdir(path.dirname(p), { recursive: true, mode: 0o700 }); await writeFile(p, bytes, { flag: 'wx', mode: 0o600 }); }
export async function readNote(owner: string, id: string) { const p = await target(owner, id); const stat = await lstat(p); if (!stat.isFile() || stat.size > MAX_PDF_BYTES)
    throw new Error("Invalid PDF."); return new Uint8Array(await readFile(p)); }
export async function deleteNote(owner: string, id: string) { await rm(await target(owner, id), { force: true }); }

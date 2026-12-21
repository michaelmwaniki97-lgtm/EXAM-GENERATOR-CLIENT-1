import { cp, lstat, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const distName = process.env.CLIENT1_ACCEPTANCE_MODE === "1" ? ".next-acceptance" : ".next";
const output = path.join(root, distName);
const standalone = path.join(output, "standalone");
const bundledOutput = path.join(standalone, distName);

await readFile(path.join(output, "BUILD_ID"), "utf8");
await readFile(path.join(standalone, "server.js"), "utf8");
if ((await lstat(standalone)).isSymbolicLink() || (await lstat(bundledOutput)).isSymbolicLink()) {
  throw new Error("Refusing to stage assets into a linked standalone output.");
}

await mkdir(bundledOutput, { recursive: true });
await cp(path.join(output, "static"), path.join(bundledOutput, "static"), { recursive: true, force: true });
await cp(path.join(root, "public"), path.join(standalone, "public"), { recursive: true, force: true });

const forbidden = new Set([".env.local", ".env.local.bak", ".local", "backups", "artifacts", "output", "tmp", "data", "design-review", "llm-council"]);
const leaked = (await readdir(standalone)).filter(name => forbidden.has(name));
if (leaked.length) throw new Error(`Private or development-only directories were traced into standalone output: ${leaked.join(", ")}`);

const [sourceEntries, stagedEntries] = await Promise.all([
  readdir(path.join(output, "static")),
  readdir(path.join(bundledOutput, "static")),
]);
if (sourceEntries.length !== stagedEntries.length) throw new Error("Standalone static assets were not staged completely.");
console.log(`Staged standalone assets in ${distName}/standalone.`);

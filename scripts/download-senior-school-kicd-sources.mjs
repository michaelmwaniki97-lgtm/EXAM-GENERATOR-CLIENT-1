import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const records = JSON.parse(await readFile("curriculum/source-unavailable/senior-school.json", "utf8")).records;
const root = path.resolve("tmp/senior-school-sources");

function slug(value) {
  return value.toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function fileId(url) {
  const match = url.match(/\/d\/([^/]+)/);
  if (!match) throw new Error(`No Drive ID in ${url}`);
  return match[1];
}

async function download(url, destination) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) return false;
  const data = new Uint8Array(await response.arrayBuffer());
  if (String.fromCharCode(...data.slice(0, 4)) !== "%PDF") return false;
  await writeFile(destination, data);
  return true;
}

const report = [];
for (const record of records) {
  const id = fileId(record.url);
  const directory = path.join(root, `grade-${record.grade.slice(6)}`);
  const destination = path.join(directory, `${slug(record.subject)}.pdf`);
  await mkdir(directory, { recursive: true });
  await rm(destination, { force: true });
  const endpoints = [
    `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${id}`,
  ];
  let accepted = "";
  for (const endpoint of endpoints) {
    try {
      if (await download(endpoint, destination)) {
        accepted = endpoint;
        break;
      }
    } catch {}
  }
  if (!accepted) await rm(destination, { force: true });
  report.push({ grade: record.grade, subject: record.subject, fileId: id, downloaded: Boolean(accepted), endpoint: accepted });
}
await writeFile(path.join(root, "download-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ downloaded: report.filter((row) => row.downloaded).length, failed: report.filter((row) => !row.downloaded).length }, null, 2));

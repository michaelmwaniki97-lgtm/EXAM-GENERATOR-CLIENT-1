import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("page evidence forms submit the existing scan session id", () => {
  const source = readFileSync(new URL("./scan-to-exam-workspace.tsx", import.meta.url), "utf8");
  assert.match(source, /const select = \(type: string, f: FormData\) => \{[\s\S]*?f\.set\("sessionId", session\.id\)[\s\S]*?f\.set\("pageId", page\.id\)[\s\S]*?f\.set\("pageVersionId", page\.versionId\)/);
  assert.match(source, /select\("whole_page", f\)/);
  assert.match(source, /select\("text_span", f\)/);
});

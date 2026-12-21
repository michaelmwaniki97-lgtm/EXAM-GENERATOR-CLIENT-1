import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { allowDevelopmentTextbooks } from "./publication-policy.ts";

const env = (nodeEnv: string, databaseUrl: string, flag = "true") => ({
  NODE_ENV: nodeEnv, DATABASE_URL: databaseUrl, CLIENT1_ALLOW_DEVELOPMENT_TEXTBOOKS: flag,
});

test("production and remote databases never admit unpublished development textbooks", () => {
  assert.equal(allowDevelopmentTextbooks(env("production", "postgres://user:pass@127.0.0.1:15434/exam_generator")), false);
  assert.equal(allowDevelopmentTextbooks(env("production", "postgres://user:pass@db.example.com/exam_generator")), false);
  assert.equal(allowDevelopmentTextbooks(env("development", "postgres://user:pass@db.example.com/exam_generator")), false);
  assert.equal(allowDevelopmentTextbooks(env("test", "postgres://user:pass@127.0.0.1/exam_generator")), false);
  assert.equal(allowDevelopmentTextbooks(env("development", "", "true")), false);
});

test("explicit local development preserves clearly labeled samples", () => {
  assert.equal(allowDevelopmentTextbooks(env("development", "postgres://user:pass@127.0.0.1:15434/exam_generator")), true);
  assert.equal(allowDevelopmentTextbooks(env("development", "postgres://user:pass@localhost/exam_generator")), true);
  assert.equal(allowDevelopmentTextbooks(env("development", "postgres://user:pass@localhost/exam_generator", "false")), false);
  const label = readFileSync(join(process.cwd(), "components/exam-wizard/step-subject.tsx"), "utf8");
  assert.match(label, /development_only \? " — DEVELOPMENT SAMPLE ONLY"/);
});

test("selector, readiness, grounding and chunk search share the publication policy", () => {
  for (const path of ["lib/grounding/server.ts", "app/actions/textbook-coverage.ts", "lib/textbooks/retrieval.ts", "lib/textbooks/visual-evidence-retrieval.ts"]) {
    const source = readFileSync(join(process.cwd(), path), "utf8");
    assert.match(source, /allowDevelopmentTextbooks/);
    assert.match(source, /client1_authorized/);
  }
  const search = readFileSync(join(process.cwd(), "lib/textbooks/retrieval.ts"), "utf8");
  assert.ok(search.indexOf("if (!documentId) return []") < search.indexOf("matchTextbookChunks({"));
});

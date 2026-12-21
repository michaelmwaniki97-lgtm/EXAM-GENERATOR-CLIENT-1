import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const testUrl = process.env.POSTGRES_TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test")) throw new Error("A disposable PostgreSQL test database is required.");
const preload = resolve(root, "scripts/acceptance/fail-closed-provider.mjs");
const environment = {
  ...process.env,
  DATABASE_URL: testUrl,
  CLIENT1_ACCEPTANCE_MODE: "1",
  AI_PROVIDER: "anthropic",
  CLIENT1_ALLOW_DEVELOPMENT_TEXTBOOKS: "false",
  ANTHROPIC_API_KEY: "client1-local-mock-only",
  ANTHROPIC_MODEL: "client1-local-mock",
  NVIDIA_API_KEY: "",
  OPENAI_API_KEY: "",
  GROQ_API_KEY: "",
  SCAN_AI_EXTRACTION_ENABLED: "true",
  SCAN_AI_PROVIDER: "local_mock",
  NODE_OPTIONS: `--import=${pathToFileURL(preload).href}`,
};
const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "--webpack", "-p", "3000"], { cwd: root, env: environment, stdio: "inherit" });
child.on("exit", code => { process.exitCode = code ?? 1; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));

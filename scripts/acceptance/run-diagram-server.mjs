import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const testUrl = new URL(process.env.POSTGRES_TEST_DATABASE_URL ?? "postgres://invalid/invalid");
const adminUrl = new URL(process.env.LOCAL_DATABASE_ADMIN_URL ?? "postgres://invalid/invalid");
if (testUrl.hostname !== "127.0.0.1" || testUrl.port !== "15433" || testUrl.pathname !== "/exam_generator_test" || adminUrl.hostname !== "127.0.0.1" || adminUrl.port !== "15433" || adminUrl.pathname !== "/exam_generator_test") throw new Error("Diagram acceptance requires both database URLs to point to 127.0.0.1:15433/exam_generator_test.");
const preload = resolve(root, "scripts/acceptance/diagram-image-provider.mjs");
const environment = {
  ...process.env,
  DATABASE_URL: testUrl.toString(),
  CLIENT1_ACCEPTANCE_MODE: "1",
  AI_PROVIDER: "anthropic",
  AI_ENABLE_IMAGE_INPUT: "true",
  ANTHROPIC_IMAGE_MODEL: "client1-local-image-fixture",
  ANTHROPIC_MODEL: "client1-local-image-fixture",
  ANTHROPIC_API_KEY: "client1-local-mock-only",
  CLIENT1_ALLOW_DEVELOPMENT_TEXTBOOKS: "false",
  NVIDIA_API_KEY: "",
  OPENAI_API_KEY: "",
  GROQ_API_KEY: "",
  NODE_OPTIONS: `--import=${pathToFileURL(preload).href}`,
};
const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "--webpack", "-p", "3000"], { cwd: root, env: environment, stdio: "inherit" });
child.on("exit", code => { process.exitCode = code ?? 1; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));

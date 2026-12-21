import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.CLIENT1_ACCEPTANCE_MODE === "1" ? { distDir: ".next-acceptance" } : {}),
  turbopack: { root: process.cwd() },
  allowedDevOrigins: ["cables-preparing-celebrities-broker.trycloudflare.com"],
  output: "standalone",
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "tesseract.js", "tesseract.js-core", "@tesseract.js-data/eng"],
  outputFileTracingIncludes: {
    "/*": [
      "node_modules/pdfjs-dist/**/*",
      "node_modules/@napi-rs/canvas/**/*",
      "node_modules/@napi-rs/canvas-win32-x64-msvc/**/*",
      "node_modules/tesseract.js/**/*",
      "node_modules/tesseract.js-core/**/*",
      "node_modules/@tesseract.js-data/eng/**/*",
    ],
  },
  // Runtime-only local files must never be copied into a standalone image.
  outputFileTracingExcludes: {
    "/*": [".env*", ".local/**/*", "backups/**/*", "artifacts/**/*", "output/**/*", "tmp/**/*", "data/**/*", "design-review/**/*", "llm-council/**/*", "lib/**/*.test.ts", "lib/**/*.test.tsx", "*.dump", "*.patch", ".client1-*"],
  },
  // Keep static-generation memory predictable on Windows and small CI runners.
  experimental: {
    agentUpgrade: "security",
    proxyClientMaxBodySize: "70mb", cpus: 1, serverActions: { bodySizeLimit: "70mb" }, useTypeScriptCli: false },
};

export default nextConfig;

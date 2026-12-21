import { betterAuth } from "better-auth";
import pg from "pg";
import { buildBetterAuthOptions } from "../../lib/better-auth/options.ts";
import { closeBetterAuthPool } from "../../lib/better-auth/pool.ts";

if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).port !== "55435") {
  throw new Error("This check requires the disposable port-55435 PostgreSQL database");
}
process.env.AUTH_BACKEND = "better-auth";
process.env.DATABASE_BACKEND = "postgres";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = "synthetic-zod-disposable-auth-secret-000000000000";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const count = async () => Number((await client.query("select count(*)::int as count from better_auth.users where email like 'security-zod-%@example.test'")).rows[0].count);
try {
  const before = await count();
  const auth = betterAuth({ ...buildBetterAuthOptions(), plugins: [] });
  const started = performance.now();
  const response = await auth.handler(new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ name: "Synthetic Teacher", email: Array.from({ length: 2048 }, (_, i) => `security-zod-${i}@example.test`), password: "synthetic-password-123" }),
  }));
  const after = await count();
  if (response.status < 400 || response.status >= 500 || before !== after) {
    throw new Error(`Oversized auth input was not safely rejected: status ${response.status}, persisted delta ${after - before}`);
  }
  console.log(JSON.stringify({ syntheticEmails: 2048, status: response.status, persistedDelta: after - before, elapsedMs: Math.round(performance.now() - started) }));
} finally {
  await client.end();
  await closeBetterAuthPool();
}

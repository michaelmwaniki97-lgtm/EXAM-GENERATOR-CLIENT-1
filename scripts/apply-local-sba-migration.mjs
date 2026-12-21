import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { assertSafeLocalDatabaseUrl } from "./migrate-local-postgres.mjs";

const name = "20261018120000_add_teacher_cbc_sba.sql";
const application = assertSafeLocalDatabaseUrl(process.env.DATABASE_URL);
const admin = assertSafeLocalDatabaseUrl(process.env.LOCAL_DATABASE_ADMIN_URL || process.env.DATABASE_URL);
if (application.database !== admin.database || application.database !== "exam_generator")
  throw new Error("This targeted migration only accepts the loopback exam_generator development database.");
const sql = readFileSync(join(process.cwd(), "supabase", "migrations", name), "utf8");
const sha = createHash("sha256").update(sql).digest("hex");
const client = new pg.Client({ connectionString: admin.url.href, connectionTimeoutMillis: 5_000,
  statement_timeout: 60_000, application_name: "client1-local-sba-migration" });
await client.connect();
try {
  await client.query("begin");
  await client.query("select pg_advisory_xact_lock(hashtext($1))", ["client1-local-schema-migrations"]);
  const preflight = await client.query(`select current_database() db,inet_server_addr() host,
    to_regclass('selfhosted_meta.schema_migrations') ledger,
    to_regclass('public.sba_tasks') tasks,to_regclass('public.sba_learners') learners,
    to_regclass('public.sba_records') records,to_regclass('public.sba_assets') assets,
    to_regprocedure('public.current_teacher_id()') teacher_identity`);
  const state = preflight.rows[0];
  if (state.db !== "exam_generator" || state.host !== "127.0.0.1" ||
      !state.ledger || !state.teacher_identity)
    throw new Error("The target is not the expected local development schema.");
  const recorded = await client.query("select sha256 from selfhosted_meta.schema_migrations where name=$1", [name]);
  if (recorded.rowCount) {
    if (recorded.rows[0].sha256 !== sha) throw new Error("The recorded SBA migration checksum differs from this file.");
    await client.query("commit");
    process.stdout.write("SBA migration already applied with matching checksum.\n");
  } else {
    if (state.tasks || state.learners || state.records || state.assets)
      throw new Error("A partial SBA schema exists without a migration ledger entry; inspect it before changing data.");
    await client.query(sql);
    await client.query("insert into selfhosted_meta.schema_migrations(name,sha256) values($1,$2)", [name, sha]);
    await client.query("commit");
    process.stdout.write("Applied only the SBA migration to the loopback development database.\n");
  }
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally { await client.end(); }

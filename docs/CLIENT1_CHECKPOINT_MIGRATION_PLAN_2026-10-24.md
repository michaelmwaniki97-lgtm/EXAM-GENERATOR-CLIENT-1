# Client1 checkpoint migration repair plan — 24 October 2026

**State: awaiting explicit approval for the data-bearing local application database. No migration has been applied to it.**

## Exact target and cause

- Configured backend: PostgreSQL. The application and admin URLs both target loopback `127.0.0.1:55433/exam_generator`, PostgreSQL 17.11. This database contains four teacher rows, 19 exam rows, 14 textbook document rows, 65 AI reservation rows and no saved plan rows at preflight. It is a data-bearing local development database, not the disposable test database.
- `public.ai_generation_checkpoints` is absent there, while `public.ai_operation_reservations` exists. Its migration `supabase/migrations/20261022110000_add_resumable_generation_checkpoints.sql` exists in the working tree but is **untracked by Git**. The local migration ledger has no entry for it. The disposable `exam_generator_test` ledger records its checksum, and its table exists.
- The local ledger also lacks `20261022100000_add_client1_textbook_publication.sql`, likewise untracked. The `client1_authorized boolean NOT NULL DEFAULT false` column already exists on `public.textbook_documents` because the separately recorded `infra/self-hosted/client1/001-private-teacher-notes.sql` added it earlier. The local database currently has one published document; the idempotent publication migration will not reset that value.
- All 57 migration files already recorded by the local standard runner match their current SHA-256 checksums. Of the runner's 59 SQL files, exactly these two are pending. The local ledger has one additional manually recorded private teacher-notes SQL; that is outside the standard runner. The test ledger has all 59 standard migration files and no checksum mismatch.
- The test database does **not** have `teacher_note_documents`; the local database does. This is a separate deployment/schema path, not an additional missing object for the local checkpoint repair.

The evidence establishes that the local runner has not recorded the two 22 October migrations. It does not establish who created the publication column or why the runner was not invoked later; the earlier private notes SQL is the documented column source.

## Reviewed SQL and safety

`20261022100000_add_client1_textbook_publication.sql` performs `ALTER TABLE public.textbook_documents ADD COLUMN IF NOT EXISTS client1_authorized boolean NOT NULL DEFAULT false`. On the current local schema the column is already identical, so this should only record the migration. Its existing true publication value must be checked again afterward.

`20261022110000_add_resumable_generation_checkpoints.sql` creates the empty checkpoint table with primary key referencing `ai_operation_reservations`, teacher foreign key, unique teacher/request key, JSON/slot/stage/resume checks, an additional teacher/request index, RLS, and grants. It contains no data migration and no alteration, drop, truncate, or update to existing teacher/exam/payment rows. Its `ON DELETE CASCADE` constraints apply to future checkpoint rows if a referenced reservation or teacher is deleted. Applying it may briefly lock referenced tables and will consume additional storage. It does not reconstruct checkpoints for past interrupted generations. Preflight found **zero current active generation leases**; the 65 existing generation reservations are 14 completed, two expired and 49 failed.

The local migration runner verifies loopback and `exam_generator`, refuses `NODE_ENV=production`, checks source checksums, and applies each migration and its ledger record in a transaction. It first runs `infra/self-hosted/deploy/00-production-compatibility.sql`, which reasserts roles/grants and sets `exam_app_runtime`'s password from the configured `POSTGRES_RUNTIME_PASSWORD`. That setting is present in `.env.local`; preserve it. This compatibility step is an extra side effect of `npm run db:migrate:local`, so confirm configuration and use a maintenance window even though only two migrations are pending.

The checkpoint migration's source and test-ledger SHA-256 is `b8caa353174c1c5412099d8370a2e57912ea9025c24b08aa3a7c0908e78273f1`; publication is `01ffbb4b00c433afd74649b7165ce5024f2265ea64e53123d06822b3b88b75fb`. The checkpoint SQL uses plain `CREATE TABLE`, so **run it through the checksum ledger runner, not by hand**; the runner prevents a second application.

In the disposable database, the checkpoint table has its expected 13 constraints, three indexes (including the two backing unique/primary keys), RLS enabled, and no table privileges for `anon` or `authenticated`. `service_role` has read/write privileges; effective DELETE is also present from the compatibility layer's default table privileges, even though the checkpoint migration only explicitly grants SELECT/INSERT/UPDATE. The table is private to server roles and requires a future privilege-tightening review if DELETE must be denied to `service_role`.

## Backup and recovery point

A read-only custom-format backup of the local application database has already been created at:

`C:\Users\USER\Documents\exam-generator-client1\.local\backups\checkpoint-preflight-2026-10-23T22-58-06-111Z\exam_generator.dump`

It is 26,969,934 bytes; SHA-256 `a15e3343f1be39cb9f2767befa6e12569fa858c34aaa10159e8d2a03cbad9482`. `pg_restore --list` read 740 catalog entries. The `.local/` path is ignored by Git. Keep this file private and copy it to separately protected storage before relying on it for recovery. **Take a fresh backup immediately before the approved migration** if any local data has changed since this preflight. This is a database backup only: the configured private textbook and teacher-notes storage roots are separate existing filesystem locations (scan storage falls back to the notes root). A complete application recovery also requires protected copies of those roots; this schema-only migration does not modify their files.

Backup/restore tooling was proven with synthetic data: a `pg_dump -Fc` of `exam_generator_checkpoint_repair_20261024_test` was restored by `pg_restore --exit-on-error` into a newly created `exam_generator_checkpoint_restore_20261024_test`. The restored database has all 59 migration records, the checkpoint table and six fixture teachers. The application backup itself was catalog-checked but deliberately not restored into another database to avoid multiplying real teacher data.

For recovery, first stop application writes, verify the dump SHA-256 and `pg_restore --list`, then restore **into a new empty recovery database** with PostgreSQL 17 `pg_restore --exit-on-error`. Verify row counts, migrations and sample teacher/exam access there before any separately approved cutover. Do not use `--clean` against `exam_generator`, overwrite the current database, or delete existing tables as a shortcut.

## Approved execution plan (not yet executed)

1. Stop local app writes and recheck the target identity, migration ledger, exact file checksums, free disk space and backup freshness. The two pending files above must still be the complete pending set; otherwise stop for review.
2. Create and verify a fresh `pg_dump -Fc` backup under the private `.local/backups/` path; optionally rehearse restore into a newly named disposable database. Preserve the current verified preflight dump.
3. With explicit user approval, run the repository's `npm run db:migrate:local` using the existing `.env.local`. Do **not** run this command before approval. It will execute the compatibility preflight and apply/record the two pending migrations in filename order.
4. Read-only postflight: confirm both ledger entries with matching SHA-256, the checkpoint table/constraints/index/RLS/grants, the unchanged 4/19/14/65 teacher/exam/textbook/reservation counts (allowing for app activity if writes were not paused), and the same one published textbook document. Run the checkpoint integration test on the disposable database again, then a controlled local mock generation/recovery check if separately authorized.
5. If any migration fails, stop and inspect the transaction error. Do not force the ledger or re-create tables manually. Restore only through a reviewed recovery plan using the backup above.

The approved command would be `npm run db:migrate:local` from this repository, with the existing `.env.local` and no production environment override. The postflight read-only SQL checks are:

```sql
select current_database(), to_regclass('public.ai_generation_checkpoints');
select name, sha256 from selfhosted_meta.schema_migrations
where name in ('20261022100000_add_client1_textbook_publication.sql',
               '20261022110000_add_resumable_generation_checkpoints.sql')
order by name;
select count(*) from public.textbook_documents where client1_authorized;
select count(*) from public.teachers;
select count(*) from public.exams;
select count(*) from public.ai_operation_reservations;
```

Inspect table constraints, indexes and grants against the disposable test database's verified catalog. Use PostgreSQL 17 `pg_restore --list <backup.dump>` to validate a backup file; for a recovery rehearsal, create a **new empty** `_test` database, then run `pg_restore --exit-on-error --dbname <new_test_database> <backup.dump>` with connection credentials supplied only through local environment variables. The repository's full `selfhosted:restore-rehearsal` script targets its own disposable Docker project and is not a direct restore command for `exam_generator`.

## Isolated validation

- A brand-new disposable `exam_generator_checkpoint_repair_20261024_test` applied all 59 standard migrations through `preparePostgresIntegrationDatabase`/`migrateLocalDatabase`; none were blocked. Both 22 October migrations were applied. Fixtures seeded successfully.
- Its checkpoint integration test passed 1/1: save/load, resumed batches, plan mismatch rejection, three-resume cap, one reservation, and cross-teacher isolation.
- Test-only backup and full restore passed as described above. No paid AI or real payment request was made.
- `node --test scripts/migrate-local-postgres.test.mjs`: 3 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run test:postgres-integration`: 38 files, 36 tests passed, two skipped, none failed or blocked, using `exam_generator_test` only.
- `npm run test:nonintegration`: the sandboxed attempt failed on Windows `EPERM` linking a temporary textbook-storage file. The focused three-test storage file passed 3/3 outside the sandbox. The full elevated rerun passed all groups: 968 tests passed, one skipped, zero failed (864 + 5 + 73 + 21 + 2 + 3 passes).
- `CLIENT1_ACCEPTANCE_MODE=1 npm run build` with elevated local filesystem access: passed, exit 0; Turbopack compiled, TypeScript passed, 29 static pages generated, and the route table emitted. It warned four times about broad/dynamic filesystem tracing in the existing SBA and school-branding storage modules. Those warnings are unrelated to this migration and remain open. The prior audit's sandboxed build failures were environment permissions, not a reproduced compiler failure under normal local access.
- Final read-only local check: checkpoint table still absent, zero 22 October ledger entries, four teachers, 19 exams and one published textbook document. No application-database migration was executed.
- Lint was not rerun because no application code or migration SQL was changed. The prior audit's existing focused lint failures remain unresolved.

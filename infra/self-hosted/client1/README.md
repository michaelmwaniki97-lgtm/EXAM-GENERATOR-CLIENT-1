# Client1 private materials migration

`001-private-teacher-notes.sql` is additive and was applied transactionally to Client1's isolated PostgreSQL cluster at `127.0.0.1:55433`. Its checksum is recorded as `client1/001-private-teacher-notes.sql` in `selfhosted_meta.schema_migrations`. Do not replay it on the existing runtime or apply it to master.

The runtime uses Better Auth identity, PostgreSQL RLS and a separate private filesystem namespace. No Supabase service is required. New tables retain the existing application's `authenticated` and `service_role` PostgreSQL role conventions. Authenticated database access is read-only and owner-scoped; mutations use server-derived ownership and explicit owner predicates. The exam trigger revalidates and locks required document rows and persists manifests inside existing exam/marking transactions.

Inherited textbook documents have `client1_authorized=false`. The ignored local configuration allows these samples only when `NODE_ENV=development`; the UI labels them accordingly. No publisher document has been approved for Client1. Publisher authorization/onboarding is a separate task.

Embeddings use independent `EMBEDDING_*` settings, with `NVIDIA_API_KEY` as the NVIDIA-only fallback. The generation configuration remains Anthropic. Changing embedding models requires compatible reindexing, not merely equal vector dimensions. The new retrieval threshold is conservative but still requires calibration with authorized content; similarity and prompt instructions are not proof of semantic correctness. Teachers confirm scope and review factual conflicts.

Run focused validation from Client1:

    npm run typecheck
    git diff --check
    node --env-file=.env.local --test --experimental-strip-types lib/grounding/client1.test.ts

The tests use fake provider credentials and rollback-only local PostgreSQL fixtures. They do not invoke embedding or generation providers. Upload/processing UX, actual source retrieval, model behavior and PDFs should be reviewed manually when provider calls are separately authorized. Keep the existing `tmp/client1-runtime` and textbook storage intact.

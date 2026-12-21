import { notFound } from "next/navigation";
import { getCurrentUser, getUserRole } from "@/lib/auth/session";
import { isAdminRole } from "@/lib/auth/access";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { UUID_PATTERN } from "@/lib/admin/validation";

export default async function AdminQuestionProvenancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [user, role] = await Promise.all([getCurrentUser(), getUserRole()]);
  if (!user || !isAdminRole(role) || !UUID_PATTERN.test(id)) notFound();
  const row = await withTrustedTransaction(async client => (await client.query<{ content: { meta?: { questionProvenance?: unknown } } }>("select content from public.exams where id=$1::uuid", [id])).rows[0]);
  if (!row) notFound();
  const records = row.content?.meta?.questionProvenance;
  return <main className="mx-auto max-w-4xl p-6"><h1 className="text-xl font-bold">Question provenance — admin debug</h1><p className="mt-2 text-sm text-foreground/65">Technical references only; no prompts or source passages are stored here.</p><pre className="mt-5 overflow-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">{JSON.stringify(records ?? {}, null, 2)}</pre></main>;
}

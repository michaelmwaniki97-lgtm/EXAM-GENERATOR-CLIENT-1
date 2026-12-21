import pg from "pg";
const url = process.env.LOCAL_DATABASE_ADMIN_URL;
if (!url || new URL(url).port !== "15436" || !new URL(url).pathname.endsWith("_test")) throw Error("Disposable clone required");
const a = new pg.Client({ connectionString: url }), b = new pg.Client({ connectionString: url });
await a.connect(); await b.connect();
try {
  const { rows: [row] } = await a.query("select e.id,e.teacher_id,r.id reservation from public.exams e join public.ai_operation_reservations r on r.target_exam_id=e.id where e.id='9d493561-7926-45ce-bb8c-fd841def76ac' limit 1");
  if (!row) throw Error("Known disposable mock fixture unavailable");
  await a.query("begin"); await b.query("begin");
  await a.query("set local statement_timeout='5s'"); await b.query("set local statement_timeout='5s'");
  await a.query("select id from public.ai_operation_reservations where id=$1 for update", [row.reservation]);
  await b.query("select id from public.teachers where id=$1 for update", [row.teacher_id]);
  await b.query("select id from public.exams where id=$1 for update", [row.id]);
  const waiting = a.query("select id from public.exams where id=$1 for update", [row.id]).then(() => null, e => e.code);
  const conflicting = b.query("select id from public.ai_operation_reservations where id=$1 for update", [row.reservation]).then(() => null, e => e.code);
  const results = await Promise.all([waiting, conflicting]);
  if (!results.includes("40P01")) throw Error(`Expected lock cycle, received ${JSON.stringify(results)}`);
  console.log("CONFIRMED: two-connection inverse lock order deadlocks (40P01); no records changed.");
} finally { await a.query("rollback"); await b.query("rollback"); await a.end(); await b.end(); }

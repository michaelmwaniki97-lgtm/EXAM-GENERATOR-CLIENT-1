import pg from "pg";

const testUrl = process.env.POSTGRES_TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test")) throw new Error("Disposable test database required.");
const adminUrl = new URL(process.env.LOCAL_DATABASE_ADMIN_URL ?? "");
adminUrl.pathname = new URL(testUrl).pathname;
const examId = process.argv[2];
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(examId ?? "")) throw new Error("Exam UUID required.");
const client = new pg.Client({ connectionString: adminUrl.toString() });
await client.connect();
try {
  await client.query("begin");
  const exam = await client.query("select teacher_id from public.exams where id=$1 for update", [examId]);
  if (exam.rowCount !== 1) throw new Error("Test exam not found.");
  const price = await client.query("select (value->>'amount')::integer as amount from public.app_settings where key='exam_package_price'");
  if (price.rowCount !== 1) throw new Error("Test price setting missing.");
  const result = await client.query(`insert into public.payments
    (exam_id, teacher_id, amount, provider, currency, status, verification_status, provider_reference, completed_at, result_description)
    select $1, $2, $3, 'mock', 'KES', 'paid', 'verified', $4, now(), 'Disposable PDF acceptance fixture; no provider request'
    where not exists (select 1 from public.payments where exam_id=$1 and teacher_id=$2 and status='paid')
    returning id`, [examId, exam.rows[0].teacher_id, price.rows[0].amount, `acceptance-${examId}`]);
  await client.query("commit");
  console.log(JSON.stringify({ fixtureInserted: result.rowCount === 1, examId }));
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}

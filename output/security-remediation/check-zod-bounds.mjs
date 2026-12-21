import { z } from "zod";

// Synthetic authentication records only; 2,048 entries is deliberately bounded.
const records = Array.from({ length: 2048 }, (_, index) => ({ email: `teacher-${index}@example.test` }));
const schema = z.array(z.object({ email: z.email() })).max(10);
const before = process.memoryUsage().heapUsed;
const started = performance.now();
const result = schema.safeParse(records);
const elapsedMs = Math.round(performance.now() - started);
const heapDeltaMiB = Math.round((process.memoryUsage().heapUsed - before) / (1024 * 1024));
if (result.success) throw new Error("Oversized synthetic auth collection was accepted");
if (elapsedMs > 2000 || heapDeltaMiB > 32) throw new Error("Bounded Zod validation exceeded local safety limits");
console.log(JSON.stringify({ zod: z.VERSION ?? "4.6.6", syntheticRecords: records.length, rejected: true, elapsedMs, heapDeltaMiB }));

import { NextResponse } from "next/server";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { getDatabaseBackendName } from "@/lib/db";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { readOwnedGenerationProgress } from "@/lib/ai/generation-checkpoint";

export async function GET(request: Request) {
  const requestId = new URL(request.url).searchParams.get("requestId") ?? "";
  if (!UUID_PATTERN.test(requestId) || getDatabaseBackendName() !== "postgres") return NextResponse.json({ error: "Unavailable" }, { status: 404 });
  try {
    const { teacherId } = await getTeacherExamReadContext();
    const progress = await readOwnedGenerationProgress(teacherId, requestId);
    if (!progress) return NextResponse.json({ error: "Unavailable" }, { status: 404 });
    return NextResponse.json(progress, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 404 });
  }
}

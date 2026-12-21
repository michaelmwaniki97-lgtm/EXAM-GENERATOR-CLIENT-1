import "server-only";
import { getCurrentAuthUser } from "@/lib/auth-backend";
import { getIdentityReadRepository } from "@/lib/identity-read";
import { getDatabaseBackendName } from "@/lib/db/config";

export async function requireTeacherWorkspace(): Promise<{ teacherId: string; userId: string }> {
  if (getDatabaseBackendName() !== "postgres") throw new Error("Teacher workspace requires the PostgreSQL runtime.");
  const user = await getCurrentAuthUser();
  if (!user) throw new Error("Sign in to continue.");
  const teacher = await (await getIdentityReadRepository()).getTeacherIdentity();
  if (!teacher) throw new Error("Teacher access required.");
  return { teacherId: teacher.id, userId: user.id };
}

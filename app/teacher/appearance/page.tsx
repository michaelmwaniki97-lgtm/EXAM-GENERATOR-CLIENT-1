import Link from "next/link";
import { AppearanceForm } from "@/components/teacher-workspace/appearance-form";
import { getTeacherPreferences } from "@/lib/teacher-workspace/repository";
import { requireTeacherWorkspace } from "@/lib/teacher-workspace/context";

export default async function TeacherAppearancePage() {
  const {teacherId}=await requireTeacherWorkspace();
  const preferences=await getTeacherPreferences(teacherId);
  return <div className="teacher-page max-w-3xl space-y-6"><div><p className="text-sm font-medium text-accent">Your workspace</p><h2 className="mt-1 text-2xl font-bold">Appearance settings</h2><p className="mt-2 text-sm text-foreground/65">Choose a readable layout for the way you work.</p></div><AppearanceForm preferences={preferences}/><p className="text-sm text-foreground/65">Your profile details are managed separately in <Link href="/teacher/profile" className="font-semibold text-accent underline">Profile</Link>.</p></div>;
}

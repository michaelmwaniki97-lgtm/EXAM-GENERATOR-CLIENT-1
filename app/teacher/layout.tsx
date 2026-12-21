import { redirect } from "next/navigation";
import { getCurrentUser, getUserRole } from "@/lib/auth/session";
import { logout } from "@/app/actions/auth";
import { getIdentityReadRepository } from "@/lib/identity-read";
import { DashboardLayout, type NavItem } from "@/components/dashboard/dashboard-layout";
import { getDatabaseBackendName } from "@/lib/db/config";
import { getTeacherNotifications, getTeacherPreferences } from "@/lib/teacher-workspace/repository";

export const maxDuration = 300;

const teacherNavItems: NavItem[] = [
  { label: "Dashboard", href: "/teacher/dashboard", icon: "layout-dashboard" },
  { label: "My Exams", href: "/teacher/exams", icon: "file-text" },
  { label: "Question Bank", href: "/teacher/question-bank", icon: "library" },
  { label: "Create Exam", href: "/teacher/exams/new", icon: "plus-circle" },
  { label: "Teaching notes", href: "/teacher/notes", icon: "book-open" },
  { label: "Scan to Exam", href: "/teacher/scan-to-exam", icon: "scan" },
  { label: "Transactions", href: "/teacher/transactions", icon: "receipt" },
  { label: "Profile", href: "/teacher/profile", icon: "user" },
  { label: "School Branding", href: "/teacher/branding", icon: "settings" },
  { label: "Notifications", href: "/teacher/notifications", icon: "bell" },
  { label: "Appearance", href: "/teacher/appearance", icon: "settings" },
  { label: "Help", href: "/teacher/help", icon: "help" },
];

export default async function TeacherLayout({ children }: LayoutProps<"/teacher">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const role = await getUserRole();
  if (role === "admin") redirect("/admin");
  if (!role) redirect("/login");

  const teacher = await (await getIdentityReadRepository()).getTeacherHeaderProfile();
  const identity = await (await getIdentityReadRepository()).getTeacherIdentity();
  const workspace = getDatabaseBackendName() === "postgres" && identity ? await Promise.all([getTeacherPreferences(identity.id), getTeacherNotifications(identity.id)]) : null;
  const navItems: NavItem[] = getDatabaseBackendName() === "postgres"
    ? [...teacherNavItems.slice(0, 4), { label: "School-based assessment", href: "/teacher/sba", icon: "graduation-cap" }, ...teacherNavItems.slice(4)]
    : teacherNavItems;

  return (
    <DashboardLayout
      appName="Client1 / Assessments"
      navItems={navItems}
      userName={teacher?.name ?? user.email ?? "Teacher"}
      userSubtitle={teacher?.school ?? undefined}
      logoutAction={logout}
      teacherPreferences={workspace?.[0]}
      unreadNotifications={workspace?.[1].filter(item => !item.read).length ?? 0}
    >
      {children}
    </DashboardLayout>
  );
}

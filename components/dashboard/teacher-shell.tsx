"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BookOpen, CircleHelp, FileText, GraduationCap, LayoutDashboard, Library, LogOut, Menu, Plus, Receipt, ScanLine, Settings, User, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { WorkspaceSearch } from "@/components/teacher-workspace/workspace-search";
import type { TeacherPreferences } from "@/lib/teacher-workspace/repository";
import type { NavItem } from "./dashboard-layout";

const icons: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  "file-text": FileText,
  "plus-circle": Plus,
  library: Library,
  "book-open": BookOpen,
  "graduation-cap": GraduationCap,
  scan: ScanLine,
  receipt: Receipt,
  user: User,
  settings: Settings,
  bell: Bell,
  help: CircleHelp,
};

const groups = [
  { label: "Workspace", paths: ["/teacher/dashboard", "/teacher/exams", "/teacher/question-bank", "/teacher/exams/new"] },
  { label: "Sources & assessment", paths: ["/teacher/notes", "/teacher/scan-to-exam", "/teacher/sba", "/teacher/branding"] },
  { label: "Your account", paths: ["/teacher/notifications", "/teacher/profile", "/teacher/appearance", "/teacher/transactions", "/teacher/help"] },
];

export function TeacherShell({ navItems, userName, userSubtitle, logoutAction, preferences, unreadNotifications, children }: {
  navItems: NavItem[];
  userName: string;
  userSubtitle?: string;
  logoutAction: () => void | Promise<void>;
  preferences?: TeacherPreferences;
  unreadNotifications: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const active = navItems.reduce<NavItem | undefined>((best, item) => pathname === item.href || pathname.startsWith(`${item.href}/`) ? (!best || item.href.length > best.href.length ? item : best) : best, undefined);
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();

  useEffect(() => {
    if (!navigationOpen) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavigationOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navigationOpen]);

  const closeNavigation = () => { setNavigationOpen(false); menuButton.current?.focus(); };
  const notificationLabel = unreadNotifications ? `Notifications, ${unreadNotifications} unread` : "Notifications";

  return <div className="teacher-shell" data-theme={preferences?.theme ?? "light"} data-density={preferences?.density ?? "comfortable"} data-text-size={preferences?.textSize ?? "normal"}>
    {navigationOpen && <button type="button" className="teacher-sidebar-scrim" onClick={closeNavigation} aria-label="Close navigation" />}
    <aside id="application-navigation" className={`teacher-sidebar ${navigationOpen ? "is-open" : ""}`} aria-label="Teacher navigation">
      <div className="teacher-brand-row"><Link href="/teacher/dashboard" className="teacher-brand" onClick={() => setNavigationOpen(false)}><span className="teacher-brand-mark" aria-hidden="true">C</span><span>Client1<small>Teacher workspace</small></span></Link><button ref={closeButton} type="button" className="teacher-sidebar-close" onClick={closeNavigation} aria-label="Close navigation"><X size={19}/></button></div>
      <nav className="teacher-sidebar-scroll" aria-label="Teacher workspace">
        {groups.map(group => {
          const items = group.paths.map(path => navItems.find(item => item.href === path)).filter((item): item is NavItem => Boolean(item));
          if (!items.length) return null;
          return <div className="teacher-nav-group" key={group.label}><p className="teacher-nav-label">{group.label}</p>{items.map(item => {
            const Icon = icons[item.icon] ?? FileText;
            const selected = item.href === active?.href;
            return <Link key={item.href} href={item.href} aria-current={selected ? "page" : undefined} onClick={() => setNavigationOpen(false)} className={`teacher-nav-item ${selected ? "is-active" : ""}`}><Icon size={16} strokeWidth={1.8} aria-hidden="true"/><span>{item.href === "/teacher/dashboard" ? "Overview" : item.label}</span>{item.href === "/teacher/notifications" && unreadNotifications > 0 && <span className="teacher-nav-badge">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}</Link>;
          })}</div>;
        })}
      </nav>
      <div className="teacher-sidebar-footer"><form action={logoutAction}><button type="submit" className="teacher-nav-item teacher-logout"><LogOut size={16} strokeWidth={1.8} aria-hidden="true"/>Sign out</button></form><Link href="/teacher/profile" className="teacher-account" onClick={() => setNavigationOpen(false)}><span className="teacher-avatar">{initials || "?"}</span><span><strong>{userName}</strong><small>{userSubtitle || "Teacher account"}</small></span></Link></div>
    </aside>
    <div className="teacher-main-wrap">
      <header className="teacher-topbar"><div className="teacher-mobile-brand"><Link href="/teacher/dashboard" className="teacher-brand"><span className="teacher-brand-mark" aria-hidden="true">C</span><span>Client1</span></Link></div><div className="teacher-breadcrumb"><span>Workspace</span><span aria-hidden="true">›</span><strong>{active?.href === "/teacher/dashboard" ? "Overview" : active?.label ?? "Workspace"}</strong></div><div className="teacher-top-actions"><WorkspaceSearch/><Link href="/teacher/notifications" className="teacher-icon-action" aria-label={notificationLabel}><Bell size={18} strokeWidth={1.8} aria-hidden="true"/>{unreadNotifications > 0 && <span className="teacher-unread-dot"/>}</Link><Link href="/teacher/profile" className="teacher-top-avatar" aria-label="Open your profile">{initials || "?"}</Link><button ref={menuButton} type="button" className="teacher-icon-action teacher-mobile-menu" onClick={() => setNavigationOpen(true)} aria-controls="application-navigation" aria-expanded={navigationOpen} aria-label="Open navigation"><Menu size={21} strokeWidth={1.8} aria-hidden="true"/></button></div></header>
      <main id="main-content" className="teacher-main"><div className="teacher-content">{children}</div></main>
    </div>
  </div>;
}

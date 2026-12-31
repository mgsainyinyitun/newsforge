"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bot,
  Box,
  CalendarClock,
  ChevronRight,
  Clapperboard,
  ClipboardCheck,
  ExternalLink,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";

import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import { LoadingState, StatusPill } from "@/components/admin/ui";
import { humanize } from "@/lib/admin-format";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/agents", label: "Agents", icon: Bot },
  { href: "/admin/approvals", label: "Approvals", icon: ClipboardCheck },
  { href: "/admin/workflows", label: "Workflows", icon: GitBranch },
  { href: "/admin/videos", label: "Video Studio", icon: Clapperboard },
  { href: "/admin/articles", label: "Articles", icon: FileText },
  { href: "/admin/research", label: "Research", icon: Search },
  { href: "/admin/usage", label: "Usage & Costs", icon: BarChart3 },
  { href: "/admin/jobs", label: "Scheduler", icon: CalendarClock },
  { href: "/admin/logs", label: "Logs & Events", icon: ScrollText },
  { href: "/admin/health", label: "System Health", icon: Activity },
  { href: "/admin/settings", label: "Settings", icon: Settings, adminOnly: true },
  { href: "/admin/audit", label: "Audit Logs", icon: ShieldCheck, adminOnly: true },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user, permissions, logout } = useAdminAuth();
  const router = useRouter();
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || permissions.can_manage_settings);
  const initials = (user?.name || user?.email || "GB")
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-800/80 px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-500 bg-zinc-200 text-zinc-950 shadow-lg shadow-black/40">
          <Box className="h-5 w-5" strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-[0.16em] text-white">
            GREY BOX
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Media
            </span>
            <span className="inline-flex items-center rounded border border-zinc-500/30 bg-zinc-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.14em] text-zinc-300">
              MISSION CONTROL
            </span>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {items.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-zinc-600/15 text-zinc-300 ring-1 ring-inset ring-zinc-500/25"
                  : "text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  active ? "text-zinc-300" : "text-zinc-500 group-hover:text-zinc-300"
                )}
              />
              <span className="truncate">{item.label}</span>
              {active ? (
                <ChevronRight className="ml-auto h-3.5 w-3.5 text-zinc-300" />
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800/80 p-3">
        <div className="flex items-center gap-3 rounded-lg bg-zinc-900 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-zinc-200">
              {user?.name}
            </div>
            <div className="truncate text-[10px] text-zinc-500">{user?.email}</div>
          </div>
          <StatusPill status={user?.role} label={humanize(user?.role)} dot={false} />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-zinc-800 px-2 py-1.5 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
          >
            <ExternalLink className="h-3 w-3" />
            Public site
          </a>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace("/admin/login");
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-zinc-800 px-2 py-1.5 text-xs text-zinc-400 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-3 w-3" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/admin/login");
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <LoadingState label="Checking Mission Control session…" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Redirecting to sign in…
      </div>
    );
  }

  const activeItem = NAV_ITEMS.find((item) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-zinc-800 bg-zinc-950/95 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-zinc-950/80 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-zinc-800 bg-zinc-950 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-zinc-800/80 bg-zinc-950/85 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md border border-zinc-800 p-2 text-zinc-300 hover:bg-zinc-800 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <span className="uppercase tracking-[0.16em]">Mission Control</span>
              <span>/</span>
              <span className="truncate text-zinc-300">
                {activeItem?.label ?? "Workspace"}
              </span>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 text-[11px] text-emerald-300 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Authenticated
          </div>
          <div className="hidden text-xs text-zinc-500 md:block">
            {user.email}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

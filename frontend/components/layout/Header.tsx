import Link from "next/link";
import { Newspaper, Search } from "lucide-react";

import { MobileNav } from "@/components/layout/MobileNav";
import { NAV_CATEGORIES } from "@/lib/navigation";

export function Header() {
  return (
    <header className="relative z-40 border-b border-slate-800 bg-slate-950 text-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="NewsForge AI home">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-600">
            <Newspaper className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-[0.12em]">NEWSFORGE</span>
          <span className="hidden rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-300 sm:inline">
            AI
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 md:flex"
        >
          {NAV_CATEGORIES.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-slate-300 transition-colors hover:text-white"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/latest"
            className="text-sm font-medium text-slate-300 transition-colors hover:text-white"
          >
            Latest
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/search"
            aria-label="Search NewsForge"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-200 transition-colors hover:bg-slate-800"
          >
            <Search className="h-5 w-5" />
          </Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}

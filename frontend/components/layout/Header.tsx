import Link from "next/link";
import { Box, Search } from "lucide-react";

import { MobileNav } from "@/components/layout/MobileNav";
import { NAV_CATEGORIES } from "@/lib/navigation";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/95 text-white shadow-sm shadow-zinc-950/20 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          aria-label="Grey Box Media home"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-500 bg-zinc-200 text-zinc-950 shadow-sm shadow-black/40">
            <Box className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="whitespace-nowrap text-base font-bold tracking-[0.16em] sm:text-lg">
              GREY BOX
            </span>
            <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.34em] text-zinc-500">
              Media
            </span>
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
              className="rounded-sm text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-4 focus-visible:ring-offset-zinc-950"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/videos"
            className="rounded-sm text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-4 focus-visible:ring-offset-zinc-950"
          >
            Videos
          </Link>
          <Link
            href="/latest"
            className="rounded-sm text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-4 focus-visible:ring-offset-zinc-950"
          >
            Latest
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/search"
            aria-label="Search Grey Box"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Search className="h-5 w-5" />
          </Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}

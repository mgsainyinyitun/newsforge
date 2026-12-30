"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, Search, X } from "lucide-react";

import { NAV_CATEGORIES } from "@/lib/navigation";

export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-navigation"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-200 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open ? (
        <div
          id="mobile-navigation"
          className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-slate-800 bg-slate-950 px-4 pb-5 pt-2 shadow-xl"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col">
            <Link
              href="/"
              onClick={() => setOpen(false)}
              className="border-b border-slate-800 py-3.5 text-[15px] font-medium text-slate-100 transition-colors hover:text-blue-300"
            >
              Home
            </Link>
            {NAV_CATEGORIES.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="border-b border-slate-800 py-3.5 text-[15px] font-medium text-slate-100 transition-colors hover:text-blue-300"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/videos"
              onClick={() => setOpen(false)}
              className="border-b border-slate-800 py-3.5 text-[15px] font-medium text-slate-100 transition-colors hover:text-blue-300"
            >
              Videos
            </Link>
            <Link
              href="/latest"
              onClick={() => setOpen(false)}
              className="border-b border-slate-800 py-3.5 text-[15px] font-medium text-slate-100 transition-colors hover:text-blue-300"
            >
              Latest
            </Link>
            <Link
              href="/search"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 py-3.5 text-[15px] font-medium text-slate-100 transition-colors hover:text-blue-300"
            >
              <Search className="h-4 w-4" />
              Search
            </Link>
          </nav>
        </div>
      ) : null}
    </div>
  );
}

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
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-200 hover:bg-slate-800"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open ? (
        <div className="absolute inset-x-0 top-full z-50 border-t border-slate-800 bg-slate-950 px-4 pb-5 pt-3 shadow-xl">
          <nav aria-label="Mobile navigation" className="flex flex-col">
            <Link
              href="/"
              onClick={() => setOpen(false)}
              className="border-b border-slate-800 py-3 text-sm font-medium text-slate-100"
            >
              Home
            </Link>
            {NAV_CATEGORIES.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="border-b border-slate-800 py-3 text-sm font-medium text-slate-100"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/latest"
              onClick={() => setOpen(false)}
              className="border-b border-slate-800 py-3 text-sm font-medium text-slate-100"
            >
              Latest
            </Link>
            <Link
              href="/search"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 py-3 text-sm font-medium text-slate-100"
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

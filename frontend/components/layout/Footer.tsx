import Link from "next/link";
import { Mail, Newspaper, Rss } from "lucide-react";

import { FOOTER_COMPANY, FOOTER_LEGAL, FOOTER_SECTIONS } from "@/lib/navigation";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-slate-800 bg-slate-950 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
        <div className="space-y-4 lg:col-span-1">
          <Link href="/" className="inline-flex items-center gap-2 text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600">
              <Newspaper className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-bold tracking-[0.12em]">NEWSFORGE AI</span>
          </Link>
          <p className="text-sm leading-6 text-slate-400">
            Independent technology, science and world news — researched,
            verified and explained. Every story is reviewed by our editorial
            team before publication.
          </p>
        </div>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
            Sections
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {FOOTER_SECTIONS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="transition-colors hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
            NewsForge
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {FOOTER_COMPANY.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="transition-colors hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
            {FOOTER_LEGAL.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="transition-colors hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-sm font-semibold text-white">The Daily Briefing</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Follow our reporting through RSS, or bookmark NewsForge for the
            latest verified stories. Email newsletter subscriptions are coming
            soon.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/rss.xml"
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500"
            >
              <Rss className="h-4 w-4" />
              Subscribe via RSS
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
            >
              <Mail className="h-4 w-4" />
              Contact
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {year} NewsForge AI. All rights reserved.</p>
          <p>
            NewsForge publishes journalism assisted by AI and approved by human
            editors. Read our{" "}
            <Link href="/editorial-policy" className="underline hover:text-slate-300">
              editorial policy
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

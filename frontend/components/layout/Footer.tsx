import Link from "next/link";
import { Box, Mail, Rss } from "lucide-react";

import { FOOTER_COMPANY, FOOTER_LEGAL, FOOTER_SECTIONS } from "@/lib/navigation";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-zinc-800 bg-zinc-950 text-zinc-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
        <div className="space-y-4 lg:col-span-1">
          <Link href="/" className="inline-flex items-center gap-2.5 text-white" aria-label="Grey Box Media home">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-500 bg-zinc-200 text-zinc-950">
              <Box className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-bold tracking-[0.16em]">GREY BOX</span>
              <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.34em] text-zinc-500">
                Media
              </span>
            </span>
          </Link>
          <p className="text-sm leading-6 text-zinc-400">
            Independent technology, science and world news — researched,
            verified and explained. Every story is reviewed by our editorial
            team before publication.
          </p>
        </div>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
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
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
            Grey Box Media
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

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-5">
          <h2 className="text-sm font-semibold text-white">The Daily Briefing</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Follow Grey Box Media through RSS, or bookmark the site for the
            latest verified stories. Email newsletter subscriptions are coming
            soon.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/rss.xml"
              className="inline-flex items-center gap-2 rounded-md bg-zinc-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-500"
            >
              <Rss className="h-4 w-4" />
              Subscribe via RSS
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              <Mail className="h-4 w-4" />
              Contact
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-800">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {year} Grey Box Media. All rights reserved.</p>
          <p>
            Grey Box Media publishes journalism assisted by AI and approved by human
            editors. Read our{" "}
            <Link href="/editorial-policy" className="underline hover:text-zinc-300">
              editorial policy
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

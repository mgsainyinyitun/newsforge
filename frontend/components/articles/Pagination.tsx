import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  totalPages: number;
  hrefForPage: (page: number) => string;
}

function pageWindow(page: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...pages].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];

  sorted.forEach((value, index) => {
    const previous = sorted[index - 1];
    if (previous && value - previous > 1) {
      result.push("ellipsis");
    }
    result.push(value);
  });

  return result;
}

export function Pagination({ page, totalPages, hrefForPage }: PaginationProps) {
  if (totalPages <= 1) return null;

  const pages = pageWindow(page, totalPages);

  return (
    <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2">
      {page > 1 ? (
        <Link
          href={hrefForPage(page - 1)}
          className="inline-flex h-9 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800/60"
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </Link>
      ) : (
        <span className="inline-flex h-9 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-400">
          <ChevronLeft className="h-4 w-4" /> Previous
        </span>
      )}

      <div className="hidden items-center gap-1 sm:flex">
        {pages.map((item, index) =>
          item === "ellipsis" ? (
            <span key={`ellipsis-${index}`} className="px-2 text-sm text-zinc-400">
              …
            </span>
          ) : (
            <Link
              key={item}
              href={hrefForPage(item)}
              aria-current={item === page ? "page" : undefined}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-md text-sm font-medium",
                item === page
                  ? "bg-zinc-700 text-white"
                  : "border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800/60"
              )}
            >
              {item}
            </Link>
          )
        )}
      </div>

      <span className="text-sm text-zinc-500 sm:hidden">
        Page {page} of {totalPages}
      </span>

      {page < totalPages ? (
        <Link
          href={hrefForPage(page + 1)}
          className="inline-flex h-9 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800/60"
        >
          Next <ChevronRight className="h-4 w-4" />
        </Link>
      ) : (
        <span className="inline-flex h-9 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-400">
          Next <ChevronRight className="h-4 w-4" />
        </span>
      )}
    </nav>
  );
}

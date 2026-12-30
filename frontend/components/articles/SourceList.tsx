import { ExternalLink } from "lucide-react";

import { sourceDomain } from "@/lib/utils";

export function SourceList({ sources }: { sources: string[] }) {
  if (!sources || sources.length === 0) return null;

  return (
    <section aria-labelledby="sources-heading" className="mt-10 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ExternalLink className="h-4 w-4 text-blue-700" aria-hidden="true" />
        <h2 id="sources-heading" className="text-base font-semibold text-slate-900">
          Sources &amp; further reading
        </h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Primary documents and reporting referenced in this article.
      </p>
      <ol className="mt-4 space-y-2.5">
        {sources.map((url, index) => (
          <li key={`${url}-${index}`} className="flex gap-2 text-sm leading-6">
            <span className="w-5 shrink-0 text-right font-medium text-slate-400">
              {index + 1}.
            </span>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="min-w-0 break-words text-blue-700 underline decoration-blue-200 underline-offset-2 hover:text-blue-900"
            >
              <span className="font-medium">{sourceDomain(url)}</span>
              <span className="hidden text-slate-500 sm:inline"> — {url}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

import type { Metadata } from "next";

import { ArticleCard } from "@/components/articles/ArticleCard";
import { EmptyState } from "@/components/articles/EmptyState";
import { Pagination } from "@/components/articles/Pagination";
import { SearchForm } from "@/components/navigation/SearchForm";
import { searchArticles } from "@/lib/api";
import { clampPage, firstParam } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search",
  description: "Search published NewsForge AI articles by title, topic or keyword.",
  robots: {
    index: false,
    follow: true,
  },
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const query = firstParam(params.q).trim().slice(0, 100);
  const page = clampPage(firstParam(params.page) || undefined, 1);
  const results = query ? await searchArticles(query, page, 12) : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
          NewsForge AI
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Search
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
          Find published stories by title, topic or keyword. Only articles
          that have completed editorial review appear in search results.
        </p>
        <div className="mt-5 max-w-xl">
          <SearchForm initialQuery={query} />
        </div>
      </header>

      {results ? (
        <section aria-labelledby="search-results-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="search-results-heading" className="text-lg font-semibold text-slate-900">
              Results for &ldquo;{query}&rdquo;
            </h2>
            <p className="text-sm text-slate-500">
              {results.total} {results.total === 1 ? "article" : "articles"} found
            </p>
          </div>

          {results.items.length > 0 ? (
            <>
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {results.items.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>
              <Pagination
                page={results.page}
                totalPages={results.total_pages}
                hrefForPage={(nextPage) => {
                  const params = new URLSearchParams({ q: query });
                  if (nextPage > 1) params.set("page", String(nextPage));
                  return `/search?${params.toString()}`;
                }}
              />
            </>
          ) : (
            <div className="mt-6">
              <EmptyState
                title="No matching articles"
                description="No published stories matched your search. Try a broader keyword, check the spelling, or browse the latest news."
                actionHref="/latest"
                actionLabel="Browse latest news"
              />
            </div>
          )}
        </section>
      ) : (
        <div className="mt-8">
          <EmptyState
            title="Search NewsForge"
            description="Enter a topic, company, person or keyword above to search our published reporting."
            actionHref="/latest"
            actionLabel="Browse latest news"
          />
        </div>
      )}
    </div>
  );
}

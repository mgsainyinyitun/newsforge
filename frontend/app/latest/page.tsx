import type { Metadata } from "next";

import { ArticleCard } from "@/components/articles/ArticleCard";
import { EmptyState } from "@/components/articles/EmptyState";
import { Pagination } from "@/components/articles/Pagination";
import { getLatestArticles } from "@/lib/api";
import { clampPage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Latest News",
  description:
    "Browse the latest published reporting from NewsForge AI across technology, AI, science, business and world news.",
  alternates: { canonical: "/latest" },
};

interface LatestPageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function LatestPage({ searchParams }: LatestPageProps) {
  const params = await searchParams;
  const page = clampPage(params.page, 1);
  const data = await getLatestArticles(page, 12);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
          NewsForge AI
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Latest News
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
          Every story here has completed our research, fact-checking and
          editorial review process and received human approval for publication.
        </p>
      </header>

      {data.items.length > 0 ? (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.total_pages}
            hrefForPage={(nextPage) => (nextPage <= 1 ? "/latest" : `/latest?page=${nextPage}`)}
          />
        </>
      ) : (
        <div className="mt-8">
          <EmptyState
            title="No published articles yet"
            description="When our editorial team approves the first stories, they will appear here in chronological order."
            actionHref="/"
            actionLabel="Back to homepage"
          />
        </div>
      )}
    </div>
  );
}

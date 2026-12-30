import Link from "next/link";
import { ArrowRight, CheckCircle2, Newspaper, Rss, Search } from "lucide-react";

import { ArticleCard } from "@/components/articles/ArticleCard";
import { EmptyState } from "@/components/articles/EmptyState";
import { FeaturedStory } from "@/components/articles/FeaturedStory";
import { SearchForm } from "@/components/navigation/SearchForm";
import { getCategories, getCategory, getFeatured, getLatestArticles, getTrending } from "@/lib/api";
import { HOMEPAGE_SECTIONS } from "@/lib/navigation";
import { categoryHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [featured, latest, trending, categories] = await Promise.all([
    getFeatured(5),
    getLatestArticles(1, 8),
    getTrending(6),
    getCategories(),
  ]);

  const activeSections = HOMEPAGE_SECTIONS.filter((section) =>
    categories.items.some((category) => category.slug === section.slug && category.count > 0)
  ).slice(0, 3);

  const categoryResults = await Promise.all(
    activeSections.map(async (section) => ({
      section,
      data: await getCategory(section.slug, 1, 3),
    }))
  );

  const latestItems = latest.items.slice(0, 6);
  const secondary = featured.slice(1, 3);

  return (
    <div>
      <section className="relative overflow-hidden border-b border-white/10 bg-slate-950 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(37,99,235,0.35),transparent_45%),radial-gradient(circle_at_85%_60%,rgba(99,102,241,0.22),transparent_45%)]" />
        <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] [background-size:52px_52px]" />
        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-blue-300">
              <Newspaper className="h-4 w-4" />
              The Daily Briefing
            </p>
            <h1 className="mt-4 text-balance font-serif text-[2.35rem] font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Understand the world. Stay ahead.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              Independent technology, science and world news — researched,
              fact-checked and explained. Every article is reviewed by a human
              editor before it is published.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
                Human-edited before publishing
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
                Claims checked against sources
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
                Corrections handled openly
              </span>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/latest"
                className="inline-flex h-11 items-center gap-2 rounded-md bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                Read the latest <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/rss.xml"
                className="inline-flex h-11 items-center gap-2 rounded-md border border-slate-700 bg-slate-900/60 px-5 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <Rss className="h-4 w-4" /> RSS feed
              </Link>
            </div>
          </div>
          <div className="mt-8 max-w-xl">
            <SearchForm
              inputClassName="h-11 border-slate-700 bg-slate-900/70 text-white placeholder:text-slate-400 focus-visible:ring-blue-400"
            />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:space-y-16 sm:px-6 lg:px-8">
        {featured.length > 0 ? (
          <FeaturedStory article={featured[0]} secondary={secondary} />
        ) : (
          <EmptyState
            title="No published stories yet"
            description="NewsForge publishes a story only after research, fact-checking, editorial review and human approval. Check back soon for the first stories."
            actionHref="/about"
            actionLabel="Learn how NewsForge works"
          />
        )}

        <div className="grid gap-10 lg:grid-cols-12">
          <section aria-labelledby="latest-heading" className="lg:col-span-8">
            <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
                  Latest News
                </p>
                <h2 id="latest-heading" className="mt-1 font-serif text-2xl font-bold tracking-tight text-slate-950">
                  Recently published
                </h2>
              </div>
              <Link
                href="/latest"
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-900"
              >
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {latestItems.length > 0 ? (
              <div className="mt-6 space-y-5 sm:space-y-6">
                {latestItems.map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    variant="horizontal"
                    className="border-b border-slate-200 pb-6 last:border-b-0 last:pb-0"
                  />
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm leading-6 text-slate-600">
                No published stories yet. The first verified articles will
                appear here after editorial approval.
              </p>
            )}
          </section>

          <aside className="space-y-8 lg:col-span-4">
            <section aria-labelledby="trending-heading" className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 id="trending-heading" className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-900">
                  Trending now
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                The most recent stories our readers are discovering.
              </p>
              {trending.length > 0 ? (
                <div className="mt-4 space-y-5">
                  {trending.slice(0, 5).map((article, index) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      variant="minimal"
                      rank={index + 1}
                    />
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  Trending stories will appear once articles are published.
                </p>
              )}
            </section>

            <section aria-labelledby="browse-heading" className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 id="browse-heading" className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-900">
                Browse sections
              </h2>
              <ul className="mt-3 space-y-1">
                {HOMEPAGE_SECTIONS.map((section) => {
                  const category = categories.items.find((item) => item.slug === section.slug);
                  return (
                    <li key={section.slug}>
                      <Link
                        href={categoryHref(section.slug)}
                        className="flex items-center justify-between rounded-md px-2 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700"
                      >
                        <span>{section.label}</span>
                        <span className="text-xs text-slate-400">
                          {category ? category.count : 0}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="rounded-lg border border-blue-100 bg-blue-50 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-blue-900">
                The Daily Briefing
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                Follow NewsForge through RSS, or search by topic to find our
                latest verified reporting. Email newsletter subscriptions are
                coming soon.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/rss.xml"
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-800"
                >
                  <Rss className="h-4 w-4" /> RSS
                </Link>
                <Link
                  href="/search"
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-blue-200 bg-white px-3 text-sm font-medium text-blue-800 hover:bg-blue-50"
                >
                  <Search className="h-4 w-4" /> Search
                </Link>
              </div>
            </section>
          </aside>
        </div>

        {categoryResults.map(({ section, data }) => {
          if (!data || data.items.length === 0) return null;
          return (
            <section key={section.slug} aria-labelledby={`category-${section.slug}`}>
              <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-4">
                <h2
                  id={`category-${section.slug}`}
                  className="font-serif text-2xl font-bold tracking-tight text-slate-950"
                >
                  {section.label}
                </h2>
                <Link
                  href={categoryHref(section.slug)}
                  className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-900"
                >
                  More in {section.label} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

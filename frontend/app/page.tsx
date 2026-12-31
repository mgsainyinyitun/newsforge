import Link from "next/link";
import { ArrowRight, Box, CheckCircle2, Rss, Search } from "lucide-react";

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
      <section className="relative overflow-hidden border-b border-white/10 bg-zinc-950 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(228,228,231,0.16),transparent_45%),radial-gradient(circle_at_85%_60%,rgba(161,161,170,0.10),transparent_45%)]" />
        <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] [background-size:52px_52px]" />
        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-300">
              <Box className="h-4 w-4" />
              Grey Box Media · The Daily Briefing
            </p>
            <h1 className="mt-4 text-balance font-serif text-[2.35rem] font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Understand the world. Stay ahead.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-zinc-300 sm:text-lg">
              Independent technology, science and world news — researched,
              fact-checked and explained. Every article is reviewed by a human
              editor before it is published.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-zinc-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                Human-edited before publishing
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                Claims checked against sources
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                Corrections handled openly
              </span>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/latest"
                className="inline-flex h-11 items-center gap-2 rounded-md bg-zinc-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
              >
                Read the latest <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/rss.xml"
                className="inline-flex h-11 items-center gap-2 rounded-md border border-zinc-700 bg-zinc-900/60 px-5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
              >
                <Rss className="h-4 w-4" /> RSS feed
              </Link>
            </div>
          </div>
          <div className="mt-8 max-w-xl">
            <SearchForm
              inputClassName="h-11 border-zinc-700 bg-zinc-900/70 text-white placeholder:text-zinc-400 focus-visible:ring-zinc-400"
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
            description="Grey Box publishes a story only after research, fact-checking, editorial review and human approval. Check back soon for the first stories."
            actionHref="/about"
            actionLabel="Learn how Grey Box works"
          />
        )}

        <div className="grid gap-10 lg:grid-cols-12">
          <section aria-labelledby="latest-heading" className="lg:col-span-8">
            <div className="flex items-end justify-between gap-4 border-b border-zinc-800 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-300">
                  Latest News
                </p>
                <h2 id="latest-heading" className="mt-1 font-serif text-2xl font-bold tracking-tight text-zinc-50">
                  Recently published
                </h2>
              </div>
              <Link
                href="/latest"
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-zinc-300 hover:text-white"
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
                    className="border-b border-zinc-800 pb-6 last:border-b-0 last:pb-0"
                  />
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm leading-6 text-zinc-400">
                No published stories yet. The first verified articles will
                appear here after editorial approval.
              </p>
            )}
          </section>

          <aside className="space-y-8 lg:col-span-4">
            <section aria-labelledby="trending-heading" className="rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 id="trending-heading" className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-100">
                  Trending now
                </h2>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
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
                <p className="mt-4 text-sm text-zinc-400">
                  Trending stories will appear once articles are published.
                </p>
              )}
            </section>

            <section aria-labelledby="browse-heading" className="rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-sm">
              <h2 id="browse-heading" className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-100">
                Browse sections
              </h2>
              <ul className="mt-3 space-y-1">
                {HOMEPAGE_SECTIONS.map((section) => {
                  const category = categories.items.find((item) => item.slug === section.slug);
                  return (
                    <li key={section.slug}>
                      <Link
                        href={categoryHref(section.slug)}
                        className="flex items-center justify-between rounded-md px-2 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800/60 hover:text-white"
                      >
                        <span>{section.label}</span>
                        <span className="text-xs text-zinc-400">
                          {category ? category.count : 0}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="rounded-lg border border-zinc-800 bg-zinc-800 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-300">
                The Daily Briefing
              </h2>
              <p className="mt-2 text-sm leading-6 text-zinc-300">
                Follow Grey Box through RSS, or search by topic to find our
                latest verified reporting. Email newsletter subscriptions are
                coming soon.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/rss.xml"
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-zinc-700 px-3 text-sm font-medium text-white hover:bg-zinc-600"
                >
                  <Rss className="h-4 w-4" /> RSS
                </Link>
                <Link
                  href="/search"
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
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
              <div className="flex items-end justify-between gap-4 border-b border-zinc-800 pb-4">
                <h2
                  id={`category-${section.slug}`}
                  className="font-serif text-2xl font-bold tracking-tight text-zinc-50"
                >
                  {section.label}
                </h2>
                <Link
                  href={categoryHref(section.slug)}
                  className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-zinc-300 hover:text-white"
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

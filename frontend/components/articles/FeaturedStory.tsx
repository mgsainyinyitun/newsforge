import Link from "next/link";
import { ArrowRight, Clock, CalendarDays } from "lucide-react";

import { ArticleImage } from "@/components/articles/ArticleImage";
import { CategoryBadge } from "@/components/articles/CategoryBadge";
import type { ArticleSummary } from "@/types";
import { articleHref, formatDate } from "@/lib/utils";

interface FeaturedStoryProps {
  article: ArticleSummary;
  secondary?: ArticleSummary[];
}

export function FeaturedStory({ article, secondary = [] }: FeaturedStoryProps) {
  return (
    <section aria-labelledby="top-stories-heading" className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
            Top Stories
          </p>
          <h2 id="top-stories-heading" className="mt-1 font-serif text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            The stories that matter
          </h2>
        </div>
        <Link
          href="/latest"
          className="hidden items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-900 sm:inline-flex"
        >
          All news <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow duration-200 hover:shadow-md lg:col-span-3">
          <Link href={articleHref(article.slug)} tabIndex={-1} aria-hidden="true">
            <ArticleImage
              src={article.featured_image_url}
              alt={article.title}
              category={article.category}
              className="aspect-[16/9]"
              priority
              sizes="(max-width: 1024px) 100vw, 60vw"
            />
          </Link>
          <div className="flex flex-1 flex-col p-6 sm:p-7">
            <CategoryBadge
              category={article.category}
              label={article.category_label}
              className="mb-2.5"
            />
            <h3 className="text-balance text-2xl font-bold leading-tight tracking-tight text-slate-950 sm:text-3xl">
              <Link
                href={articleHref(article.slug)}
                className="transition-colors group-hover:text-blue-700"
              >
                {article.title}
              </Link>
            </h3>
            {article.summary ? (
              <p className="mt-3 line-clamp-3 text-base leading-7 text-slate-600">
                {article.summary}
              </p>
            ) : null}
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" />
                {formatDate(article.published_at)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                {article.reading_time_minutes} min read
              </span>
              <span>{article.author}</span>
            </div>
          </div>
        </article>

        <div className="grid gap-5 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-1">
          {secondary.slice(0, 2).map((item) => (
            <article
              key={item.id}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <Link href={articleHref(item.slug)} tabIndex={-1} aria-hidden="true">
                <ArticleImage
                  src={item.featured_image_url}
                  alt={item.title}
                  category={item.category}
                  className="aspect-[16/10]"
                  sizes="(max-width: 1024px) 50vw, 40vw"
                />
              </Link>
              <div className="flex flex-1 flex-col p-5">
                <CategoryBadge
                  category={item.category}
                  label={item.category_label}
                  className="mb-2"
                />
                <h3 className="text-lg font-semibold leading-snug text-slate-950">
                  <Link
                    href={articleHref(item.slug)}
                    className="transition-colors group-hover:text-blue-700"
                  >
                    {item.title}
                  </Link>
                </h3>
                {item.summary ? (
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
                    {item.summary}
                  </p>
                ) : null}
                <div className="mt-auto flex items-center gap-3 pt-4 text-xs text-slate-500">
                  <span>{formatDate(item.published_at)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.reading_time_minutes} min read</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

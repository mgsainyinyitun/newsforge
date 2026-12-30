import Link from "next/link";
import { Clock, CalendarDays } from "lucide-react";

import { ArticleImage } from "@/components/articles/ArticleImage";
import { CategoryBadge } from "@/components/articles/CategoryBadge";
import type { ArticleSummary } from "@/types";
import { articleHref, cn, formatDate } from "@/lib/utils";

interface ArticleCardProps {
  article: ArticleSummary;
  variant?: "default" | "horizontal" | "minimal";
  rank?: number;
  showSummary?: boolean;
  priority?: boolean;
  className?: string;
}

export function ArticleCard({
  article,
  variant = "default",
  rank,
  showSummary = true,
  priority = false,
  className,
}: ArticleCardProps) {
  const href = articleHref(article.slug);

  if (variant === "minimal") {
    return (
      <article className={cn("group flex gap-4", className)}>
        {typeof rank === "number" ? (
          <span className="w-7 shrink-0 font-serif text-2xl font-bold leading-none text-blue-200">
            {String(rank).padStart(2, "0")}
          </span>
        ) : null}
        <div className="min-w-0">
          <CategoryBadge
            category={article.category}
            label={article.category_label}
            className="mb-1.5"
          />
          <h3 className="text-[15px] font-semibold leading-snug text-slate-900">
            <Link href={href} className="transition-colors group-hover:text-blue-700">
              {article.title}
            </Link>
          </h3>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
            <span>{formatDate(article.published_at)}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {article.reading_time_minutes} min read
            </span>
          </div>
        </div>
      </article>
    );
  }

  if (variant === "horizontal") {
    return (
      <article className={cn("group flex gap-3 sm:gap-4", className)}>
        <Link
          href={href}
          className="block w-24 shrink-0 overflow-hidden rounded-md sm:w-36"
          tabIndex={-1}
          aria-hidden="true"
        >
          <ArticleImage
            src={article.featured_image_url}
            alt={article.title}
            category={article.category}
            className="aspect-[4/3] rounded-md"
            sizes="(max-width: 640px) 96px, 144px"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <CategoryBadge
            category={article.category}
            label={article.category_label}
            className="mb-1.5"
          />
          <h3 className="text-base font-semibold leading-snug text-slate-900 sm:text-lg">
            <Link href={href} className="transition-colors group-hover:text-blue-700">
              {article.title}
            </Link>
          </h3>
          {showSummary && article.summary ? (
            <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-600">
              {article.summary}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3 w-3" />
              {formatDate(article.published_at)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {article.reading_time_minutes} min read
            </span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md",
        className
      )}
    >
      <Link href={href} tabIndex={-1} aria-hidden="true" className="block">
        <ArticleImage
          src={article.featured_image_url}
          alt={article.title}
          category={article.category}
          className="aspect-[16/9]"
          priority={priority}
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        />
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <CategoryBadge
          category={article.category}
          label={article.category_label}
          className="mb-2"
        />
        <h3 className="text-pretty text-lg font-semibold leading-snug text-slate-900">
          <Link href={href} className="transition-colors group-hover:text-blue-700">
            {article.title}
          </Link>
        </h3>
        {showSummary && article.summary ? (
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">
            {article.summary}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3" />
            {formatDate(article.published_at)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {article.reading_time_minutes} min read
          </span>
        </div>
      </div>
    </article>
  );
}

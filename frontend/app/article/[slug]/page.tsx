import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, RefreshCw, User } from "lucide-react";

import { ArticleBody } from "@/components/articles/ArticleBody";
import { ArticleImage } from "@/components/articles/ArticleImage";
import { CategoryBadge } from "@/components/articles/CategoryBadge";
import { RelatedArticles } from "@/components/articles/RelatedArticles";
import { ShareLinks } from "@/components/articles/ShareLinks";
import { SourceList } from "@/components/articles/SourceList";
import { getArticle, getRelated } from "@/lib/api";
import { buildArticleJsonLd, serializeJsonLd } from "@/lib/navigation";
import {
  absoluteUrl,
  articleHref,
  categoryHref,
  formatDate,
  formatDateTime,
  isoDate,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);

  if (!article) {
    return { title: "Article not found" };
  }

  const canonical = articleHref(article.slug);
  const description = article.seo_description || article.summary || "";
  const title = article.seo_title || article.title;
  const imageUrl = article.featured_image_url
    ? /^https?:\/\//i.test(article.featured_image_url)
      ? article.featured_image_url
      : absoluteUrl(article.featured_image_url)
    : undefined;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "article",
      url: canonical,
      title: article.title,
      description,
      siteName: "NewsForge AI",
      publishedTime: isoDate(article.published_at),
      modifiedTime: isoDate(article.updated_at),
      authors: [article.author],
      section: article.category_label,
      tags: article.tags,
      images: imageUrl ? [imageUrl] : [],
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: article.title,
      description,
      images: imageUrl ? [imageUrl] : [],
    },
  };
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const article = await getArticle(slug);

  if (!article) {
    notFound();
  }

  const related = await getRelated(article.id, 3);
  const canonicalUrl = absoluteUrl(articleHref(article.slug));
  const jsonLd = buildArticleJsonLd(article, canonicalUrl);
  const updatedChanged =
    article.updated_at &&
    article.published_at &&
    new Date(article.updated_at).getTime() - new Date(article.published_at).getTime() > 60000;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <nav aria-label="Breadcrumb" className="mx-auto max-w-4xl text-sm text-slate-500">
        <Link href="/" className="hover:text-blue-700">
          Home
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <Link href={categoryHref(article.category)} className="hover:text-blue-700">
          {article.category_label}
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700">Article</span>
      </nav>

      <article className="mx-auto mt-6 max-w-4xl">
        <header>
          <CategoryBadge
            category={article.category}
            label={article.category_label}
            className="text-xs"
          />
          <h1 className="mt-3 text-balance font-serif text-3xl font-bold leading-tight tracking-tight text-slate-950 sm:text-4xl lg:text-[2.75rem]">
            {article.title}
          </h1>
          {article.summary ? (
            <p className="article-lead mt-4 text-pretty">{article.summary}</p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-200 py-4 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <User className="h-4 w-4 text-slate-400" />
              {article.author}
            </span>
            <time
              dateTime={isoDate(article.published_at)}
              className="inline-flex items-center gap-1.5"
            >
              <CalendarDays className="h-4 w-4 text-slate-400" />
              {formatDate(article.published_at)}
            </time>
            {updatedChanged ? (
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="h-4 w-4 text-slate-400" />
                Updated {formatDateTime(article.updated_at)}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-slate-400" />
              {article.reading_time_minutes} min read
            </span>
          </div>
        </header>

        {article.featured_image_url ? (
          <>
            <div className="mt-7 overflow-hidden rounded-xl border border-slate-200">
              <ArticleImage
                src={article.featured_image_url}
                alt={article.title}
                category={article.category}
                className="aspect-[16/9]"
                priority
                sizes="(max-width: 1024px) 100vw, 896px"
              />
            </div>
            {article.image_metadata?.creator ? (
              <p className="mt-2 text-right text-xs text-slate-400">
                Image: {article.image_metadata.creator}
                {article.image_metadata.license
                  ? ` · ${article.image_metadata.license.toUpperCase()}`
                  : null}
                {article.image_metadata.license_url ? (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href={article.image_metadata.license_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="underline decoration-slate-300 underline-offset-2 hover:text-blue-600"
                    >
                      license
                    </a>
                  </>
                ) : null}
                {article.image_metadata.source_url ? (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href={article.image_metadata.source_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="underline decoration-slate-300 underline-offset-2 hover:text-blue-600"
                    >
                      source
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
          </>
        ) : (
          <div
            className="mt-7 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400"
            aria-hidden="true"
          >
            <span className="h-px flex-1 bg-slate-200" />
            NewsForge Report
            <span className="h-px flex-1 bg-slate-200" />
          </div>
        )}

        <div className="mx-auto mt-8 max-w-[46rem]">
          <ArticleBody content={article.content} />

          {article.tags.length > 0 ? (
            <div className="mt-8 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                Topics
              </span>
              {article.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          <div className="mt-8">
            <ShareLinks url={canonicalUrl} title={article.title} />
          </div>

          <SourceList sources={article.source_urls} />

          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm leading-6 text-slate-600 sm:p-6">
            <p>
              <strong className="font-semibold text-slate-800">About this story:</strong>{" "}
              This article was produced with AI-assisted research and drafting
              and reviewed under NewsForge&apos;s editorial standards. Every
              published story requires human editorial approval. Read our{" "}
              <Link href="/editorial-policy" className="font-medium text-blue-700 underline underline-offset-2">
                editorial policy
              </Link>{" "}
              and{" "}
              <Link href="/about" className="font-medium text-blue-700 underline underline-offset-2">
                about page
              </Link>
              .
            </p>
          </div>
        </div>
      </article>

      <div className="mx-auto max-w-4xl">
        <RelatedArticles articles={related} />
      </div>
    </div>
  );
}

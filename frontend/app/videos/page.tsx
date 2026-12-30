import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Film, Play } from "lucide-react";

import { ArticleImage } from "@/components/articles/ArticleImage";
import { EmptyState } from "@/components/articles/EmptyState";
import { getVideos } from "@/lib/api";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Videos",
  description:
    "Watch NewsForge animated news shorts and long-form explainers, narrated and approved by human editors.",
  alternates: { canonical: "/videos" },
};

function durationLabel(seconds: number | null) {
  if (!seconds) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export default async function VideosPage() {
  const data = await getVideos();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
          <Film className="h-4 w-4" />
          NewsForge Video
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Animated news, explained
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
          Vertical Shorts and horizontal explainers built from verified,
          human-approved reporting. Every published video passes a separate
          human review before it appears here.
        </p>
      </header>

      {data.items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No published videos yet"
            description="When an approved video render is published from Mission Control, it will appear here."
            actionHref="/latest"
            actionLabel="Read latest news"
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((video) => (
            <article
              key={video.id}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <Link
                href={`/videos/${video.slug}`}
                className="relative block overflow-hidden"
                aria-label={`Watch ${video.title}`}
              >
                <ArticleImage
                  src={video.poster_url}
                  alt={video.title}
                  category={video.article?.title}
                  className={
                    video.format === "SHORT"
                      ? "aspect-[9/12]"
                      : "aspect-[16/9]"
                  }
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                />
                <span className="absolute left-3 top-3 rounded-full bg-slate-950/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur">
                  {video.format === "SHORT" ? "Short" : "Explainer"}
                </span>
                <span className="absolute bottom-3 right-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg transition-transform group-hover:scale-105">
                  <Play className="h-4 w-4 fill-current" />
                </span>
              </Link>
              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-pretty text-lg font-semibold leading-snug text-slate-900">
                  <Link
                    href={`/videos/${video.slug}`}
                    className="transition-colors group-hover:text-blue-700"
                  >
                    {video.title}
                  </Link>
                </h2>
                <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-xs text-slate-500">
                  <span>{formatDate(video.published_at)}</span>
                  {video.duration_seconds ? (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {durationLabel(video.duration_seconds)}
                    </span>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

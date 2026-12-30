import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, Clock } from "lucide-react";

import { SourceList } from "@/components/articles/SourceList";
import { getVideo } from "@/lib/api";
import { absoluteUrl, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface VideoPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: VideoPageProps): Promise<Metadata> {
  const { slug } = await params;
  const video = await getVideo(slug);
  if (!video) return { title: "Video not found" };
  const canonical = `/videos/${video.slug}`;
  const image = video.poster_url ? absoluteUrl(video.poster_url) : undefined;
  return {
    title: video.title,
    description: video.transcript?.slice(0, 180) || video.title,
    alternates: { canonical },
    openGraph: {
      type: "video.other",
      url: canonical,
      title: video.title,
      siteName: "NewsForge AI",
      images: image ? [image] : [],
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: video.title,
      images: image ? [image] : [],
    },
  };
}

function durationLabel(seconds: number | null) {
  if (!seconds) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export default async function VideoDetailPage({ params }: VideoPageProps) {
  const { slug } = await params;
  const video = await getVideo(slug);
  if (!video) notFound();

  const isShort = video.format === "SHORT";
  const canonicalUrl = absoluteUrl(`/videos/${video.slug}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.title,
    description: video.transcript?.slice(0, 300) || video.title,
    uploadDate: video.published_at,
    thumbnailUrl: video.poster_url ? [absoluteUrl(video.poster_url)] : undefined,
    contentUrl: video.video_url ? absoluteUrl(video.video_url) : undefined,
    mainEntityOfPage: canonicalUrl,
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <nav aria-label="Breadcrumb" className="mx-auto max-w-4xl text-sm text-slate-500">
        <Link href="/" className="hover:text-blue-700">
          Home
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <Link href="/videos" className="hover:text-blue-700">
          Videos
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700">{isShort ? "Short" : "Explainer"}</span>
      </nav>

      <article className="mx-auto mt-6 max-w-4xl">
        <header>
          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700">
            {isShort ? "Short · 9:16" : "Explainer · 16:9"}
          </span>
          <h1 className="mt-3 text-balance font-serif text-3xl font-bold leading-tight tracking-tight text-slate-950 sm:text-4xl">
            {video.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-200 py-4 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              {formatDateTime(video.published_at)}
            </span>
            {video.duration_seconds ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-slate-400" />
                {durationLabel(video.duration_seconds)}
              </span>
            ) : null}
          </div>
        </header>

        <div
          className={`mt-6 overflow-hidden rounded-xl border border-slate-200 bg-black ${
            isShort ? "mx-auto max-w-sm" : ""
          }`}
        >
          {video.video_url ? (
            <video
              controls
              playsInline
              preload="metadata"
              poster={video.poster_url ?? undefined}
              className="w-full bg-black"
              src={video.video_url}
            />
          ) : (
            <div className="flex min-h-[260px] items-center justify-center p-8 text-center text-sm text-slate-300">
              The video file is not available yet.
            </div>
          )}
        </div>

        {video.article ? (
          <div className="mx-auto mt-6 flex max-w-[46rem] flex-wrap gap-3">
            <Link
              href={`/article/${video.article.slug}`}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
            >
              Read the full article <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/videos"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" /> All videos
            </Link>
          </div>
        ) : null}

        <div className="mx-auto mt-8 max-w-[46rem]">
          {video.transcript ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
              <h2 className="font-serif text-xl font-bold tracking-tight text-slate-950">
                Transcript
              </h2>
              <div className="mt-3 space-y-3 text-base leading-7 text-slate-700">
                {video.transcript.split(/\n{2,}/).map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          ) : null}
          <SourceList sources={video.sources} />
        </div>
      </article>
    </div>
  );
}

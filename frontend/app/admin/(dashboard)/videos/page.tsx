"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clapperboard,
  Film,
  PlayCircle,
  Plus,
  RefreshCw,
} from "lucide-react";

import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Notice,
  PageHeader,
  Panel,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import { AdminApiError, adminApi } from "@/lib/admin-api";
import { formatRelativeTime, humanize } from "@/lib/admin-format";
import type {
  EligibleArticlesResponse,
  VideoDetail,
  VideoListResponse,
} from "@/types/admin";

export default function VideosPage() {
  const { csrfToken, permissions } = useAdminAuth();
  const { data, loading, error, reload } = useAdminData<VideoListResponse>(
    "/videos",
    15000
  );
  const eligible = useAdminData<EligibleArticlesResponse>(
    "/videos/eligible-articles"
  );
  const [articleId, setArticleId] = useState("");
  const [formats, setFormats] = useState<Record<string, boolean>>({
    SHORT: true,
    LONG: true,
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<VideoDetail[]>([]);

  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const stats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      counts[item.status] = (counts[item.status] ?? 0) + 1;
    }
    return {
      total: items.length,
      rendering: counts.RENDERING ?? 0,
      review: (counts.PENDING_APPROVAL ?? 0) + (counts.APPROVED ?? 0),
      published: counts.PUBLISHED ?? 0,
    };
  }, [items]);

  async function createProject() {
    if (!articleId || creating) return;
    const selectedFormats = Object.entries(formats)
      .filter(([, value]) => value)
      .map(([key]) => key);
    if (selectedFormats.length === 0) {
      setCreateError("Select at least one format.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    setNotice(null);
    try {
      const response = await adminApi<{ videos: VideoDetail[] }>("/videos", {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body: { article_id: articleId, formats: selectedFormats },
      });
      setCreated(response.videos ?? []);
      setNotice(
        `Created/reused ${response.videos?.length ?? 0} video project(s). Use the project page to generate script and storyboard.`
      );
      reload();
      eligible.reload();
    } catch (err) {
      setCreateError(
        err instanceof AdminApiError
          ? err.detail
          : "Unable to create video project."
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Phase 8 · Animated video"
        title="Video Studio"
        description="Turn approved articles into animated Shorts (9:16) and long-form explainers (16:9), with Google Cloud TTS narration (Chirp 3 HD default, Studio selectable), subtitles, human review or optional scheduled auto-publishing. The video_generation scheduler job runs every 3 hours."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">
            Total projects
          </div>
          <div className="mt-2 flex items-center gap-2 text-2xl font-semibold text-white">
            <Clapperboard className="h-5 w-5 text-zinc-300" />
            {stats.total}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">
            Rendering
          </div>
          <div className="mt-2 flex items-center gap-2 text-2xl font-semibold text-white">
            <Film className="h-5 w-5 text-zinc-400" />
            {stats.rendering}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">
            Awaiting review
          </div>
          <div className="mt-2 flex items-center gap-2 text-2xl font-semibold text-white">
            <CheckCircle2 className="h-5 w-5 text-amber-400" />
            {stats.review}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">
            Published
          </div>
          <div className="mt-2 flex items-center gap-2 text-2xl font-semibold text-white">
            <PlayCircle className="h-5 w-5 text-emerald-400" />
            {stats.published}
          </div>
        </Panel>
      </div>

      {permissions.can_review ? (
        <Panel className="p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Plus className="h-4 w-4 text-zinc-300" />
            Create video project
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Pick an approved or published article. The two formats are independent
            projects and are approved/published separately.
          </p>
          {createError ? (
            <div className="mt-3">
              <ErrorBanner message={createError} />
            </div>
          ) : null}
          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="video-article"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
              >
                Article
              </label>
              <select
                id="video-article"
                value={articleId}
                onChange={(event) => setArticleId(event.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-sm text-white focus:border-zinc-500 focus:outline-none"
              >
                <option value="">Select an approved/published article…</option>
                {(eligible.data?.items ?? []).map((article) => (
                  <option key={article.id} value={article.id}>
                    [{humanize(article.status)}] {article.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-4 pb-1">
              {(["SHORT", "LONG"] as const).map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-2 text-sm text-zinc-300"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(formats[key])}
                    onChange={(event) =>
                      setFormats((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300"
                  />
                  {key === "SHORT" ? "Short 9:16" : "Long 16:9"}
                </label>
              ))}
            </div>
            <AdminButton
              loading={creating}
              disabled={!articleId || !permissions.can_review}
              onClick={createProject}
            >
              <Plus className="h-4 w-4" />
              Create
            </AdminButton>
          </div>
          {created.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {created.map((video) => (
                <Link
                  key={video.id}
                  href={`/admin/videos/${video.id}`}
                  className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-500/30 bg-zinc-500/10 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-500/20"
                >
                  <Clapperboard className="h-3.5 w-3.5" />
                  Open {video.format === "SHORT" ? "Short" : "Long"} project
                </Link>
              ))}
            </div>
          ) : null}
        </Panel>
      ) : null}

      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Production queue</h2>
          <span className="text-xs text-zinc-500">{items.length} shown</span>
        </div>
        {loading && !data ? (
          <LoadingState label="Loading video projects…" />
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No video projects yet"
              description="Create a project from an approved or published article above, then generate script → storyboard → narration → preview/final render."
              icon={Clapperboard}
            />
          </div>
        ) : (
          <div className="divide-y divide-zinc-800">
            {items.map((video) => (
              <div
                key={video.id}
                className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-zinc-950/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/videos/${video.id}`}
                      className="text-sm font-semibold text-white hover:text-white"
                    >
                      {video.title}
                    </Link>
                    <StatusPill status={video.status} />
                    <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      {video.format === "SHORT" ? "9:16 Short" : "16:9 Long"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    <span>
                      Article:{" "}
                      {video.article?.slug ? (
                        <Link
                          href={`/article/${video.article.slug}`}
                          target="_blank"
                          className="text-zinc-400 hover:text-white"
                        >
                          {video.article.title}
                        </Link>
                      ) : (
                        "Unknown"
                      )}
                    </span>
                    <span>
                      Updated {formatRelativeTime(video.updated_at)}
                    </span>
                    {video.published_at ? (
                      <span className="text-emerald-400">
                        Published {formatRelativeTime(video.published_at)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <Link
                  href={`/admin/videos/${video.id}`}
                  className="inline-flex h-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  Open project
                </Link>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

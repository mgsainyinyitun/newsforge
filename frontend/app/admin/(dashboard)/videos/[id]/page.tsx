"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  FileText,
  List,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";

import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  Notice,
  PageHeader,
  Panel,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import { AdminApiError, adminApi } from "@/lib/admin-api";
import {
  formatDateTime,
  formatRelativeTime,
  formatUsd,
  humanize,
} from "@/lib/admin-format";
import type { VideoDetail } from "@/types/admin";

type ModalType = "approve" | "revision" | "reject" | "publish" | null;

export default function VideoDetailPage() {
  const params = useParams<{ id: string }>();
  const videoId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const { csrfToken, permissions } = useAdminAuth();
  const { data, loading, error, reload } = useAdminData<VideoDetail>(
    videoId ? `/videos/${videoId}` : null,
    5000
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalType>(null);
  const [comments, setComments] = useState("");

  if (loading && !data) return <LoadingState label="Loading video project…" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;

  const canEdit = permissions.can_review;
  const hasScript = Boolean(data.script);
  const hasStoryboard = Boolean(data.storyboard?.scenes?.length);
  const hasAudio = data.assets.some((asset) => asset.asset_type === "audio");
  const editPlan = data.storyboard?.edit_plan ?? null;
  const hasEditPlan = Boolean(editPlan?.scenes?.length);
  const currentRender = data.current_render;
  const displayRender =
    currentRender ||
    data.renders.find((render) => render.status === "completed") ||
    null;
  const canApprove =
    data.status === "PENDING_APPROVAL" &&
    currentRender?.render_type === "final" &&
    currentRender?.status === "completed";
  const canRevise = ["PENDING_APPROVAL", "APPROVED", "NEEDS_REVISION"].includes(
    data.status
  );
  const canReject = [
    "PENDING_APPROVAL",
    "APPROVED",
    "NEEDS_REVISION",
    "ON_HOLD",
  ].includes(data.status);

  async function runAction(key: string, path: string, body?: unknown) {
    if (busy) return;
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      await adminApi(`/videos/${videoId}/${path}`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body,
      });
      reload();
      setNotice("Action queued/submitted successfully. Status will refresh automatically.");
    } catch (err) {
      setActionError(
        err instanceof AdminApiError ? err.detail : "Action failed."
      );
    } finally {
      setBusy(null);
    }
  }

  async function submitDecision() {
    if (!modal || busy) return;
    if ((modal === "revision" || modal === "reject") && !comments.trim()) {
      setActionError("Comments are required for revision/rejection.");
      return;
    }
    const pathMap = {
      approve: "approve",
      revision: "request-revision",
      reject: "reject",
      publish: "publish",
    } as const;
    const path = pathMap[modal];
    const body =
      modal === "publish"
        ? undefined
        : {
            comments: comments.trim() || undefined,
            render_id: currentRender?.id,
          };
    try {
      setBusy(modal);
      setActionError(null);
      await adminApi(`/videos/${videoId}/${path}`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body,
      });
      setModal(null);
      setComments("");
      setNotice(
        modal === "publish"
          ? "Video published to the public site."
          : `Decision recorded: ${humanize(modal)}.`
      );
      reload();
    } catch (err) {
      setActionError(
        err instanceof AdminApiError ? err.detail : "Action failed."
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/videos"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Video Studio
        </Link>
      </div>

      <PageHeader
        eyebrow={`Video Studio · ${data.format === "SHORT" ? "9:16 Short" : "16:9 Long-form"}`}
        title={data.title}
        description={
          data.article
            ? `From article: ${data.article.title}`
            : "Standalone video project"
        }
        actions={
          <>
            <StatusPill status={data.status} />
            <AdminButton variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </AdminButton>
          </>
        }
      />

      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {actionError ? <ErrorBanner message={actionError} /> : null}
      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <Panel className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 flex items-center gap-2 text-sm font-semibold text-white">
            <Clapperboard className="h-4 w-4 text-zinc-300" />
            Production actions
          </h2>
          {canEdit ? (
            <>
              <AdminButton
                size="sm"
                loading={busy === "script"}
                onClick={() => runAction("script", "generate-script")}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {hasScript ? "Regenerate script" : "Generate script"}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={!hasScript}
                loading={busy === "storyboard"}
                onClick={() => runAction("storyboard", "generate-storyboard")}
              >
                <List className="h-3.5 w-3.5" />
                {hasStoryboard ? "Regenerate storyboard" : "Generate storyboard"}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={!hasStoryboard}
                loading={busy === "edit_plan"}
                onClick={() => runAction("edit_plan", "generate-edit-plan")}
              >
                <Clapperboard className="h-3.5 w-3.5" />
                {hasEditPlan ? "Re-direct animation" : "Direct animation"}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={!hasStoryboard}
                loading={busy === "narration"}
                onClick={() => runAction("narration", "generate-narration")}
              >
                <Mic className="h-3.5 w-3.5" />
                {hasAudio ? "Regenerate narration" : "Generate narration"}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="outline"
                disabled={!hasStoryboard || !hasAudio}
                loading={busy === "preview"}
                onClick={() => runAction("preview", "render-preview")}
              >
                <Play className="h-3.5 w-3.5" />
                Render preview
              </AdminButton>
              <AdminButton
                size="sm"
                variant="outline"
                disabled={!hasStoryboard || !hasAudio}
                loading={busy === "final"}
                onClick={() => runAction("final", "render")}
              >
                <Play className="h-3.5 w-3.5" />
                Render final
              </AdminButton>
              {canApprove ? (
                <AdminButton
                  size="sm"
                  variant="success"
                  onClick={() => {
                    setComments("");
                    setModal("approve");
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </AdminButton>
              ) : null}
              {canRevise ? (
                <AdminButton
                  size="sm"
                  variant="warning"
                  onClick={() => {
                    setComments("");
                    setModal("revision");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Request revision
                </AdminButton>
              ) : null}
              {canReject ? (
                <AdminButton
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setComments("");
                    setModal("reject");
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </AdminButton>
              ) : null}
              {data.statuses.can_publish ? (
                <AdminButton
                  size="sm"
                  onClick={() => {
                    setComments("");
                    setModal("publish");
                  }}
                >
                  <Send className="h-3.5 w-3.5" />
                  Publish
                </AdminButton>
              ) : null}
            </>
          ) : (
            <span className="text-xs text-zinc-500">
              Editor or administrator access is required to change video state.
            </span>
          )}
        </div>
        <div className="mt-3 grid gap-3 text-xs text-zinc-400 sm:grid-cols-3">
          <div>
            Script: {hasScript ? `v${data.script?.version}` : "Not generated"}
          </div>
          <div>
            Storyboard:{" "}
            {hasStoryboard ? `v${data.storyboard?.version}` : "Not generated"}
          </div>
          <div>
            Current render:{" "}
            {currentRender
              ? `v${currentRender.version} ${currentRender.render_type} (${humanize(currentRender.status)})`
              : "None"}
          </div>
        </div>
        {data.article ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={`/article/${data.article.slug}`}
              target="_blank"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-300 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View source article
            </Link>
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-5">
        <Panel className="p-5 xl:col-span-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Play className="h-4 w-4 text-zinc-300" />
            Video preview
          </h2>
          {displayRender?.url && displayRender.status === "completed" ? (
            <div className="mt-4">
              <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                <video
                  key={displayRender.id}
                  controls
                  playsInline
                  poster={data.article?.featured_image_url ?? undefined}
                  className="max-h-[560px] w-full bg-black object-contain"
                  src={displayRender.url}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
                <span>
                  v{displayRender.version} · {humanize(displayRender.render_type)} ·{" "}
                  {humanize(displayRender.status)}
                </span>
                <span>
                  {displayRender.width}x{displayRender.height}
                </span>
                <span>
                  {displayRender.duration_seconds
                    ? `${displayRender.duration_seconds.toFixed(1)}s`
                    : "—"}
                </span>
                <span>
                  {displayRender.file_size_bytes
                    ? `${(displayRender.file_size_bytes / 1024 / 1024).toFixed(2)} MB`
                    : "—"}
                </span>
                {displayRender.url ? (
                  <a
                    href={displayRender.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-zinc-300 hover:underline"
                  >
                    Open file
                  </a>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState
                title="No completed render yet"
                description="Generate script, storyboard and narration, then render a preview or final video."
                icon={Play}
              />
            </div>
          )}

          <h3 className="mt-6 border-t border-zinc-800 pt-4 text-sm font-semibold text-white">
            Render history
          </h3>
          {data.renders.length === 0 ? (
            <p className="mt-2 text-xs text-zinc-500">No renders yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="pb-2 pr-3">Version</th>
                    <th className="pb-2 pr-3">Type</th>
                    <th className="pb-2 pr-3">Status</th>
                    <th className="pb-2 pr-3">Duration</th>
                    <th className="pb-2">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800 text-zinc-300">
                  {data.renders.map((render) => (
                    <tr key={render.id}>
                      <td className="py-2 pr-3 font-mono">v{render.version}</td>
                      <td className="py-2 pr-3">{render.render_type}</td>
                      <td className="py-2 pr-3">
                        <StatusPill status={render.status} />
                      </td>
                      <td className="py-2 pr-3">
                        {render.duration_seconds
                          ? `${render.duration_seconds.toFixed(1)}s`
                          : "—"}
                      </td>
                      <td className="py-2 text-zinc-500">
                        {formatRelativeTime(render.completed_at || render.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-6 xl:col-span-2">
          <Panel className="p-5">
            <h2 className="text-sm font-semibold text-white">Current script</h2>
            {data.script ? (
              <div className="mt-3 space-y-3 text-xs leading-relaxed text-zinc-300">
                <div>
                  <span className="text-zinc-500">Title:</span>{" "}
                  {data.script.title}
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                  <div className="text-zinc-500">Hook</div>
                  <div className="mt-1 text-zinc-200">{data.script.hook}</div>
                </div>
                {data.script.segments.map((segment) => (
                  <div
                    key={segment.segment_number}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zinc-300">
                        Segment {segment.segment_number}
                      </span>
                      <span className="text-zinc-500">
                        ~{segment.estimated_duration_seconds}s
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-200">{segment.narration}</p>
                    {segment.delivery ? (
                      <p className="mt-1 text-[10px] text-zinc-500">
                        Delivery: {segment.delivery.tone} · {segment.delivery.pace}
                        {segment.delivery.pause_cues?.length
                          ? ` · ${segment.delivery.pause_cues.length} pause cues`
                          : ""}
                      </p>
                    ) : null}
                    {segment.source_claim_ids?.length ? (
                      <p className="mt-1 font-mono text-[10px] text-zinc-500">
                        Claims: {segment.source_claim_ids.join(", ")}
                      </p>
                    ) : null}
                  </div>
                ))}
                {data.script.closing_text ? (
                  <div>
                    <span className="text-zinc-500">Closing:</span>{" "}
                    {data.script.closing_text}
                  </div>
                ) : null}
                <div className="text-zinc-500">
                  Model:{" "}
                  <span className="font-mono">{data.script.model_name || "—"}</span>
                  {" · "}
                  Target: {data.script.target_duration_seconds}s
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-zinc-500">
                No script generated yet.
              </p>
            )}
          </Panel>

          {editPlan ? (
            <Panel className="p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Clapperboard className="h-4 w-4 text-zinc-300" />
                Animation direction
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                {editPlan.creative_direction}
              </p>
              <div className="mt-2 text-[11px] text-zinc-500">
                {editPlan.scenes.length} scenes ·{" "}
                {editPlan.scenes.reduce((total, scene) => total + scene.shots.length, 0)} shots
                {data.storyboard?.edit_plan_meta?.model
                  ? ` · ${data.storyboard.edit_plan_meta.model}`
                  : ""}
              </div>
              <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                {editPlan.scenes.map((scene) => (
                  <div
                    key={scene.scene_number}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5 text-[11px]"
                  >
                    <div className="font-medium text-zinc-200">
                      Scene {scene.scene_number} · {scene.scene_theme}
                    </div>
                    {scene.shots.map((shot) => (
                      <div key={shot.shot_number} className="mt-1.5 border-t border-zinc-800/70 pt-1.5 text-zinc-400">
                        <span className="font-mono text-zinc-300">
                          {shot.start_seconds.toFixed(1)}–{shot.end_seconds.toFixed(1)}s
                        </span>{" "}
                        · {shot.setting} · {shot.camera_move} ·{" "}
                        {shot.characters.map((char) => `${char.role} (${char.actions.map((a) => a.action).join(" → ")})`).join(", ")}
                        <div className="mt-0.5 text-zinc-500">{shot.action_summary}</div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}

          {data.storyboard?.audio?.provider ? (
            <Panel className="p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Mic className="h-4 w-4 text-zinc-300" />
                Narration
              </h2>
              {data.storyboard.audio.complete_storage_key ? (
                <audio
                  key={`${data.storyboard.audio.generated_at ?? "audio"}-${data.storyboard.audio.voice ?? ""}`}
                  controls
                  src={data.storyboard.audio.complete_storage_key}
                  className="mt-3 h-10 w-full"
                />
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-zinc-400">
                <div>
                  <div className="text-zinc-500">Provider</div>
                  <div className="mt-0.5 text-zinc-200">
                    {data.storyboard.audio.provider || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Voice</div>
                  <div className="mt-0.5 text-zinc-200">
                    {data.storyboard.audio.voice || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Characters</div>
                  <div className="mt-0.5 font-mono text-zinc-200">
                    {data.storyboard.audio.characters ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Estimated cost</div>
                  <div className="mt-0.5 font-mono text-zinc-200">
                    {formatUsd(Number(data.storyboard.audio.estimated_cost_usd ?? 0))}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-zinc-500">Caption alignment</div>
                  <div className="mt-0.5 text-zinc-300">
                    {humanize(data.storyboard.audio.alignment || "—")}
                  </div>
                </div>
              </div>
              {data.storyboard.audio.fallback_used ? (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                  Edge TTS fallback used:{" "}
                  {data.storyboard.audio.fallback_reason || "Google TTS unavailable"}
                </div>
              ) : null}
            </Panel>
          ) : null}

          <Panel className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="h-4 w-4 text-zinc-300" />
              Storyboard
            </h2>
            {hasStoryboard ? (
              <div className="mt-3 space-y-3">
                {data.storyboard?.scenes.map((scene) => (
                  <div
                    key={scene.scene_number}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-white">
                        Scene {scene.scene_number} ·{" "}
                        {humanize(scene.visual_type)}
                      </span>
                      <span className="text-zinc-500">
                        {Number(scene.duration_seconds).toFixed(1)}s
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-300">{scene.narration}</p>
                    {scene.delivery ? (
                      <p className="mt-1 text-[10px] text-zinc-500">
                        Delivery: {scene.delivery.tone} · {scene.delivery.pace}
                        {scene.delivery.pause_cues?.length
                          ? ` · ${scene.delivery.pause_cues.length} pause cues`
                          : ""}
                      </p>
                    ) : null}
                    {scene.on_screen_text ? (
                      <p className="mt-1 text-zinc-300">
                        On screen: {scene.on_screen_text}
                      </p>
                    ) : null}
                    {scene.characters?.length || scene.props?.length ? (
                      <p className="mt-1 text-[10px] text-zinc-500">
                        Visual: {scene.setting || "generic"}
                        {scene.mood ? ` · ${scene.mood}` : ""}
                        {scene.characters?.length
                          ? ` · characters: ${scene.characters.join(", ")}`
                          : ""}
                        {scene.props?.length
                          ? ` · props: ${scene.props.join(", ")}`
                          : ""}
                      </p>
                    ) : null}
                    {scene.captions?.length ? (
                      <p className="mt-1 text-[10px] text-zinc-500">
                        {scene.captions.length} caption cues
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-zinc-500">
                No storyboard generated yet.
              </p>
            )}
          </Panel>

          <Panel className="p-5">
            <h2 className="text-sm font-semibold text-white">Approvals</h2>
            {data.approvals.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">No decisions yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {data.approvals.map((approval) => (
                  <div
                    key={approval.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <StatusPill status={approval.decision} />
                      <span className="text-zinc-500">
                        {formatDateTime(approval.created_at)}
                      </span>
                    </div>
                    <div className="mt-1 text-zinc-400">
                      {approval.reviewer_id || "Unknown reviewer"}
                    </div>
                    {approval.comments ? (
                      <p className="mt-1 text-zinc-300">{approval.comments}</p>
                    ) : null}
                    <div className="mt-1 font-mono text-[10px] text-zinc-400">
                      Render {approval.render_id}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!busy) {
            setModal(null);
            setComments("");
          }
        }}
        title={modal ? humanize(modal) + " video" : "Video decision"}
        description={
          modal === "publish"
            ? "This makes the approved render visible on the public site."
            : "The decision is tied to the current render and recorded in the audit log."
        }
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setModal(null)}
              disabled={Boolean(busy)}
            >
              Cancel
            </AdminButton>
            <AdminButton
              variant={
                modal === "reject"
                  ? "danger"
                  : modal === "revision"
                    ? "warning"
                    : modal === "approve"
                      ? "success"
                      : "primary"
              }
              loading={Boolean(busy)}
              onClick={submitDecision}
            >
              {modal === "publish" ? "Publish now" : "Confirm"}
            </AdminButton>
          </>
        }
      >
        {modal === "publish" ? (
          <Notice tone="warning">
            Only the approved exact render will become public (file and checksum
            tied to the approval).
          </Notice>
        ) : (
          <div>
            <label
              htmlFor="video-action-comments"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
            >
              Comments {modal === "approve" ? "(optional)" : "(required)"}
            </label>
            <textarea
              id="video-action-comments"
              rows={4}
              value={comments}
              onChange={(event) => setComments(event.target.value)}
              placeholder="Notes for the audit trail…"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 py-2 text-sm text-white placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none"
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  RefreshCw,
  RotateCcw,
  SearchCheck,
  Timer,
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
  StatCard,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import { AdminApiError, adminApi } from "@/lib/admin-api";
import {
  formatAgeHours,
  formatDateTime,
  formatDurationMs,
  formatNumber,
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import type { WorkflowDetail } from "@/types/admin";

export default function WorkflowDetailPage() {
  const params = useParams<{ story_id: string }>();
  const storyId = params?.story_id;
  const { data, loading, error, reload } = useAdminData<WorkflowDetail>(
    storyId ? `/workflows/${storyId}` : null,
    10000
  );
  const { permissions, csrfToken } = useAdminAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryOpen, setRetryOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const maxStageDuration = useMemo(() => {
    if (!data) return 1;
    return Math.max(
      1,
      ...data.workflow.stage_durations.map((stage) => stage.duration_ms || 0)
    );
  }, [data]);

  if (!storyId) return <ErrorBanner message="Missing story identifier." />;

  async function submitRetry() {
    if (!data || retrying) return;
    setRetrying(true);
    setRetryError(null);
    try {
      const result = await adminApi<{
        stage?: string;
        previous_state?: string;
        status?: string;
      }>(`/workflows/${data.story.id}/retry`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
      });
      setNotice(
        `Retry queued from ${humanize(result.previous_state ?? data.workflow.current_state)} at stage ${humanize(result.stage ?? "researching")}.`
      );
      setRetryOpen(false);
      reload();
    } catch (err) {
      setRetryError(
        err instanceof AdminApiError ? err.detail : "Unable to retry this workflow."
      );
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/workflows"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to workflows
        </Link>
      </div>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading workflow…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}
          {notice ? (
            <Notice tone="success" title="Workflow updated">
              {notice}
            </Notice>
          ) : null}
          {actionError ? <ErrorBanner message={actionError} /> : null}

          <PageHeader
            eyebrow={`Workflow · ${humanize(data.story.category ?? "uncategorized")}`}
            title={data.story.headline}
            description={data.story.description ?? undefined}
            actions={
              <>
                <AdminButton variant="outline" size="sm" onClick={reload}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </AdminButton>
                {data.article ? (
                  <Link
                    href={`/admin/approvals/${data.article.id}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Review article
                  </Link>
                ) : null}
                {data.article?.published_at &&
                data.article.status === "published" ? (
                  <a
                    href={`/article/${data.article.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
                  >
                    Public article
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
                {data.workflow.can_retry && permissions.can_review ? (
                  <AdminButton
                    variant="warning"
                    size="sm"
                    onClick={() => {
                      setRetryError(null);
                      setActionError(null);
                      setRetryOpen(true);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry workflow
                  </AdminButton>
                ) : null}
              </>
            }
          />

          {!permissions.can_review ? (
            <Notice tone="info">
              Read-only workflow view. Reviewer or administrator access is required
              to retry workflows.
            </Notice>
          ) : null}

          {data.workflow.stuck ? (
            <Notice
              tone="warning"
              title={`Workflow appears stuck in ${humanize(data.workflow.current_state)}`}
            >
              It has been in this state for{" "}
              {formatAgeHours(data.workflow.age_hours)} (active threshold{" "}
              {data.workflow.stuck_thresholds_hours.active}h, review threshold{" "}
              {data.workflow.stuck_thresholds_hours.review}h).
            </Notice>
          ) : null}

          {data.risk_warnings.length > 0 ? (
            <Notice tone="warning" title="Review warnings">
              <ul className="mt-1 space-y-1">
                {data.risk_warnings.map((warning, index) => (
                  <li key={index} className="flex gap-2">
                    <span className="shrink-0">•</span>
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            </Notice>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={data.workflow.current_state} />
            {data.story.priority !== undefined ? (
              <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                Priority {data.story.priority}
              </span>
            ) : null}
            {data.article ? (
              <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                Article: {humanize(data.article.status)}
              </span>
            ) : (
              <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-400">
                No article generated yet
              </span>
            )}
            <span className="text-[11px] text-slate-500">
              Discovered {formatRelativeTime(data.story.discovered_at)} · Updated{" "}
              {formatRelativeTime(data.story.updated_at)}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Current state"
              value={humanize(data.workflow.current_state)}
              hint={`Triggered by ${humanize(data.transitions[data.transitions.length - 1]?.actor_type ?? "system")}`}
              icon={GitBranch}
              tone="blue"
            />
            <StatCard
              label="Age in state"
              value={formatAgeHours(data.workflow.age_hours)}
              hint={
                data.workflow.stuck
                  ? "Exceeds stuck threshold"
                  : "Within stuck thresholds"
              }
              icon={Timer}
              tone={data.workflow.stuck ? "red" : "emerald"}
            />
            <StatCard
              label="Total elapsed"
              value={formatDurationMs(data.workflow.total_duration_ms)}
              hint={`${formatNumber(data.workflow.stage_durations.length)} recorded stages`}
              icon={Clock}
              tone="violet"
            />
            <StatCard
              label="Failed runs"
              value={formatNumber(data.workflow.failed_runs.length)}
              hint={
                data.workflow.can_retry
                  ? "Retry available from current state"
                  : "No retry available from current state"
              }
              icon={AlertTriangle}
              tone={data.workflow.failed_runs.length > 0 ? "amber" : "default"}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-2">
              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Timer className="h-4 w-4 text-slate-400" />
                    Stage durations
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Time spent in each workflow state, derived from transition
                    history.
                  </p>
                </div>
                {data.workflow.stage_durations.length === 0 ? (
                  <div className="p-4">
                    <EmptyState
                      title="No stage durations yet"
                      description="Stage timing appears after the story moves through transitions."
                      icon={Timer}
                    />
                  </div>
                ) : (
                  <div className="space-y-3 px-4 py-4">
                    {data.workflow.stage_durations.map((stage, index) => (
                      <div key={`${stage.state}-${index}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <StatusPill status={stage.state} />
                            {stage.next_state ? (
                              <>
                                <span className="text-slate-600">→</span>
                                <span className="text-[11px] text-slate-400">
                                  {humanize(stage.next_state)}
                                </span>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-600">
                                current
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-slate-300">
                            {formatDurationMs(stage.duration_ms)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-blue-500"
                            style={{
                              width: `${Math.max(
                                2,
                                (stage.duration_ms / maxStageDuration) * 100
                              )}%`,
                            }}
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-[10px] text-slate-500">
                          <span>Entered {formatDateTime(stage.entered_at)}</span>
                          {stage.left_at ? (
                            <span>Left {formatDateTime(stage.left_at)}</span>
                          ) : (
                            <span>Still in this state</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    Failed agent runs
                  </h2>
                </div>
                {data.workflow.failed_runs.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No failed agent runs for this story.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/60">
                    {data.workflow.failed_runs.map((run) => (
                      <div key={run.id} className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-medium text-slate-200">
                            {run.agent_name ?? "Agent"} ·{" "}
                            {humanize(run.task_type)}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            {formatDateTime(run.started_at)}
                          </span>
                        </div>
                        {run.error_message ? (
                          <div className="mt-1.5 break-words rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 text-[11px] leading-relaxed text-red-200">
                            {run.error_message}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="overflow-hidden">
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Bot className="h-4 w-4 text-slate-400" />
                    Agent run history
                  </h2>
                </div>
                {data.agent_runs.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No agent runs recorded for this story yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Agent</th>
                          <th className="px-4 py-2.5 font-medium">Task</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Started</th>
                          <th className="px-4 py-2.5 font-medium">Duration</th>
                          <th className="px-4 py-2.5 font-medium">Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {data.agent_runs.map((run) => (
                          <tr key={run.id} className="text-slate-300">
                            <td className="whitespace-nowrap px-4 py-2.5">
                              {run.agent_name ?? "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5">
                              {humanize(run.task_type)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5">
                              <StatusPill status={run.status} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                              {formatDateTime(run.started_at)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-400">
                              {formatDurationMs(
                                run.started_at && run.finished_at
                                  ? new Date(run.finished_at).getTime() -
                                      new Date(run.started_at).getTime()
                                  : null
                              )}
                            </td>
                            <td className="max-w-xs px-4 py-2.5 text-red-300">
                              {run.error_message ? truncate(run.error_message, 140) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>

              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <History className="h-4 w-4 text-slate-400" />
                    Transition history
                  </h2>
                </div>
                {data.transitions.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No transitions recorded yet.
                  </div>
                ) : (
                  <ol className="space-y-4 px-4 py-4">
                    {data.transitions.map((transition) => (
                      <li
                        key={transition.id}
                        className="relative border-l border-slate-800 pl-4"
                      >
                        <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-blue-500" />
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-slate-400">
                            {transition.from_state
                              ? humanize(transition.from_state)
                              : "Start"}
                          </span>
                          <span className="text-slate-600">→</span>
                          <StatusPill status={transition.to_state} />
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {formatDateTime(transition.created_at)} ·{" "}
                          {humanize(transition.actor_type)}
                          {transition.actor_id ? ` (${transition.actor_id})` : ""}
                        </div>
                        {transition.reason ? (
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">
                            {transition.reason}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </div>

            <div className="space-y-6">
              <Panel className="p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="h-4 w-4 text-slate-400" />
                  Story details
                </h2>
                <dl className="mt-3 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Story ID</dt>
                    <dd className="truncate font-mono text-[10px] text-slate-300">
                      {data.story.id}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Category</dt>
                    <dd className="text-slate-300">
                      {data.story.category ?? "—"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Priority</dt>
                    <dd className="font-mono text-slate-300">
                      {data.story.priority}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Discovered</dt>
                    <dd className="text-right text-slate-300">
                      {formatDateTime(data.story.discovered_at)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Updated</dt>
                    <dd className="text-right text-slate-300">
                      {formatDateTime(data.story.updated_at)}
                    </dd>
                  </div>
                </dl>
                {Object.keys(data.story.metadata).length > 0 ? (
                  <details className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                    <summary className="cursor-pointer select-none text-slate-400 hover:text-slate-200">
                      Story metadata
                    </summary>
                    <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-300">
                      {JSON.stringify(data.story.metadata, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </Panel>

              <Panel className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">Related article</h2>
                  {data.article ? (
                    <Link
                      href={`/admin/approvals/${data.article.id}`}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"
                    >
                      Open review
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  ) : null}
                </div>
                {data.article ? (
                  <div className="mt-2 space-y-2 text-xs">
                    <div className="font-medium text-slate-100">
                      {data.article.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={data.article.status} />
                      {data.article.category ? (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                          {humanize(data.article.category)}
                        </span>
                      ) : null}
                    </div>
                    {data.article.summary ? (
                      <p className="leading-relaxed text-slate-400">
                        {truncate(data.article.summary, 220)}
                      </p>
                    ) : null}
                    <div className="text-[10px] text-slate-500">
                      Created {formatDateTime(data.article.created_at)} · Updated{" "}
                      {formatDateTime(data.article.updated_at)}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    No article has been generated for this story yet.
                  </p>
                )}
              </Panel>

              <Panel className="p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <SearchCheck className="h-4 w-4 text-sky-400" />
                  Research & checks
                </h2>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Research</span>
                    {data.research ? (
                      <span className="text-slate-300">
                        {data.research.confidence_score !== null
                          ? `Confidence ${data.research.confidence_score.toFixed(2)}`
                          : "Available"}
                      </span>
                    ) : (
                      <span className="text-slate-600">Not available</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Fact check</span>
                    {data.fact_check ? (
                      <span className="flex items-center gap-1.5">
                        <StatusPill status={data.fact_check.decision} />
                        {data.fact_check.risk_level ? (
                          <StatusPill
                            status={data.fact_check.risk_level}
                            label={humanize(data.fact_check.risk_level)}
                            dot={false}
                          />
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-slate-600">Not available</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Sources / claims</span>
                    <span className="font-mono text-slate-300">
                      {data.sources.length} / {data.claims.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Editorial reviews</span>
                    <span className="font-mono text-slate-300">
                      {data.reviews.length}
                    </span>
                  </div>
                </div>
                {data.research?.findings.summary ? (
                  <p className="mt-3 border-t border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-400">
                    {truncate(data.research.findings.summary, 280)}
                  </p>
                ) : null}
              </Panel>
            </div>
          </div>
        </>
      ) : null}

      <Modal
        open={retryOpen}
        onClose={() => {
          if (!retrying) setRetryOpen(false);
        }}
        title="Retry workflow"
        description="The story will be re-queued for the next appropriate agent stage. This creates an audit log entry and a system event."
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setRetryOpen(false)}
              disabled={retrying}
            >
              Cancel
            </AdminButton>
            <AdminButton
              variant="warning"
              loading={retrying}
              onClick={submitRetry}
            >
              Retry workflow
            </AdminButton>
          </>
        }
      >
        <div className="space-y-3">
          {retryError ? <ErrorBanner message={retryError} /> : null}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
            Story:{" "}
            <span className="font-medium text-slate-100">
              {data?.story.headline}
            </span>
            <div className="mt-1">
              Current state:{" "}
              <span className="text-slate-200">
                {data ? humanize(data.workflow.current_state) : "—"}
              </span>
            </div>
          </div>
          <Notice tone="warning">
            Only retry if the underlying issue has been addressed. If the failure
            was caused by budget exhaustion or missing credentials, fix that
            first.
          </Notice>
        </div>
      </Modal>
    </div>
  );
}

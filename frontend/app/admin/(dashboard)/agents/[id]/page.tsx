"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Clock,
  Cpu,
  DollarSign,
  FileText,
  Pause,
  Play,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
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
  formatCompactNumber,
  formatDateTime,
  formatDurationMs,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type {
  AgentDetail,
  AgentFailureItem,
  AgentRunItem,
} from "@/types/admin";

type ControlAction = "pause" | "resume" | "enable" | "disable";

const RUN_FILTERS = [
  { key: "all", label: "All" },
  { key: "completed", label: "Completed" },
  { key: "failed", label: "Failed" },
  { key: "running", label: "Running" },
  { key: "pending", label: "Pending" },
];

function RunRow({
  run,
  canRetry,
  retrying,
  onRetry,
}: {
  run: AgentRunItem;
  canRetry: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="border-b border-slate-800/60 px-4 py-3 last:border-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={run.status} />
            <span className="text-xs font-medium text-slate-200">
              {humanize(run.task_type)}
            </span>
            {run.story_id ? (
              <Link
                href={`/admin/workflows/${run.story_id}`}
                className="text-[11px] text-blue-400 hover:text-blue-300"
              >
                View workflow
              </Link>
            ) : null}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {run.story_headline ? (
              <span className="text-slate-300">{run.story_headline}</span>
            ) : (
              "No linked story"
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
            <span title={formatDateTime(run.started_at)}>
              Started {formatRelativeTime(run.started_at)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3 w-3" />
              {formatDurationMs(run.duration_ms)}
            </span>
            {run.finished_at ? (
              <span>Finished {formatRelativeTime(run.finished_at)}</span>
            ) : null}
          </div>
        </div>
        {run.retryable && canRetry ? (
          <AdminButton
            variant="outline"
            size="sm"
            loading={retrying}
            onClick={onRetry}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </AdminButton>
        ) : null}
      </div>
      {run.error_message ? (
        <div className="mt-2 flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-red-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{run.error_message}</span>
        </div>
      ) : null}
      {run.output_summary && Object.keys(run.output_summary).length > 0 ? (
        <details className="mt-2 text-[11px] text-slate-400">
          <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-300">
            Output summary
          </summary>
          <pre className="mt-1.5 overflow-x-auto rounded-md border border-slate-800 bg-slate-950/70 p-2.5 font-mono text-[10px] leading-relaxed text-slate-300">
            {JSON.stringify(run.output_summary, null, 2)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export default function AgentDetailPage() {
  const params = useParams<{ id: string }>();
  const agentId = params?.id;
  const { data, loading, error, reload } = useAdminData<AgentDetail>(
    agentId ? `/agents/${agentId}` : null,
    10000
  );
  const { permissions, csrfToken } = useAdminAuth();
  const [runFilter, setRunFilter] = useState("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [modal, setModal] = useState<{
    action: ControlAction;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const filteredRuns = useMemo(() => {
    if (!data) return [];
    return runFilter === "all"
      ? data.runs
      : data.runs.filter((run) => run.status === runFilter);
  }, [data, runFilter]);

  async function submitControl() {
    if (!data || !modal || submitting) return;
    setSubmitting(true);
    setModalError(null);
    try {
      await adminApi(`/agents/${data.id}/${modal.action}`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body:
          modal.action === "pause"
            ? { reason: reason.trim() || undefined }
            : undefined,
      });
      setNotice(`${data.name} ${modal.action}d.`.replace("paused", "paused").replace("resumed", "resumed").replace("enabled", "enabled").replace("disabled", "disabled"));
      setModal(null);
      reload();
    } catch (err) {
      setModalError(
        err instanceof AdminApiError ? err.detail : "Unable to update agent."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function retryRun(runId: string) {
    if (!data || retryingId) return;
    setRetryingId(runId);
    setActionError(null);
    setNotice(null);
    try {
      const result = await adminApi<{ message?: string; new_run_id?: string }>(
        `/agents/${data.id}/runs/${runId}/retry`,
        { method: "POST", csrfToken: csrfToken ?? undefined }
      );
      setNotice(
        result.message ??
          "Retry queued. The agent will process this story again shortly."
      );
      reload();
    } catch (err) {
      setActionError(
        err instanceof AdminApiError ? err.detail : "Unable to retry this run."
      );
    } finally {
      setRetryingId(null);
    }
  }

  const failureRetry = (failure: AgentFailureItem) => {
    if (failure.retryable) void retryRun(failure.id);
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/agents"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to agent fleet
        </Link>
      </div>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading agent…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}
          {notice ? (
            <Notice tone="success" title="Action accepted">
              {notice}
            </Notice>
          ) : null}
          {actionError ? <ErrorBanner message={actionError} /> : null}

          <PageHeader
            eyebrow={`Agent · ${humanize(data.role)}`}
            title={data.name}
            description={data.description ?? undefined}
            actions={
              <>
                <AdminButton variant="outline" size="sm" onClick={reload}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </AdminButton>
                {permissions.can_control_agents ? (
                  <>
                    {data.is_paused ? (
                      <AdminButton
                        variant="success"
                        size="sm"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ action: "resume" });
                        }}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </AdminButton>
                    ) : (
                      <AdminButton
                        variant="warning"
                        size="sm"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ action: "pause" });
                        }}
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </AdminButton>
                    )}
                    {data.is_active ? (
                      <AdminButton
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ action: "disable" });
                        }}
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        Disable
                      </AdminButton>
                    ) : (
                      <AdminButton
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ action: "enable" });
                        }}
                      >
                        <Power className="h-3.5 w-3.5" />
                        Enable
                      </AdminButton>
                    )}
                  </>
                ) : null}
              </>
            }
          />

          {!permissions.can_control_agents ? (
            <Notice tone="info">
              Read-only view. Administrator access is required to control this
              agent or retry failed runs.
            </Notice>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={data.status} />
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
              <Cpu className="h-3 w-3 text-slate-500" />
              {data.provider ?? "deepseek"} / {data.model ?? "—"}
            </span>
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
              {humanize(data.task_type)}
            </span>
            {data.is_active ? null : (
              <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-400">
                Disabled for new work
              </span>
            )}
            <span className="text-[11px] text-slate-500">
              Last run {formatRelativeTime(data.last_run_at)}
            </span>
          </div>

          {data.current_task ? (
            <Panel className="border-blue-500/30 bg-blue-500/5 p-4">
              <div className="flex items-start gap-3">
                <span className="mt-1 h-2 w-2 shrink-0 animate-pulse rounded-full bg-blue-400" />
                <div className="min-w-0">
                  <div className="text-xs font-medium uppercase tracking-wider text-blue-300">
                    Current task
                  </div>
                  <div className="mt-1 text-sm font-medium text-white">
                    {humanize(data.current_task.task_type)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-300">
                    {data.current_task.story_headline ??
                      "No story linked to this task"}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock className="h-3 w-3" />
                    Started {formatRelativeTime(data.current_task.started_at)} · run{" "}
                    <span className="font-mono">{data.current_task.run_id}</span>
                  </div>
                </div>
              </div>
            </Panel>
          ) : data.is_paused ? (
            <Notice tone="warning" title="Agent is paused">
              {data.paused_reason ?? "No reason recorded."}
              <div className="mt-0.5 text-xs opacity-80">
                Paused by {data.paused_by ?? "system"} ·{" "}
                {formatDateTime(data.control_updated_at)}
              </div>
            </Notice>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Runs (30 days)"
              value={formatNumber(data.runs_total_30d)}
              hint={`${data.runs_completed_30d} completed · ${data.runs_failed_30d} failed`}
              icon={Activity}
              tone={data.runs_failed_30d > 0 ? "amber" : "blue"}
            />
            <StatCard
              label="Success rate (30 days)"
              value={formatPercent(
                data.runs_total_30d > 0
                  ? data.runs_completed_30d / data.runs_total_30d
                  : null,
                1
              )}
              hint={`${data.requests_30d} LLM requests in 30 days`}
              icon={Bot}
              tone="emerald"
            />
            <StatCard
              label="Avg run duration"
              value={formatDurationMs(data.avg_duration_ms_30d)}
              hint={`${formatCompactNumber(data.tokens_30d)} tokens in 30 days`}
              icon={Timer}
              tone="violet"
            />
            <StatCard
              label="Cost (30 days)"
              value={formatUsd(data.cost_usd_30d)}
              hint={`Last success ${formatRelativeTime(data.last_success_at)}`}
              icon={DollarSign}
              tone="emerald"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-2">
              <Panel>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Runs</h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Most recent runs with retry controls for failures.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {RUN_FILTERS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setRunFilter(item.key)}
                        className={cn(
                          "rounded border px-2 py-1 text-[11px] font-medium transition-colors",
                          runFilter === item.key
                            ? "border-blue-500/40 bg-blue-600/20 text-blue-200"
                            : "border-slate-800 text-slate-400 hover:text-slate-200"
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredRuns.length === 0 ? (
                  <div className="p-4">
                    <EmptyState
                      title="No runs in this view"
                      description="Runs will appear here once the agent starts processing work."
                      icon={FileText}
                    />
                  </div>
                ) : (
                  <div>
                    {filteredRuns.map((run) => (
                      <RunRow
                        key={run.id}
                        run={run}
                        canRetry={permissions.can_control_agents}
                        retrying={retryingId === run.id}
                        onRetry={() => void retryRun(run.id)}
                      />
                    ))}
                  </div>
                )}
              </Panel>

              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    Failures
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Recent failed runs for this agent.
                  </p>
                </div>
                {data.failures.length === 0 ? (
                  <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
                    <span className="text-xs text-slate-300">No recent failures</span>
                    <span className="text-[11px] text-slate-500">
                      Failed runs will appear here with retry options.
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/60">
                    {data.failures.map((failure) => (
                      <div key={failure.id} className="px-4 py-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-200">
                              {humanize(failure.task_type)}
                              {failure.story_headline
                                ? ` — ${truncate(failure.story_headline, 80)}`
                                : ""}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {formatDateTime(failure.started_at)} ·{" "}
                              {formatDurationMs(
                                failure.finished_at && failure.started_at
                                  ? new Date(failure.finished_at).getTime() -
                                      new Date(failure.started_at).getTime()
                                  : null
                              )}
                            </div>
                            {failure.error_message ? (
                              <div className="mt-1.5 break-words rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 text-[11px] leading-relaxed text-red-200">
                                {failure.error_message}
                              </div>
                            ) : null}
                          </div>
                          {failure.retryable && permissions.can_control_agents ? (
                            <AdminButton
                              variant="outline"
                              size="sm"
                              loading={retryingId === failure.id}
                              onClick={() => failureRetry(failure)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Retry
                            </AdminButton>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel>
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <FileText className="h-4 w-4 text-slate-400" />
                      Active prompt
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {data.prompt
                        ? `Version ${data.prompt.version} · source: ${data.prompt.is_active ? "database" : "file"}${data.prompt.created_by ? ` · by ${data.prompt.created_by}` : ""}`
                        : "No prompt record available"}
                    </p>
                  </div>
                  {data.prompt ? (
                    <span className="text-[10px] text-slate-500">
                      {formatDateTime(data.prompt.created_at)}
                    </span>
                  ) : null}
                </div>
                <div className="p-4">
                  {data.prompt ? (
                    <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/70 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                      {data.prompt.prompt_text}
                    </pre>
                  ) : (
                    <EmptyState title="No active prompt" icon={FileText} />
                  )}
                </div>
              </Panel>
            </div>

            <div className="space-y-6">
              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="text-sm font-semibold text-white">LLM usage by model</h2>
                </div>
                {data.usage_by_model.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No model usage recorded in the last 30 days.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/60">
                    {data.usage_by_model.map((usage) => (
                      <div
                        key={`${usage.provider}-${usage.model}`}
                        className="px-4 py-3 text-xs"
                      >
                        <div className="font-mono text-slate-200">
                          {usage.provider}/{usage.model}
                        </div>
                        <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-slate-400">
                          <span>{formatNumber(usage.requests)} requests</span>
                          <span className="text-right font-mono text-emerald-300">
                            {formatUsd(usage.cost_usd)}
                          </span>
                          <span>{formatCompactNumber(usage.input_tokens)} in</span>
                          <span className="text-right">
                            {formatCompactNumber(usage.output_tokens)} out
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="text-sm font-semibold text-white">Recent agent events</h2>
                </div>
                {data.events.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No agent events recorded yet.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-800/60">
                    {data.events.map((event) => (
                      <li key={event.id} className="px-4 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-200">
                            {humanize(event.event_type)}
                          </span>
                          <span
                            className="shrink-0 text-[10px] text-slate-500"
                            title={formatDateTime(event.created_at)}
                          >
                            {formatRelativeTime(event.created_at)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                          {event.message}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel>
                <div className="border-b border-slate-800 px-4 py-3.5">
                  <h2 className="text-sm font-semibold text-white">Agent metadata</h2>
                </div>
                <dl className="space-y-2.5 px-4 py-3.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Agent ID</dt>
                    <dd className="truncate font-mono text-[10px] text-slate-300">
                      {data.id}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Task type</dt>
                    <dd className="text-slate-300">{humanize(data.task_type)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Provider</dt>
                    <dd className="text-slate-300">{data.provider ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Last run</dt>
                    <dd className="text-right text-slate-300">
                      {formatDateTime(data.last_run_at)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Last success</dt>
                    <dd className="text-right text-slate-300">
                      {formatDateTime(data.last_success_at)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Control updated</dt>
                    <dd className="text-right text-slate-300">
                      {formatDateTime(data.control_updated_at)}
                    </dd>
                  </div>
                </dl>
              </Panel>
            </div>
          </div>
        </>
      ) : null}

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!submitting) setModal(null);
        }}
        title={
          modal
            ? `${
                modal.action === "pause"
                  ? "Pause"
                  : modal.action === "resume"
                    ? "Resume"
                    : modal.action === "enable"
                      ? "Enable"
                      : "Disable"
              } agent`
            : ""
        }
        description={
          modal?.action === "pause"
            ? "The agent stops accepting new work. In-flight tasks continue to completion."
            : modal?.action === "disable"
              ? "The agent will not be assigned new work. Running tasks continue to completion."
              : "This control change takes effect immediately and is recorded in the audit log."
        }
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setModal(null)}
              disabled={submitting}
            >
              Cancel
            </AdminButton>
            <AdminButton
              variant={
                modal?.action === "pause"
                  ? "warning"
                  : modal?.action === "disable"
                    ? "danger"
                    : "success"
              }
              loading={submitting}
              onClick={submitControl}
            >
              Confirm
            </AdminButton>
          </>
        }
      >
        {modal ? (
          <div className="space-y-4">
            {modalError ? <ErrorBanner message={modalError} /> : null}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
              Agent:{" "}
              <span className="font-medium text-slate-100">{data?.name}</span>
            </div>
            {modal.action === "pause" ? (
              <div>
                <label
                  htmlFor="agent-pause-reason"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400"
                >
                  Reason (optional)
                </label>
                <textarea
                  id="agent-pause-reason"
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Why is this agent being paused?"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

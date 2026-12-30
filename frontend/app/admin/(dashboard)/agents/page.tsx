"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Clock,
  Cpu,
  DollarSign,
  Pause,
  Play,
  Power,
  PowerOff,
  RefreshCw,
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
  formatDurationMs,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { AgentListResponse, AgentSummary } from "@/types/admin";

type ControlAction = "pause" | "resume" | "enable" | "disable";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "working", label: "Working" },
  { key: "idle", label: "Idle" },
  { key: "paused", label: "Paused" },
  { key: "disabled", label: "Disabled" },
];

const ACTION_COPY: Record<
  ControlAction,
  { title: string; description: string; button: string; variant: "primary" | "success" | "danger" | "warning" }
> = {
  pause: {
    title: "Pause agent",
    description:
      "The agent will not start new work. Any task already running is not interrupted.",
    button: "Pause agent",
    variant: "warning",
  },
  resume: {
    title: "Resume agent",
    description: "Clear the pause state so this agent can accept new work again.",
    button: "Resume agent",
    variant: "success",
  },
  enable: {
    title: "Enable agent",
    description: "Re-enable this agent so it can be scheduled for new work.",
    button: "Enable agent",
    variant: "success",
  },
  disable: {
    title: "Disable agent",
    description:
      "The agent will not be assigned new work. Running tasks continue to completion.",
    button: "Disable agent",
    variant: "danger",
  },
};

export default function AgentsPage() {
  const { data, loading, error, reload } = useAdminData<AgentListResponse>(
    "/agents",
    10000
  );
  const { permissions, csrfToken } = useAdminAuth();
  const [filter, setFilter] = useState("all");
  const [modal, setModal] = useState<{
    agent: AgentSummary;
    action: ControlAction;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const agents = useMemo(() => data?.items ?? [], [data]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: agents.length };
    for (const agent of agents) {
      result[agent.status] = (result[agent.status] ?? 0) + 1;
    }
    return result;
  }, [agents]);

  const filtered = useMemo(
    () => (filter === "all" ? agents : agents.filter((a) => a.status === filter)),
    [agents, filter]
  );

  const fleetTotals = useMemo(() => {
    return agents.reduce(
      (acc, agent) => ({
        runs: acc.runs + agent.runs_total_30d,
        failed: acc.failed + agent.runs_failed_30d,
        cost: acc.cost + agent.cost_usd_30d,
        tokens: acc.tokens + agent.tokens_30d,
      }),
      { runs: 0, failed: 0, cost: 0, tokens: 0 }
    );
  }, [agents]);

  function openAction(agent: AgentSummary, action: ControlAction) {
    setReason("");
    setActionError(null);
    setModal({ agent, action });
  }

  async function submitAction() {
    if (!modal || submitting) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await adminApi(`/agents/${modal.agent.id}/${modal.action}`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body:
          modal.action === "pause"
            ? { reason: reason.trim() || undefined }
            : undefined,
      });
      setNotice(
        `${modal.agent.name} ${modal.action === "pause" ? "paused" : modal.action === "resume" ? "resumed" : modal.action === "enable" ? "enabled" : "disabled"}.`
      );
      setModal(null);
      reload();
    } catch (err) {
      setActionError(
        err instanceof AdminApiError ? err.detail : "Unable to update agent."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agents"
        title="Agent fleet"
        description="Monitor live agent activity, pause or resume autonomous work, and inspect failures before retrying."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      {notice ? (
        <Notice tone="success" title="Agent updated">
          {notice}
        </Notice>
      ) : null}
      {!permissions.can_control_agents ? (
        <Notice tone="info">
          Read-only agent view. Administrator access is required to pause, resume,
          enable, disable, or retry agents.
        </Notice>
      ) : null}
      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading agent fleet…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Working now"
              value={agents.filter((a) => a.status === "working").length}
              hint={`${counts.idle ?? 0} idle · ${counts.paused ?? 0} paused · ${counts.disabled ?? 0} disabled`}
              icon={Activity}
              tone="blue"
            />
            <StatCard
              label="Runs (30 days)"
              value={formatNumber(fleetTotals.runs)}
              hint={`${formatNumber(fleetTotals.failed)} failed runs across the fleet`}
              icon={Bot}
              tone={fleetTotals.failed > 0 ? "amber" : "violet"}
            />
            <StatCard
              label="LLM cost (30 days)"
              value={formatUsd(fleetTotals.cost)}
              hint={`${formatCompactNumber(fleetTotals.tokens)} tokens consumed`}
              icon={DollarSign}
              tone="emerald"
            />
            <StatCard
              label="Agents configured"
              value={agents.length}
              hint={`Snapshot ${formatRelativeTime(data.generated_at)}`}
              icon={Cpu}
              tone="default"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                    filter === item.key
                      ? "border-blue-500/40 bg-blue-600/20 text-blue-200"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                  )}
                >
                  {item.label}
                  <span className="ml-1.5 font-mono text-[10px] opacity-70">
                    {counts[item.key] ?? 0}
                  </span>
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-500">
              Auto-refreshes every 10 seconds
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No agents in this view"
              description="Try a different status filter or refresh the fleet."
              icon={Bot}
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {filtered.map((agent) => {
                const successRate =
                  agent.runs_total_30d > 0
                    ? agent.runs_completed_30d / agent.runs_total_30d
                    : null;
                return (
                  <Panel key={agent.id} className="flex flex-col p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          className={cn(
                            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                            agent.status === "working"
                              ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                              : agent.status === "paused"
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                : "border-slate-700 bg-slate-800 text-slate-300"
                          )}
                        >
                          <Bot className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold text-white">
                              {agent.name}
                            </h2>
                            <StatusPill status={agent.status} />
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {humanize(agent.role)} · {agent.provider ?? "deepseek"} /{" "}
                            <span className="font-mono text-slate-400">
                              {agent.model ?? "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <Link
                        href={`/admin/agents/${agent.id}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                      >
                        Inspect
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {agent.description ? (
                      <p className="mt-3 text-xs leading-relaxed text-slate-400">
                        {agent.description}
                      </p>
                    ) : null}

                    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2.5">
                      {agent.current_task ? (
                        <div>
                          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-blue-300">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
                            Current task
                          </div>
                          <div className="mt-1 text-sm text-slate-200">
                            {humanize(agent.current_task.task_type)}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-400">
                            {agent.current_task.story_headline
                              ? truncate(agent.current_task.story_headline, 100)
                              : "No story linked"}
                          </div>
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-500">
                            <Clock className="h-3 w-3" />
                            Started {formatRelativeTime(agent.current_task.started_at)}
                          </div>
                        </div>
                      ) : agent.paused_reason ? (
                        <div>
                          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-amber-300">
                            <Pause className="h-3 w-3" />
                            Paused
                          </div>
                          <div className="mt-1 text-xs text-slate-300">
                            {agent.paused_reason}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            by {agent.paused_by ?? "system"} ·{" "}
                            {formatRelativeTime(agent.control_updated_at)}
                          </div>
                        </div>
                      ) : agent.latest_run ? (
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                              Latest run
                            </span>
                            <StatusPill status={agent.latest_run.status} />
                          </div>
                          <div className="mt-1 text-xs text-slate-300">
                            {humanize(agent.latest_run.task_type)}
                            {agent.latest_run.story_headline
                              ? ` — ${truncate(agent.latest_run.story_headline, 70)}`
                              : ""}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {formatRelativeTime(
                              agent.latest_run.finished_at ??
                                agent.latest_run.started_at
                            )}{" "}
                            · {formatDurationMs(agent.latest_run.duration_ms)}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">
                          No task or run history yet. This agent is idle.
                        </div>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                      <div>
                        <div className="text-slate-500">Runs 30d</div>
                        <div className="mt-0.5 font-mono text-sm text-slate-100">
                          {formatNumber(agent.runs_total_30d)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Success</div>
                        <div
                          className={cn(
                            "mt-0.5 font-mono text-sm",
                            successRate === null
                              ? "text-slate-500"
                              : successRate >= 0.9
                                ? "text-emerald-300"
                                : successRate >= 0.7
                                  ? "text-amber-300"
                                  : "text-red-300"
                          )}
                        >
                          {formatPercent(successRate, 0)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Failures 30d</div>
                        <div
                          className={cn(
                            "mt-0.5 font-mono text-sm",
                            agent.runs_failed_30d > 0
                              ? "text-amber-300"
                              : "text-slate-100"
                          )}
                        >
                          {formatNumber(agent.runs_failed_30d)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Avg duration</div>
                        <div className="mt-0.5 font-mono text-sm text-slate-100">
                          {formatDurationMs(agent.avg_duration_ms_30d)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Tokens 30d</div>
                        <div className="mt-0.5 font-mono text-sm text-slate-100">
                          {formatCompactNumber(agent.tokens_30d)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Cost 30d</div>
                        <div className="mt-0.5 font-mono text-sm text-slate-100">
                          {formatUsd(agent.cost_usd_30d)}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-slate-500">Last success</div>
                        <div className="mt-0.5 text-slate-300">
                          {formatRelativeTime(agent.last_success_at)}
                        </div>
                      </div>
                    </div>

                    {agent.runs_failed_30d > 0 && agent.latest_run?.error_message ? (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-red-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="break-words">{agent.latest_run.error_message}</span>
                      </div>
                    ) : null}

                    {permissions.can_control_agents ? (
                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4">
                        {agent.is_paused ? (
                          <AdminButton
                            variant="success"
                            size="sm"
                            onClick={() => openAction(agent, "resume")}
                          >
                            <Play className="h-3.5 w-3.5" />
                            Resume
                          </AdminButton>
                        ) : (
                          <AdminButton
                            variant="warning"
                            size="sm"
                            onClick={() => openAction(agent, "pause")}
                          >
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </AdminButton>
                        )}
                        {agent.is_active ? (
                          <AdminButton
                            variant="outline"
                            size="sm"
                            onClick={() => openAction(agent, "disable")}
                          >
                            <PowerOff className="h-3.5 w-3.5" />
                            Disable
                          </AdminButton>
                        ) : (
                          <AdminButton
                            variant="secondary"
                            size="sm"
                            onClick={() => openAction(agent, "enable")}
                          >
                            <Power className="h-3.5 w-3.5" />
                            Enable
                          </AdminButton>
                        )}
                        <div className="ml-auto inline-flex items-center gap-1 text-[10px] text-slate-600">
                          <Timer className="h-3 w-3" />
                          Control changes are audited
                        </div>
                      </div>
                    ) : null}
                  </Panel>
                );
              })}
            </div>
          )}
        </>
      ) : null}

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!submitting) setModal(null);
        }}
        title={modal ? ACTION_COPY[modal.action].title : ""}
        description={modal ? ACTION_COPY[modal.action].description : undefined}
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
              variant={modal ? ACTION_COPY[modal.action].variant : "primary"}
              loading={submitting}
              onClick={submitAction}
            >
              {modal ? ACTION_COPY[modal.action].button : "Confirm"}
            </AdminButton>
          </>
        }
      >
        {modal ? (
          <div className="space-y-4">
            {actionError ? <ErrorBanner message={actionError} /> : null}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
              Agent:{" "}
              <span className="font-medium text-slate-100">{modal.agent.name}</span>
              <span className="mx-1.5 text-slate-600">·</span>
              Status:{" "}
              <span className="text-slate-200">{humanize(modal.agent.status)}</span>
            </div>
            {modal.action === "pause" ? (
              <div>
                <label
                  htmlFor="pause-reason"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400"
                >
                  Reason (optional)
                </label>
                <textarea
                  id="pause-reason"
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Why is this agent being paused?"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
                <div className="mt-1 text-right text-[10px] text-slate-600">
                  {reason.length}/500
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

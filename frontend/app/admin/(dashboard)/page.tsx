"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  DollarSign,
  FileText,
  GitBranch,
  RefreshCw,
  Radio,
  Wallet,
} from "lucide-react";

import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Panel,
  ProgressBar,
  StatCard,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import {
  formatCompactNumber,
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  formatUsd,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { DashboardOverview, EventItem } from "@/types/admin";

const RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
];

function BudgetMeter({
  label,
  spent,
  limit,
}: {
  label: string;
  spent: number;
  limit: number;
}) {
  const ratio = limit > 0 ? spent / limit : 0;
  const tone = ratio >= 1 ? "red" : ratio >= 0.8 ? "amber" : "blue";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200">
          {formatUsd(spent)}
          <span className="text-slate-500"> / {formatUsd(limit)}</span>
        </span>
      </div>
      <ProgressBar value={spent} max={limit} tone={tone} />
      <div className="mt-1 text-right text-[10px] text-slate-500">
        {Math.round(Math.max(0, ratio) * 100)}% used
      </div>
    </div>
  );
}

function EventRow({ event }: { event: EventItem }) {
  const severityColor: Record<string, string> = {
    debug: "text-slate-500",
    info: "text-sky-400",
    warning: "text-amber-400",
    error: "text-red-400",
    critical: "text-rose-400",
  };
  return (
    <li className="flex gap-3 border-b border-slate-800/60 py-2.5 last:border-0">
      <span
        className={cn(
          "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current",
          severityColor[event.severity] ?? "text-slate-500"
        )}
      />
      <div className="min-w-0 flex-1">
        <div className="text-xs leading-relaxed text-slate-200">
          {event.message}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
          <span>{humanize(event.kind)}</span>
          <span>·</span>
          <span>{humanize(event.source)}</span>
          <span>·</span>
          <span title={formatDateTime(event.created_at)}>
            {formatRelativeTime(event.created_at)}
          </span>
        </div>
      </div>
    </li>
  );
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState("7d");
  const { data, loading, error, reload } = useAdminData<DashboardOverview>(
    `/dashboard?range=${range}`,
    15000
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Editorial command center"
        description="Live view of the newsroom, agents, budgets, and anything waiting on a human decision."
        actions={
          <>
            <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
              {RANGES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRange(item.key)}
                  className={cn(
                    "rounded px-2.5 py-1.5 text-xs font-medium transition-colors",
                    range === item.key
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <AdminButton variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </AdminButton>
          </>
        }
      />

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading newsroom overview…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Updated {formatRelativeTime(data.generated_at)}
            </span>
            <span>Range: {humanize(data.range.key)}</span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  data.budget.budget_exceeded ? "bg-red-400" : "bg-emerald-400"
                )}
              />
              {data.budget.budget_exceeded
                ? "LLM budget exceeded"
                : "LLM budget available"}
            </span>
          </div>

          {data.stats.articles_pending_approval > 0 ? (
            <Link
              href="/admin/approvals"
              className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5 transition-colors hover:border-amber-400/50 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                <div>
                  <div className="text-sm font-medium text-amber-100">
                    {data.stats.articles_pending_approval} article
                    {data.stats.articles_pending_approval === 1 ? "" : "s"} waiting
                    for approval
                  </div>
                  <div className="mt-0.5 text-xs text-amber-200/70">
                    Nothing publishes automatically. Review sources, claims, and
                    QA before approving.
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-200">
                Open review queue
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : null}

          {data.stats.stories_needing_attention > 0 ? (
            <Link
              href="/admin/workflows"
              className="flex flex-col gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3.5 transition-colors hover:border-red-400/50 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-300" />
                <div>
                  <div className="text-sm font-medium text-red-100">
                    {data.stats.stories_needing_attention} stor
                    {data.stats.stories_needing_attention === 1 ? "y" : "ies"} need
                    attention
                  </div>
                  <div className="mt-0.5 text-xs text-red-200/70">
                    Stuck, failed, or stalled workflows may require a retry or a
                    manual decision.
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-200">
                Inspect workflows
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link href="/admin/approvals" className="block">
              <StatCard
                label="Pending approval"
                value={formatNumber(data.stats.articles_pending_approval)}
                hint={`${data.stats.articles_approved_awaiting_publication} approved awaiting publication`}
                icon={ClipboardCheck}
                tone="amber"
              />
            </Link>
            <Link href="/admin/articles" className="block">
              <StatCard
                label="Published articles"
                value={formatNumber(data.stats.articles_published)}
                hint={`${data.stats.articles_total} total articles · ${data.range_stats.articles_created} created in range`}
                icon={FileText}
                tone="emerald"
              />
            </Link>
            <Link href="/admin/agents" className="block">
              <StatCard
                label="Agent fleet"
                value={`${data.stats.agents_working}/${data.stats.agents_total}`}
                hint={`${data.stats.agents_idle} idle · ${data.stats.agents_paused} paused · ${data.stats.agents_disabled} disabled`}
                icon={Bot}
                tone="violet"
              />
            </Link>
            <Link href="/admin/workflows" className="block">
              <StatCard
                label="Stories in progress"
                value={formatNumber(data.stats.stories_in_progress)}
                hint={`${data.stats.stories_total} total stories · ${data.stats.stories_published} published`}
                icon={GitBranch}
                tone="blue"
              />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="LLM cost in range"
              value={formatUsd(data.range_stats.llm_cost_usd)}
              hint={`${formatNumber(data.range_stats.llm_requests)} requests · ${formatCompactNumber(data.range_stats.llm_tokens)} tokens`}
              icon={DollarSign}
              tone="emerald"
            />
            <StatCard
              label="Agent runs in range"
              value={formatNumber(data.range_stats.agent_runs)}
              hint={`${data.range_stats.agent_runs_completed} completed · ${data.range_stats.agent_runs_failed} failed`}
              icon={Activity}
              tone={data.range_stats.agent_runs_failed > 0 ? "amber" : "blue"}
            />
            <StatCard
              label="Stories discovered"
              value={formatNumber(data.range_stats.stories_discovered)}
              hint={`${data.range_stats.articles_published} articles published in range`}
              icon={Radio}
              tone="blue"
            />
            <StatCard
              label="Ingestion in range"
              value={formatNumber(data.range_stats.ingestion_inserted)}
              hint={`${data.range_stats.ingestion_fetched} fetched · ${data.range_stats.ingestion_errors} errors · ${data.range_stats.ingestion_failed_runs} failed runs`}
              icon={Database}
              tone={data.range_stats.ingestion_failed_runs > 0 ? "amber" : "default"}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel className="xl:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-white">Agent fleet</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Current task and lifetime-of-range usage per agent.
                  </p>
                </div>
                <Link
                  href="/admin/agents"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  Manage
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-slate-800/60">
                {data.agents.length === 0 ? (
                  <div className="p-5">
                    <EmptyState title="No agents configured" />
                  </div>
                ) : (
                  data.agents.map((agent) => (
                    <Link
                      key={agent.id}
                      href={`/admin/agents/${agent.id}`}
                      className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300">
                          <Bot className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-slate-100">
                              {agent.name}
                            </span>
                            <StatusPill status={agent.status} />
                          </div>
                          <div className="mt-0.5 truncate text-xs text-slate-500">
                            {humanize(agent.role)} · {agent.model ?? "no model"}
                          </div>
                          <div className="mt-1 truncate text-xs text-slate-400">
                            {agent.current_task ? (
                              <>
                                Working on{" "}
                                <span className="text-slate-200">
                                  {agent.current_task.task_type}
                                </span>
                                {agent.current_task.story_headline
                                  ? ` — ${truncate(agent.current_task.story_headline, 70)}`
                                  : ""}
                              </>
                            ) : agent.latest_run ? (
                              <>
                                Last run: {humanize(agent.latest_run.status)} ·{" "}
                                {formatRelativeTime(agent.latest_run.finished_at)}
                              </>
                            ) : (
                              "No runs recorded yet"
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 pl-11 text-[11px] text-slate-500 sm:justify-end sm:pl-0 sm:text-right">
                        <div>
                          <div className="font-mono text-slate-300">
                            {formatUsd(agent.cost_usd_30d)}
                          </div>
                          <div>30d cost</div>
                        </div>
                        <div>
                          <div className="font-mono text-slate-300">
                            {formatCompactNumber(agent.tokens_30d)}
                          </div>
                          <div>30d tokens</div>
                        </div>
                        <div>
                          <div
                            className={cn(
                              "font-mono",
                              agent.runs_failed_30d > 0
                                ? "text-amber-300"
                                : "text-slate-300"
                            )}
                          >
                            {agent.runs_failed_30d}
                          </div>
                          <div>30d failures</div>
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </Panel>

            <div className="space-y-6">
              <Panel>
                <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Wallet className="h-4 w-4 text-emerald-400" />
                    LLM budget
                  </h2>
                  <StatusPill
                    status={data.budget.budget_exceeded ? "error" : "healthy"}
                    label={data.budget.budget_exceeded ? "Exceeded" : "Within budget"}
                  />
                </div>
                <div className="space-y-4 px-5 py-4">
                  <BudgetMeter
                    label="Daily spend"
                    spent={data.budget.daily_spent_usd}
                    limit={data.budget.daily_limit_usd}
                  />
                  <BudgetMeter
                    label="Monthly spend"
                    spent={data.budget.monthly_spent_usd}
                    limit={data.budget.monthly_limit_usd}
                  />
                  <div className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 text-xs">
                    <div>
                      <div className="text-slate-500">Daily remaining</div>
                      <div className="mt-0.5 font-mono text-slate-200">
                        {formatUsd(data.budget.daily_remaining_usd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Monthly remaining</div>
                      <div className="mt-0.5 font-mono text-slate-200">
                        {formatUsd(data.budget.monthly_remaining_usd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Provider</div>
                      <div className="mt-0.5 text-slate-200">
                        {humanize(data.budget.provider)} ·{" "}
                        {data.budget.api_key_configured ? (
                          <span className="text-emerald-400">key set</span>
                        ) : (
                          <span className="text-red-400">no key</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Concurrent runs</div>
                      <div className="mt-0.5 font-mono text-slate-200">
                        {data.queue.running_agent_runs} /{" "}
                        {data.queue.max_concurrent_agent_runs}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 text-[11px]">
                    <div className="rounded-md bg-slate-950/50 px-2 py-1.5">
                      <div className="text-slate-500">Retries</div>
                      <div className="font-mono text-slate-200">
                        {data.budget.max_agent_retries}
                      </div>
                    </div>
                    <div className="rounded-md bg-slate-950/50 px-2 py-1.5">
                      <div className="text-slate-500">Sources</div>
                      <div className="font-mono text-slate-200">
                        {data.budget.max_research_sources}
                      </div>
                    </div>
                    <div className="rounded-md bg-slate-950/50 px-2 py-1.5">
                      <div className="text-slate-500">Published/day</div>
                      <div className="font-mono text-slate-200">
                        {data.budget.max_articles_per_day}
                      </div>
                    </div>
                  </div>
                </div>
              </Panel>

              <Panel>
                <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Database className="h-4 w-4 text-sky-400" />
                    Ingestion
                  </h2>
                  <StatusPill status={data.ingestion.last_status ?? "idle"} />
                </div>
                <div className="space-y-3 px-5 py-4">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-500">Runs in range</div>
                      <div className="mt-0.5 font-mono text-lg text-white">
                        {formatNumber(data.ingestion.runs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Inserted / fetched</div>
                      <div className="mt-0.5 font-mono text-lg text-white">
                        {formatNumber(data.ingestion.inserted)}
                        <span className="text-sm text-slate-500">
                          {" "}
                          / {formatNumber(data.ingestion.fetched)}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Item errors</div>
                      <div className="mt-0.5 font-mono text-sm text-amber-300">
                        {formatNumber(data.ingestion.errors)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Failed runs</div>
                      <div className="mt-0.5 font-mono text-sm text-red-300">
                        {formatNumber(data.ingestion.failed_runs)}
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-slate-800 pt-3 text-[11px] text-slate-500">
                    Last run {formatRelativeTime(data.ingestion.last_run_at)}
                  </div>
                  {data.ingestion.recent.length > 0 ? (
                    <ul className="space-y-2">
                      {data.ingestion.recent.slice(0, 4).map((run) => (
                        <li
                          key={run.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-slate-300">
                              {run.source_name ?? "All sources"}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {formatRelativeTime(run.finished_at ?? run.started_at)} ·{" "}
                              {run.inserted_count} new / {run.fetched_count} fetched
                            </div>
                          </div>
                          <StatusPill status={run.status} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </Panel>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel>
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <h2 className="text-sm font-semibold text-white">Recent events</h2>
                <Link
                  href="/admin/logs"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  All events
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="px-5 py-2">
                {data.recent_events.length === 0 ? (
                  <EmptyState
                    title="No events yet"
                    description="System, agent, workflow, and admin activity will appear here."
                  />
                ) : (
                  <ul>
                    {data.recent_events.map((event) => (
                      <EventRow key={`${event.kind}-${event.id}`} event={event} />
                    ))}
                  </ul>
                )}
              </div>
            </Panel>

            <Panel>
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <AlertTriangle className="h-4 w-4 text-red-400" />
                  Errors & warnings
                </h2>
                <Link
                  href="/admin/logs"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  View logs
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="px-5 py-2">
                {data.errors.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    <div className="text-sm text-slate-300">
                      No errors in this range
                    </div>
                    <div className="text-xs text-slate-500">
                      Failed runs and system warnings will show here.
                    </div>
                  </div>
                ) : (
                  <ul>
                    {data.errors.map((event) => (
                      <EventRow key={`${event.kind}-${event.id}`} event={event} />
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-[11px] text-slate-600">
            <div className="inline-flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" />
              Auto-refreshes every 15 seconds
            </div>
            <div>
              Range window: {formatDateTime(data.range.start)} –{" "}
              {formatDateTime(data.range.end)}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Clock,
  DollarSign,
  RefreshCw,
  TrendingUp,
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
  formatDurationMs,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { UsageAnalytics } from "@/types/admin";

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
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>{Math.round(Math.max(0, ratio) * 100)}% used</span>
        <span>Remaining {formatUsd(Math.max(0, limit - spent))}</span>
      </div>
    </div>
  );
}

function SpendChart({ daily }: { daily: UsageAnalytics["daily"] }) {
  const maxCost = Math.max(1e-9, ...daily.map((point) => point.cost_usd));
  const hasSpend = daily.some((point) => point.cost_usd > 0);
  if (daily.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-xs text-slate-500">
        No daily usage data in this range.
      </div>
    );
  }
  return (
    <div>
      <div className="flex h-52 items-end gap-1.5 overflow-x-auto pb-2">
        {daily.map((point) => {
          const height = hasSpend
            ? Math.max(2, (point.cost_usd / maxCost) * 100)
            : 2;
          return (
            <div
              key={point.date}
              className="group flex min-w-[16px] flex-1 flex-col items-center justify-end gap-1"
              title={`${point.date}: ${formatUsd(point.cost_usd)} · ${formatNumber(point.requests)} requests · ${formatCompactNumber(point.input_tokens + point.output_tokens)} tokens`}
            >
              <div className="hidden text-[9px] text-slate-400 group-hover:block">
                {formatUsd(point.cost_usd)}
              </div>
              <div
                className={cn(
                  "w-full max-w-[34px] rounded-t transition-colors",
                  point.cost_usd > 0
                    ? "bg-blue-500 group-hover:bg-blue-400"
                    : "bg-slate-800"
                )}
                style={{ height: `${height}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-500">
        <span>{daily[0]?.date}</span>
        <span>{daily[daily.length - 1]?.date}</span>
      </div>
      {!hasSpend ? (
        <p className="mt-2 text-center text-[11px] text-slate-500">
          No LLM spend recorded in this range.
        </p>
      ) : null}
    </div>
  );
}

export default function UsagePage() {
  const [range, setRange] = useState("7d");
  const { data, loading, error, reload } = useAdminData<UsageAnalytics>(
    `/usage?range=${range}`,
    30000
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Cost control"
        title="Usage & costs"
        description="Token usage, spend, failures, and per-agent/model breakdowns across the selected window."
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
      {loading && !data ? <LoadingState label="Loading usage analytics…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div>
              Range: {humanize(data.range.key)} · {formatDateTime(data.range.start)} –{" "}
              {formatDateTime(data.range.end)}
            </div>
            <div>
              Generated {formatRelativeTime(data.range.end)}
            </div>
          </div>

          {data.budget.budget_exceeded ? (
            <ErrorBanner
              message={`LLM budget exceeded: daily ${formatUsd(data.budget.daily_spent_usd)} / ${formatUsd(data.budget.daily_limit_usd)}, monthly ${formatUsd(data.budget.monthly_spent_usd)} / ${formatUsd(data.budget.monthly_limit_usd)}. New agent runs will be blocked until the budget is raised or reset.`}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total spend in range"
              value={formatUsd(data.totals.cost_usd)}
              hint={`${formatNumber(data.totals.requests)} LLM requests · ${formatNumber(data.totals.failed_requests)} failed`}
              icon={DollarSign}
              tone="emerald"
            />
            <StatCard
              label="Total tokens"
              value={formatCompactNumber(data.totals.total_tokens)}
              hint={`${formatCompactNumber(data.totals.input_tokens)} in · ${formatCompactNumber(data.totals.output_tokens)} out`}
              icon={BarChart3}
              tone="blue"
            />
            <StatCard
              label="Agent runs"
              value={formatNumber(data.totals.agent_runs)}
              hint={`${formatNumber(data.totals.failed_agent_runs)} failed runs`}
              icon={Bot}
              tone={data.totals.failed_agent_runs > 0 ? "amber" : "violet"}
            />
            <StatCard
              label="Failure rate"
              value={formatPercent(data.totals.failure_rate, 1)}
              hint={`Avg request ${formatDurationMs(data.totals.avg_duration_ms)}`}
              icon={Activity}
              tone={data.totals.failure_rate > 0.1 ? "red" : "default"}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel className="p-5 xl:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <TrendingUp className="h-4 w-4 text-blue-400" />
                    Daily spend
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    LLM cost per UTC day in the selected range.
                  </p>
                </div>
                <div className="text-right text-xs">
                  <div className="font-mono text-slate-100">
                    {formatUsd(data.totals.cost_usd)}
                  </div>
                  <div className="text-[10px] text-slate-500">total in range</div>
                </div>
              </div>
              <div className="mt-4">
                <SpendChart daily={data.daily} />
              </div>
            </Panel>

            <Panel className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Budget status</h2>
                <StatusPill
                  status={data.budget.budget_exceeded ? "error" : "healthy"}
                  label={
                    data.budget.budget_exceeded ? "Exceeded" : "Within budget"
                  }
                />
              </div>
              <div className="mt-4 space-y-4">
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
              </div>
              <dl className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Provider</dt>
                  <dd className="text-slate-300">
                    {humanize(data.budget.provider)} ·{" "}
                    {data.budget.api_key_configured ? (
                      <span className="text-emerald-400">API key set</span>
                    ) : (
                      <span className="text-red-400">No API key</span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Concurrent runs</dt>
                  <dd className="font-mono text-slate-300">
                    {data.budget.running_agent_runs} /{" "}
                    {data.budget.max_concurrent_agent_runs}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Failed request cost</dt>
                  <dd className="font-mono text-slate-300">
                    {formatUsd(data.totals.failed_cost_usd)}
                  </dd>
                </div>
              </dl>
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel className="overflow-hidden">
              <div className="border-b border-slate-800 px-4 py-3.5">
                <h2 className="text-sm font-semibold text-white">Usage by agent</h2>
              </div>
              {data.by_agent.length === 0 ? (
                <div className="p-4">
                  <EmptyState title="No agent usage in this range" icon={Bot} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Agent</th>
                        <th className="px-4 py-2.5 text-right font-medium">Requests</th>
                        <th className="px-4 py-2.5 text-right font-medium">Tokens</th>
                        <th className="px-4 py-2.5 text-right font-medium">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {data.by_agent.map((row) => (
                        <tr key={row.agent_name} className="text-slate-300">
                          <td className="px-4 py-2.5 font-medium text-slate-100">
                            {row.agent_name}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {formatNumber(row.requests)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {formatCompactNumber(row.total_tokens)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-emerald-300">
                            {formatUsd(row.cost_usd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel className="overflow-hidden">
              <div className="border-b border-slate-800 px-4 py-3.5">
                <h2 className="text-sm font-semibold text-white">Usage by model</h2>
              </div>
              {data.by_model.length === 0 ? (
                <div className="p-4">
                  <EmptyState title="No model usage in this range" icon={BarChart3} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Model</th>
                        <th className="px-4 py-2.5 text-right font-medium">Requests</th>
                        <th className="px-4 py-2.5 text-right font-medium">In / Out</th>
                        <th className="px-4 py-2.5 text-right font-medium">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {data.by_model.map((row) => (
                        <tr
                          key={`${row.provider}-${row.model}`}
                          className="text-slate-300"
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-mono text-[11px] text-slate-100">
                              {row.model}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {row.provider}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {formatNumber(row.requests)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[11px]">
                            {formatCompactNumber(row.input_tokens)} /{" "}
                            {formatCompactNumber(row.output_tokens)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-emerald-300">
                            {formatUsd(row.cost_usd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <Panel className="overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3.5">
              <h2 className="text-sm font-semibold text-white">Spend by article</h2>
            </div>
            {data.by_article.length === 0 ? (
              <div className="p-4">
                <EmptyState title="No article-linked usage in this range" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Article / story</th>
                      <th className="px-4 py-2.5 text-right font-medium">Requests</th>
                      <th className="px-4 py-2.5 text-right font-medium">Tokens</th>
                      <th className="px-4 py-2.5 text-right font-medium">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data.by_article.map((row, index) => (
                      <tr key={`${row.article_id ?? "story"}-${index}`} className="text-slate-300">
                        <td className="max-w-md px-4 py-2.5">
                          {row.article_id ? (
                            <Link
                              href={`/admin/approvals/${row.article_id}`}
                              className="text-slate-100 hover:text-blue-300"
                            >
                              {row.title}
                            </Link>
                          ) : (
                            <span className="text-slate-100">{row.title}</span>
                          )}
                          {row.story_headline ? (
                            <div className="mt-0.5 truncate text-[10px] text-slate-500">
                              {row.story_headline}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {formatNumber(row.requests)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {formatCompactNumber(row.total_tokens)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-emerald-300">
                          {formatUsd(row.cost_usd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  Failed agent runs
                </h2>
                <span className="font-mono text-xs text-slate-500">
                  {data.failed_runs.length}
                </span>
              </div>
              {data.failed_runs.length === 0 ? (
                <div className="p-4">
                  <EmptyState title="No failed runs in this range" />
                </div>
              ) : (
                <div className="max-h-96 divide-y divide-slate-800/60 overflow-y-auto">
                  {data.failed_runs.map((run) => (
                    <div key={run.id} className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">
                          {run.agent_name ?? "Agent"} · {humanize(run.task_type)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {formatDateTime(run.started_at)}
                        </span>
                      </div>
                      {run.story_headline ? (
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {run.story_headline}
                        </div>
                      ) : null}
                      {run.error_message ? (
                        <div className="mt-1.5 break-words rounded border border-red-500/20 bg-red-500/5 px-2 py-1.5 text-[10px] leading-relaxed text-red-200">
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
                  <Clock className="h-4 w-4 text-slate-400" />
                  Recent LLM requests
                </h2>
              </div>
              {data.recent_requests.length === 0 ? (
                <div className="p-4">
                  <EmptyState title="No LLM requests in this range" />
                </div>
              ) : (
                <div className="max-h-96 overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-800 bg-slate-900 text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">Model / agent</th>
                        <th className="px-4 py-2 font-medium">Story</th>
                        <th className="px-4 py-2 text-right font-medium">Tokens</th>
                        <th className="px-4 py-2 text-right font-medium">Cost</th>
                        <th className="px-4 py-2 text-right font-medium">When</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {data.recent_requests.map((request) => (
                        <tr key={request.id} className="text-slate-300">
                          <td className="whitespace-nowrap px-4 py-2">
                            <div className="font-mono text-[11px] text-slate-100">
                              {request.model}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {request.agent_name ?? "—"} ·{" "}
                              {humanize(request.task_type)}
                            </div>
                          </td>
                          <td className="max-w-[180px] px-4 py-2">
                            <div className="truncate text-[11px]">
                              {request.story_headline
                                ? truncate(request.story_headline, 48)
                                : "—"}
                            </div>
                            <StatusPill status={request.run_status} />
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-[11px]">
                            {formatCompactNumber(
                              request.input_tokens + request.output_tokens
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-[11px] text-emerald-300">
                            {formatUsd(request.cost_usd)}
                          </td>
                          <td
                            className="whitespace-nowrap px-4 py-2 text-right text-[10px] text-slate-500"
                            title={formatDateTime(request.created_at)}
                          >
                            {formatRelativeTime(request.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      ) : null}
    </div>
  );
}

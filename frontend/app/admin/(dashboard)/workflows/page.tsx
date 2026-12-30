"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  GitBranch,
  RefreshCw,
  Search,
  Timer,
} from "lucide-react";

import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import {
  formatAgeHours,
  formatNumber,
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { WorkflowBoard, WorkflowItem } from "@/types/admin";

const STATE_OPTIONS = [
  "discovered",
  "researching",
  "fact_checking",
  "writing",
  "qa_review",
  "pending_approval",
  "needs_revision",
  "approved",
  "on_hold",
  "failed",
  "published",
  "rejected",
  "archived",
];

const COLUMN_ACCENTS: Record<string, string> = {
  discovered: "border-t-slate-500",
  researching: "border-t-sky-500",
  fact_checking: "border-t-violet-500",
  writing: "border-t-indigo-500",
  qa_review: "border-t-cyan-500",
  pending_approval: "border-t-amber-500",
  needs_revision: "border-t-orange-500",
  approved: "border-t-emerald-500",
  on_hold: "border-t-amber-600",
  failed: "border-t-red-500",
  published: "border-t-emerald-600",
  rejected: "border-t-rose-600",
  archived: "border-t-slate-600",
};

function WorkflowCard({ item }: { item: WorkflowItem }) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-slate-900 p-3 transition-colors hover:border-slate-600",
        item.stuck ? "border-red-500/40" : "border-slate-800"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/admin/workflows/${item.story_id}`}
          className="text-xs font-medium leading-snug text-slate-100 hover:text-blue-300"
        >
          {item.headline}
        </Link>
        {item.stuck ? (
          <span title="Stuck workflow" className="shrink-0 text-red-400">
            <AlertTriangle className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
        {item.category ? (
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
            {humanize(item.category)}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1">
          <Timer className="h-3 w-3" />
          {formatAgeHours(item.age_hours)}
        </span>
        <span title={formatRelativeTime(item.updated_at)}>
          · {formatRelativeTime(item.updated_at)}
        </span>
      </div>

      {item.sensitive_topics.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {item.sensitive_topics.map((topic) => (
            <span
              key={topic}
              className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-200"
            >
              {topic}
            </span>
          ))}
        </div>
      ) : null}

      {item.reason ? (
        <p className="mt-2 rounded border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-[10px] leading-relaxed text-slate-400">
          {truncate(item.reason, 140)}
        </p>
      ) : null}

      {item.last_agent_run ? (
        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-500">
          <span className="truncate">
            {item.last_agent_run.agent_name ?? "Agent"} ·{" "}
            {humanize(item.last_agent_run.task_type)}
          </span>
          <StatusPill status={item.last_agent_run.status} />
        </div>
      ) : (
        <div className="mt-2 text-[10px] text-slate-600">No agent run yet</div>
      )}

      {item.last_agent_run?.error_message ? (
        <div className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-red-300">
          {item.last_agent_run.error_message}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[10px]">
        {item.article_id ? (
          <Link
            href={`/admin/approvals/${item.article_id}`}
            className="text-blue-400 hover:text-blue-300"
          >
            {item.article_title
              ? truncate(item.article_title, 44)
              : "Open article"}
          </Link>
        ) : (
          <span className="text-slate-600">No article</span>
        )}
        <Link
          href={`/admin/workflows/${item.story_id}`}
          className="inline-flex shrink-0 items-center gap-0.5 text-slate-400 hover:text-slate-200"
        >
          Detail
          <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}

export default function WorkflowsPage() {
  const [statusInput, setStatusInput] = useState("all");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");

  const params = new URLSearchParams({ status: statusInput, limit_per_column: "25" });
  if (query.trim()) params.set("q", query.trim());
  const { data, loading, error, reload } = useAdminData<WorkflowBoard>(
    `/workflows?${params.toString()}`,
    15000
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pipeline"
        title="Workflows"
        description="Every story across the editorial pipeline, from discovery through publication. Red outlines mark stuck or stalled items."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusInput}
            onChange={(event) => setStatusInput(event.target.value)}
            className="h-9 rounded-md border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          >
            <option value="all">All states</option>
            {STATE_OPTIONS.map((state) => (
              <option key={state} value={state}>
                {humanize(state)}
              </option>
            ))}
          </select>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setQuery(queryInput);
            }}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder="Search stories or articles…"
                className="h-9 w-64 rounded-md border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
            </div>
            <AdminButton type="submit" variant="secondary" size="md">
              Search
            </AdminButton>
            {query ? (
              <AdminButton
                variant="ghost"
                size="md"
                onClick={() => {
                  setQueryInput("");
                  setQuery("");
                }}
              >
                Clear
              </AdminButton>
            ) : null}
          </form>
        </div>
        <div className="text-[11px] text-slate-500">
          Auto-refreshes every 15 seconds
        </div>
      </div>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading workflow board…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Stories in board"
              value={formatNumber(data.total)}
              hint={`Snapshot ${formatRelativeTime(data.generated_at)}`}
              icon={GitBranch}
              tone="blue"
            />
            <StatCard
              label="Stuck workflows"
              value={formatNumber(data.stuck_count)}
              hint={`Active > ${data.stuck_thresholds_hours.active}h · review > ${data.stuck_thresholds_hours.review}h`}
              icon={AlertTriangle}
              tone={data.stuck_count > 0 ? "red" : "emerald"}
            />
            <StatCard
              label="Waiting approval"
              value={formatNumber(data.counts.pending_approval ?? 0)}
              hint="Human approval required before publication"
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Published"
              value={formatNumber(data.counts.published ?? 0)}
              hint={`${formatNumber(data.counts.failed ?? 0)} failed · ${formatNumber(data.counts.on_hold ?? 0)} on hold`}
              icon={GitBranch}
              tone="emerald"
            />
          </div>

          {data.total === 0 ? (
            <EmptyState
              title="No stories match this view"
              description="Try clearing the search query or selecting a different state."
              icon={GitBranch}
            />
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-4">
              {data.columns.map((column) => (
                <div
                  key={column.state}
                  className={cn(
                    "flex w-72 shrink-0 flex-col rounded-xl border border-t-2 bg-slate-900/40",
                    "border-slate-800",
                    COLUMN_ACCENTS[column.state] ?? "border-t-slate-600"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 px-3 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">
                        {humanize(column.state)}
                      </span>
                      <StatusPill status={column.state} dot={false} />
                    </div>
                    <span className="font-mono text-xs text-slate-400">
                      {formatNumber(column.count)}
                    </span>
                  </div>
                  <div className="flex max-h-[65vh] flex-col gap-2 overflow-y-auto px-2.5 pb-3">
                    {column.items.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-800 px-3 py-6 text-center text-[11px] text-slate-600">
                        No stories
                      </div>
                    ) : (
                      column.items.map((item) => (
                        <WorkflowCard key={item.story_id} item={item} />
                      ))
                    )}
                    {column.truncated ? (
                      <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2.5 py-2 text-center text-[10px] text-slate-500">
                        Showing {column.items.length} of {column.count}. Use a
                        state filter or search to narrow the board.
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

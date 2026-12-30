"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ClipboardCheck,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";

import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Panel,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { ApprovalListItem, PaginatedApprovals } from "@/types/admin";

const STATUS_TABS = [
  { key: "pending_approval", label: "Pending approval" },
  { key: "approved", label: "Approved" },
  { key: "published", label: "Published" },
  { key: "needs_revision", label: "Needs revision" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

const PAGE_SIZE = 25;

function ApprovalCard({ item }: { item: ApprovalListItem }) {
  return (
    <Panel className="p-4 transition-colors hover:border-slate-700">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/approvals/${item.article_id}`}
              className="text-base font-semibold leading-snug text-white hover:text-blue-300"
            >
              {item.title}
            </Link>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StatusPill status={item.current_state} />
            {item.article_status && item.article_status !== item.current_state ? (
              <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Article: {humanize(item.article_status)}
              </span>
            ) : null}
            {item.fact_check_decision ? (
              <StatusPill
                status={item.fact_check_decision}
                label={`Fact check: ${humanize(item.fact_check_decision)}`}
                dot={false}
              />
            ) : null}
            {item.fact_check_risk ? (
              <StatusPill
                status={item.fact_check_risk}
                label={`Risk: ${humanize(item.fact_check_risk)}`}
                dot={false}
              />
            ) : null}
            {item.qa_decision ? (
              <StatusPill
                status={item.qa_decision}
                label={`QA: ${humanize(item.qa_decision)}${item.qa_score !== null ? ` (${item.qa_score})` : ""}`}
                dot={false}
              />
            ) : null}
            {item.priority !== null ? (
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Priority {item.priority}
              </span>
            ) : null}
          </div>

          {item.sensitive_topics.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              {item.sensitive_topics.map((topic) => (
                <span
                  key={topic}
                  className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
                >
                  {humanize(topic)}
                </span>
              ))}
            </div>
          ) : null}

          {item.summary ? (
            <p className="mt-2 max-w-4xl text-xs leading-relaxed text-slate-400">
              {truncate(item.summary, 260)}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            {item.category ? (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                {humanize(item.category)}
              </span>
            ) : null}
            <span>Updated {formatRelativeTime(item.updated_at)}</span>
            {item.published_at ? (
              <span>Published {formatDateTime(item.published_at)}</span>
            ) : null}
            {item.headline && item.headline !== item.title ? (
              <span className="truncate">Story: {truncate(item.headline, 80)}</span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-col md:items-stretch">
          <Link
            href={`/admin/approvals/${item.article_id}`}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border px-3.5 text-sm font-medium transition-colors",
              item.current_state === "pending_approval"
                ? "border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25"
                : "border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
            )}
          >
            {item.current_state === "pending_approval" ? "Review" : "Open"}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          {item.story_id ? (
            <Link
              href={`/admin/workflows/${item.story_id}`}
              className="inline-flex h-8 items-center justify-center rounded-md border border-slate-800 px-3 text-xs text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
            >
              Workflow
            </Link>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

export default function ApprovalsPage() {
  const [status, setStatus] = useState("pending_approval");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);

  const params = new URLSearchParams({
    status,
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (query.trim()) params.set("q", query.trim());
  const { data, loading, error, reload } = useAdminData<PaginatedApprovals>(
    `/approvals?${params.toString()}`,
    15000
  );

  const items = data?.items ?? [];
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Review queue"
        title="Approvals"
        description="Human review is mandatory before publication. Inspect evidence, fact-checks, QA, and edit the draft before approving."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatus(tab.key);
                setOffset(0);
              }}
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                status === tab.key
                  ? "border-blue-500/40 bg-blue-600/20 text-blue-200"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          className="flex w-full max-w-md items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(queryInput);
            setOffset(0);
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder="Search title, summary, category…"
              className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>
          <AdminButton type="submit" variant="secondary" size="md">
            Search
          </AdminButton>
          {query ? (
            <AdminButton
              type="button"
              variant="ghost"
              size="md"
              onClick={() => {
                setQueryInput("");
                setQuery("");
                setOffset(0);
              }}
            >
              Clear
            </AdminButton>
          ) : null}
        </form>
      </div>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading approval queue…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
            <div>
              {formatNumber(data.total)} article
              {data.total === 1 ? "" : "s"}
              {query ? ` matching “${query}”` : ""}
              {status !== "all" ? ` in ${humanize(status).toLowerCase()}` : ""}
            </div>
            <div>
              Page {page} of {totalPages}
            </div>
          </div>

          {items.length === 0 ? (
            <EmptyState
              title={
                status === "pending_approval"
                  ? "Nothing waiting for approval"
                  : "No articles in this view"
              }
              description={
                status === "pending_approval"
                  ? "New drafts will appear here once the editorial pipeline finishes and requests human approval."
                  : "Try another status tab or clear the search query."
              }
              icon={ClipboardCheck}
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <ApprovalCard key={item.article_id} item={item} />
              ))}
            </div>
          )}

          {data.total > PAGE_SIZE ? (
            <div className="flex items-center justify-between border-t border-slate-800 pt-4">
              <AdminButton
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Previous
              </AdminButton>
              <div className="text-xs text-slate-500">
                Showing {offset + 1}–{Math.min(offset + items.length, data.total)} of{" "}
                {formatNumber(data.total)}
              </div>
              <AdminButton
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= data.total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </AdminButton>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600">
        <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {data?.auto_publish_after_approval
            ? "Auto-publish after approval is enabled: approving a pending article immediately publishes it to the public site."
            : "Approving marks an article ready for publication; publishing is a separate explicit action. Neither happens automatically."}
        </span>
      </div>
    </div>
  );
}

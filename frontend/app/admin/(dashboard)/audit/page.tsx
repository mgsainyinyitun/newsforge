"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Filter,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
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
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  humanize,
} from "@/lib/admin-format";
import type { AuditLogItem, AuditLogResponse } from "@/types/admin";

const PAGE_SIZE = 50;

interface AuditFilters {
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
}

const EMPTY_FILTERS: AuditFilters = {
  actor: "",
  action: "",
  entity_type: "",
  entity_id: "",
};

function entityLink(item: AuditLogItem): string | null {
  if (!item.entity_id) return null;
  if (item.entity_type === "article") return `/admin/approvals/${item.entity_id}`;
  if (item.entity_type === "story") return `/admin/workflows/${item.entity_id}`;
  if (item.entity_type === "agent") return `/admin/agents/${item.entity_id}`;
  if (item.entity_type === "scheduled_job") return "/admin/jobs";
  if (
    item.entity_type === "settings" ||
    item.entity_type === "llm_model_config" ||
    item.entity_type === "agent_prompt"
  ) {
    return "/admin/settings";
  }
  return null;
}

const INPUT_CLASS =
  "h-9 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25";

export default function AuditPage() {
  const { permissions } = useAdminAuth();
  const canManage = permissions.can_manage_settings;
  const [draft, setDraft] = useState<AuditFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AuditFilters>(EMPTY_FILTERS);
  const [offset, setOffset] = useState(0);

  const params = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (filters.actor.trim()) params.set("actor", filters.actor.trim());
  if (filters.action.trim()) params.set("action", filters.action.trim());
  if (filters.entity_type.trim())
    params.set("entity_type", filters.entity_type.trim());
  if (filters.entity_id.trim()) params.set("entity_id", filters.entity_id.trim());

  const { data, loading, error, reload } = useAdminData<AuditLogResponse>(
    canManage ? `/audit-logs?${params.toString()}` : null
  );

  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Security"
          title="Audit logs"
          description="Immutable record of administrative and editorial actions."
        />
        <Notice tone="warning" title="Administrator access required">
          Audit logs are visible to administrators only.
        </Notice>
      </div>
    );
  }

  const items = data?.items ?? [];
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const hasFilters = Object.values(filters).some((value) => value.trim() !== "");

  function applyFilters() {
    setFilters(draft);
    setOffset(0);
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setOffset(0);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security"
        title="Audit logs"
        description="Every privileged action—agent controls, approvals, article edits, settings changes, logins—is recorded here."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      <Panel className="p-4">
        <form
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilters();
          }}
        >
          <div>
            <label
              htmlFor="audit-actor"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500"
            >
              Actor (contains)
            </label>
            <input
              id="audit-actor"
              type="text"
              value={draft.actor}
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, actor: event.target.value }))
              }
              placeholder="email@example.com"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label
              htmlFor="audit-action"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500"
            >
              Action (contains)
            </label>
            <input
              id="audit-action"
              type="text"
              value={draft.action}
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, action: event.target.value }))
              }
              placeholder="article.edited"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label
              htmlFor="audit-entity-type"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500"
            >
              Entity type
            </label>
            <input
              id="audit-entity-type"
              type="text"
              value={draft.entity_type}
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  entity_type: event.target.value,
                }))
              }
              placeholder="article, agent, settings…"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label
              htmlFor="audit-entity-id"
              className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500"
            >
              Entity ID
            </label>
            <input
              id="audit-entity-id"
              type="text"
              value={draft.entity_id}
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  entity_id: event.target.value,
                }))
              }
              placeholder="Exact entity ID"
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex items-end gap-2 md:col-span-2 xl:col-span-4">
            <AdminButton type="submit" size="md">
              <Search className="h-3.5 w-3.5" />
              Apply filters
            </AdminButton>
            {hasFilters || Object.values(draft).some((value) => value.trim() !== "") ? (
              <AdminButton
                type="button"
                variant="ghost"
                size="md"
                onClick={clearFilters}
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </AdminButton>
            ) : null}
            <div className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Filter className="h-3 w-3" />
              {hasFilters ? "Filters applied" : "No filters applied"}
            </div>
          </div>
        </form>
      </Panel>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading audit logs…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="inline-flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              {formatNumber(data.total)} audit entr
              {data.total === 1 ? "y" : "ies"}
            </div>
            <div>
              Page {page} of {totalPages}
            </div>
          </div>

          {items.length === 0 ? (
            <EmptyState
              title="No audit entries match"
              description="Try clearing or widening the filters."
              icon={ShieldCheck}
            />
          ) : (
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-slate-800/60">
                {items.map((item) => {
                  const link = entityLink(item);
                  const details = item.details ?? {};
                  return (
                    <li key={item.id} className="px-4 py-3">
                      <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.5 font-mono text-[11px] text-blue-200">
                              {item.action}
                            </span>
                            <span className="text-xs text-slate-300">
                              {item.actor_id ?? "system"}
                            </span>
                            <StatusPill
                              status={item.actor_type}
                              dot={false}
                              label={humanize(item.actor_type)}
                            />
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>
                              {humanize(item.entity_type)}
                              {item.entity_id ? `: ${item.entity_id}` : ""}
                            </span>
                            {link ? (
                              <Link
                                href={link}
                                className="text-blue-400 hover:text-blue-300"
                              >
                                Open entity
                              </Link>
                            ) : null}
                          </div>
                          {Object.keys(details).length > 0 ? (
                            <details className="mt-2 text-[10px] text-slate-500">
                              <summary className="cursor-pointer select-none hover:text-slate-300">
                                Details
                              </summary>
                              <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-slate-950/60 p-2.5 font-mono leading-relaxed text-slate-400">
                                {JSON.stringify(details, null, 2)}
                              </pre>
                            </details>
                          ) : null}
                        </div>
                        <div
                          className="shrink-0 text-[10px] text-slate-500 lg:text-right"
                          title={formatDateTime(item.created_at)}
                        >
                          <div>{formatRelativeTime(item.created_at)}</div>
                          <div className="mt-0.5 text-slate-600">
                            {formatDateTime(item.created_at)}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Panel>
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
    </div>
  );
}

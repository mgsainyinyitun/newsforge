"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  FlaskConical,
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
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import type { ResearchItem, ResearchListResponse } from "@/types/admin";

function BulletList({
  items,
  emptyLabel = "None recorded",
  tone = "default",
}: {
  items: unknown[] | undefined;
  emptyLabel?: string;
  tone?: "default" | "warning" | "danger";
}) {
  const values = (items ?? []).map((item) =>
    typeof item === "string" ? item : JSON.stringify(item)
  );
  if (values.length === 0) {
    return <p className="text-[11px] text-slate-500">{emptyLabel}</p>;
  }
  const marker =
    tone === "danger"
      ? "text-red-400"
      : tone === "warning"
        ? "text-amber-400"
        : "text-slate-500";
  return (
    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
      {values.map((value, index) => (
        <li key={index} className="flex gap-2">
          <span className={`mt-0.5 shrink-0 ${marker}`}>•</span>
          <span className="min-w-0 break-words">{value}</span>
        </li>
      ))}
    </ul>
  );
}

function ResearchCard({ item }: { item: ResearchItem }) {
  const findings = item.research?.findings;
  const factCheck = item.fact_check;
  return (
    <Panel className="p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={item.status} />
            {item.category ? (
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                {humanize(item.category)}
              </span>
            ) : null}
            {factCheck ? (
              <>
                <StatusPill
                  status={factCheck.decision}
                  label={`Fact check: ${humanize(factCheck.decision)}`}
                  dot={false}
                />
                {factCheck.risk_level ? (
                  <StatusPill
                    status={factCheck.risk_level}
                    label={`Risk: ${humanize(factCheck.risk_level)}`}
                    dot={false}
                  />
                ) : null}
              </>
            ) : null}
          </div>
          <h2 className="mt-2 text-base font-semibold leading-snug text-white">
            {item.headline}
          </h2>
          {item.research?.findings.topic ? (
            <div className="mt-1 text-xs text-slate-400">
              Topic: {item.research.findings.topic}
            </div>
          ) : null}
          {item.description ? (
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-400">
              {truncate(item.description, 220)}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span>Updated {formatRelativeTime(item.updated_at)}</span>
            <span>Discovered {formatRelativeTime(item.discovered_at)}</span>
            {item.article_title ? (
              <span>Article: {truncate(item.article_title, 70)}</span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-center">
            <div className="font-mono text-sm text-slate-100">
              {item.research?.confidence_score !== null &&
              item.research?.confidence_score !== undefined
                ? item.research.confidence_score.toFixed(2)
                : "—"}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-slate-500">
              Confidence
            </div>
          </div>
          {item.article_id ? (
            <Link
              href={`/admin/approvals/${item.article_id}`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-100 hover:bg-slate-700"
            >
              Article
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
          <Link
            href={`/admin/workflows/${item.story_id}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            Workflow
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 text-xs sm:grid-cols-4">
        <div>
          <div className="text-slate-500">Sources</div>
          <div className="mt-0.5 font-mono text-sm text-slate-100">
            {item.sources_count}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Claims</div>
          <div className="mt-0.5 font-mono text-sm text-slate-100">
            {item.claims_count}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Evidence items</div>
          <div className="mt-0.5 font-mono text-sm text-slate-100">
            {item.evidence_count}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Article status</div>
          <div className="mt-0.5 text-slate-300">
            {item.article_status ? humanize(item.article_status) : "No article"}
          </div>
        </div>
      </div>

      {findings ? (
        <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
          {findings.summary ? (
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Research summary
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {findings.summary}
              </p>
            </div>
          ) : null}
          {findings.recommended_angle ? (
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Recommended angle
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {findings.recommended_angle}
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Key facts
              </div>
              <BulletList items={findings.key_facts} emptyLabel="No key facts recorded." />
            </div>
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Unverified claims
              </div>
              <BulletList
                items={findings.unverified_claims}
                emptyLabel="None recorded."
                tone="warning"
              />
            </div>
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Missing information
              </div>
              <BulletList
                items={findings.missing_information}
                emptyLabel="None recorded."
                tone="warning"
              />
            </div>
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Contradictions
              </div>
              <BulletList
                items={findings.contradictions}
                emptyLabel="None recorded."
                tone="danger"
              />
            </div>
          </div>

          <details className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none text-slate-400 hover:text-slate-200">
              Validation & raw findings
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-300">
              {JSON.stringify(
                {
                  validation: findings.validation,
                  findings,
                },
                null,
                2
              )}
            </pre>
          </details>
        </div>
      ) : (
        <div className="mt-4 rounded-lg border border-dashed border-slate-700 px-4 py-4 text-center text-xs text-slate-500">
          No research report generated for this story yet.
        </div>
      )}

      {factCheck && factCheck.report ? (
        <details className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs">
          <summary className="flex cursor-pointer select-none items-center gap-2 text-amber-200 hover:text-amber-100">
            <ShieldAlert className="h-3.5 w-3.5" />
            Fact-check report · {humanize(factCheck.decision)}
            {factCheck.created_at ? (
              <span className="text-[10px] font-normal text-slate-500">
                ({formatDateTime(factCheck.created_at)})
              </span>
            ) : null}
          </summary>
          <div className="mt-3 space-y-3">
            {factCheck.report.verified_claims &&
            factCheck.report.verified_claims.length > 0 ? (
              <div>
                <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  Verified claims
                </div>
                <div className="space-y-2">
                  {factCheck.report.verified_claims.map((claim, index) => (
                    <div
                      key={index}
                      className="rounded border border-slate-800 bg-slate-900/60 p-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill
                          status={claim.status}
                          label={humanize(claim.status)}
                        />
                        <span className="text-slate-200">{claim.claim}</span>
                      </div>
                      {claim.evidence_excerpt ? (
                        <p className="mt-1.5 italic text-slate-400">
                          “{claim.evidence_excerpt}”
                        </p>
                      ) : null}
                      {claim.evidence_url ? (
                        <a
                          href={claim.evidence_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 block break-all text-[10px] text-blue-400 hover:underline"
                        >
                          {claim.evidence_url}
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  Unsupported claims
                </div>
                <BulletList
                  items={factCheck.report.unsupported_claims}
                  emptyLabel="None recorded."
                  tone="warning"
                />
              </div>
              <div>
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  Recommendations
                </div>
                <BulletList
                  items={factCheck.report.recommendations}
                  emptyLabel="None recorded."
                />
              </div>
            </div>
          </div>
        </details>
      ) : null}
    </Panel>
  );
}

export default function ResearchPage() {
  const { data, loading, error, reload } = useAdminData<ResearchListResponse>(
    "/research?limit=30",
    20000
  );
  const [search, setSearch] = useState("");

  const items = useMemo(() => {
    const all = data?.items ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((item) =>
      [
        item.headline,
        item.description,
        item.research?.findings.topic,
        item.research?.findings.summary,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    );
  }, [data, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence"
        title="Research feed"
        description="Research reports and fact-check outcomes for stories moving through the editorial pipeline."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter research by story, topic, or summary…"
            className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
        </div>
        {data ? (
          <div className="text-[11px] text-slate-500">
            {items.length} of {data.items.length} research item
            {data.items.length === 1 ? "" : "s"} · updated{" "}
            {formatRelativeTime(data.generated_at)}
          </div>
        ) : null}
      </div>

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading research feed…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}
          {items.length === 0 ? (
            <EmptyState
              title={
                data.items.length === 0
                  ? "No research reports yet"
                  : "No research matches your filter"
              }
              description="Research reports appear once the research agent completes work for a story."
              icon={FlaskConical}
            />
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <ResearchCard key={item.story_id} item={item} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

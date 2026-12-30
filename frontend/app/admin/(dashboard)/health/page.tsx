"use client";

import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  HardDrive,
  RefreshCw,
  Server,
  Sparkles,
  XCircle,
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
  formatDateTime,
  formatDurationMs,
  formatNumber,
  formatRelativeTime,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { SystemHealth, SystemHealthComponent } from "@/types/admin";

const COMPONENT_ICONS: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  database: Database,
  redis: Server,
  celery_worker: Cpu,
  celery_beat: CalendarClock,
  deepseek: Sparkles,
  llm: Sparkles,
  storage: HardDrive,
  frontend: Globe,
};

function ComponentCard({ component }: { component: SystemHealthComponent }) {
  const Icon = COMPONENT_ICONS[component.key] ?? Activity;
  const usedPercent =
    typeof component.details.used_percent === "number"
      ? component.details.used_percent
      : null;
  const remainingDetails = Object.entries(component.details).filter(
    ([key]) => key !== "used_percent"
  );
  return (
    <Panel
      className={cn(
        "flex flex-col p-4",
        component.status === "error"
          ? "border-red-500/30"
          : component.status === "warning"
            ? "border-amber-500/30"
            : "border-slate-800"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
              component.status === "healthy"
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                : component.status === "warning"
                  ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
                  : "border-red-500/25 bg-red-500/10 text-red-300"
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">{component.name}</h2>
            <div className="mt-0.5 font-mono text-[10px] text-slate-600">
              {component.key}
            </div>
          </div>
        </div>
        <StatusPill status={component.status} />
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-300">
        {component.message}
      </p>

      {usedPercent !== null ? (
        <div className="mt-3">
          <ProgressBar
            value={usedPercent}
            max={100}
            tone={
              component.status === "error"
                ? "red"
                : component.status === "warning"
                  ? "amber"
                  : "emerald"
            }
          />
          <div className="mt-1 text-right text-[10px] text-slate-500">
            {usedPercent}% used
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
        {component.latency_ms !== null ? (
          <span>Check latency {formatDurationMs(component.latency_ms)}</span>
        ) : null}
        <span title={formatDateTime(component.checked_at)}>
          Checked {formatRelativeTime(component.checked_at)}
        </span>
      </div>

      {remainingDetails.length > 0 ? (
        <details className="mt-2 text-[10px] text-slate-500">
          <summary className="cursor-pointer select-none hover:text-slate-300">
            Component details
          </summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-slate-950/60 p-2 font-mono leading-relaxed text-slate-400">
            {JSON.stringify(Object.fromEntries(remainingDetails), null, 2)}
          </pre>
        </details>
      ) : null}
    </Panel>
  );
}

export default function HealthPage() {
  const { data, loading, error, reload } = useAdminData<SystemHealth>(
    "/health",
    15000
  );

  const components = data?.components ?? [];
  const counts = components.reduce(
    (acc, component) => {
      if (component.status === "healthy") acc.healthy += 1;
      else if (component.status === "warning") acc.warning += 1;
      else acc.error += 1;
      return acc;
    },
    { healthy: 0, warning: 0, error: 0 }
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reliability"
        title="System health"
        description="Live readiness checks for databases, queues, scheduler beat, LLM provider, storage, and the public frontend."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Run checks
          </AdminButton>
        }
      />

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Running health checks…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <Panel
            className={cn(
              "p-5",
              data.status === "healthy"
                ? "border-emerald-500/30 bg-emerald-500/5"
                : data.status === "degraded"
                  ? "border-amber-500/30 bg-amber-500/5"
                  : "border-red-500/30 bg-red-500/5"
            )}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                {data.status === "healthy" ? (
                  <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-400" />
                ) : data.status === "degraded" ? (
                  <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-400" />
                ) : (
                  <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-400" />
                )}
                <div>
                  <div className="text-lg font-semibold text-white">
                    {data.status === "healthy"
                      ? "All systems operational"
                      : data.status === "degraded"
                        ? "System is degraded"
                        : "System is unhealthy"}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {data.status === "healthy"
                      ? "Every health check is passing."
                      : data.status === "degraded"
                        ? "Some non-critical checks are warning. Review the component cards below."
                        : "One or more critical components are failing. Investigate immediately."}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>Environment: {data.environment}</span>
                    <span>Checked {formatDateTime(data.checked_at)}</span>
                  </div>
                </div>
              </div>
              <StatusPill status={data.status} />
            </div>
          </Panel>

          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Healthy components"
              value={formatNumber(counts.healthy)}
              hint={`${components.length} total components monitored`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard
              label="Warnings"
              value={formatNumber(counts.warning)}
              hint="Degraded but not necessarily blocking"
              icon={AlertTriangle}
              tone={counts.warning > 0 ? "amber" : "default"}
            />
            <StatCard
              label="Errors"
              value={formatNumber(counts.error)}
              hint="Critical failures requiring attention"
              icon={XCircle}
              tone={counts.error > 0 ? "red" : "default"}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <div>Component checks</div>
            <div>Auto-refreshes every 15 seconds</div>
          </div>

          {components.length === 0 ? (
            <EmptyState
              title="No health checks returned"
              description="The health endpoint returned no components."
              icon={Activity}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {components.map((component) => (
                <ComponentCard key={component.key} component={component} />
              ))}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
            <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Common warnings: a missing Celery Beat heartbeat means scheduled jobs
              are not firing; a DeepSeek warning means API key is configured but
              recent agent runs failed. Check the Scheduler and Logs pages for
              details.
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

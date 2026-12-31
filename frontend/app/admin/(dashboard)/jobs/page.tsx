"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Play,
  Power,
  PowerOff,
  RefreshCw,
  ScrollText,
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
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  humanize,
} from "@/lib/admin-format";
import type { JobsResponse, ScheduledJob } from "@/types/admin";

export default function JobsPage() {
  const { data, loading, error, reload } = useAdminData<JobsResponse>(
    "/jobs",
    15000
  );
  const { permissions, csrfToken } = useAdminAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editJob, setEditJob] = useState<ScheduledJob | null>(null);
  const [enabledDraft, setEnabledDraft] = useState(true);
  const [intervalDraft, setIntervalDraft] = useState("30");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [runJob, setRunJob] = useState<ScheduledJob | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [togglingJob, setTogglingJob] = useState<string | null>(null);

  const canManage = permissions.can_manage_settings;
  const jobs = data?.jobs ?? [];
  const enabledCount = jobs.filter((job) => job.enabled).length;

  function openEdit(job: ScheduledJob) {
    setEditJob(job);
    setEnabledDraft(job.enabled);
    setIntervalDraft(String(job.interval_minutes));
    setEditError(null);
  }

  async function saveEdit() {
    if (!editJob || savingEdit) return;
    const interval = Number(intervalDraft);
    if (!Number.isInteger(interval) || interval < 1 || interval > 1440) {
      setEditError("Interval must be a whole number between 1 and 1440 minutes.");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      await adminApi(`/jobs/${editJob.job_name}`, {
        method: "PUT",
        csrfToken: csrfToken ?? undefined,
        body: { enabled: enabledDraft, interval_minutes: interval },
      });
      setNotice(
        `Scheduled job ${editJob.job_name} updated: ${enabledDraft ? "enabled" : "disabled"}, every ${interval} minute${interval === 1 ? "" : "s"}.`
      );
      setEditJob(null);
      reload();
    } catch (err) {
      setEditError(
        err instanceof AdminApiError ? err.detail : "Unable to update scheduled job."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function toggleJob(job: ScheduledJob) {
    if (togglingJob) return;
    setTogglingJob(job.job_name);
    setActionError(null);
    setNotice(null);
    try {
      await adminApi(`/jobs/${job.job_name}`, {
        method: "PUT",
        csrfToken: csrfToken ?? undefined,
        body: { enabled: !job.enabled },
      });
      setNotice(
        `Scheduled job ${job.job_name} ${job.enabled ? "disabled" : "enabled"}.`
      );
      reload();
    } catch (err) {
      setActionError(
        err instanceof AdminApiError ? err.detail : "Unable to update job."
      );
    } finally {
      setTogglingJob(null);
    }
  }

  async function submitRun() {
    if (!runJob || running) return;
    setRunning(true);
    setRunError(null);
    try {
      const result = await adminApi<{ task_id?: string; job_name?: string }>(
        `/jobs/${runJob.job_name}/run`,
        { method: "POST", csrfToken: csrfToken ?? undefined }
      );
      setNotice(
        `Job ${runJob.job_name} queued for immediate execution${result.task_id ? ` (task ${result.task_id})` : ""}.`
      );
      setRunJob(null);
      reload();
    } catch (err) {
      setRunError(
        err instanceof AdminApiError ? err.detail : "Unable to run job now."
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Automation"
        title="Scheduler"
        description="Manage Celery Beat scheduled jobs, adjust intervals, toggle execution, and trigger manual runs."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        }
      />

      {notice ? (
        <Notice tone="success" title="Scheduler updated">
          {notice}
        </Notice>
      ) : null}
      {actionError ? <ErrorBanner message={actionError} /> : null}
      {!canManage ? (
        <Notice tone="info">
          Read-only scheduler view. Administrator access is required to edit,
          toggle, or run scheduled jobs.
        </Notice>
      ) : null}

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading scheduler…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          {!data.beat.running ? (
            <Notice tone="warning" title="Celery Beat heartbeat is missing">
              The scheduler beat process does not appear to be running, so
              enabled jobs will not fire automatically. Heartbeat last seen:{" "}
              {data.beat.heartbeat
                ? formatDateTime(data.beat.heartbeat)
                : "never"}
              . Start the beat service when you are ready for automation to run.
            </Notice>
          ) : (
            <Notice tone="success" title="Scheduler beat is alive">
              Heartbeat last seen {formatRelativeTime(data.beat.heartbeat)} (
              {formatDateTime(data.beat.heartbeat)}).
            </Notice>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Scheduled jobs"
              value={formatNumber(jobs.length)}
              hint={`${enabledCount} enabled · ${jobs.length - enabledCount} disabled`}
              icon={CalendarClock}
              tone="blue"
            />
            <StatCard
              label="Beat heartbeat"
              value={data.beat.running ? "Active" : "Missing"}
              hint={
                data.beat.heartbeat
                  ? formatRelativeTime(data.beat.heartbeat)
                  : "Beat has not reported yet"
              }
              icon={data.beat.running ? CheckCircle2 : AlertTriangle}
              tone={data.beat.running ? "emerald" : "red"}
            />
            <StatCard
              label="Recent executions"
              value={formatNumber(data.executions.length)}
              hint="Latest scheduler events shown below"
              icon={ScrollText}
              tone="violet"
            />
            <StatCard
              label="Snapshot"
              value={formatRelativeTime(data.generated_at)}
              hint="Auto-refreshes every 15 seconds"
              icon={RefreshCw}
              tone="default"
            />
          </div>

          <div className="space-y-3">
            {jobs.length === 0 ? (
              <EmptyState
                title="No scheduled jobs configured"
                description="Default jobs are seeded by the bootstrap process."
                icon={CalendarClock}
              />
            ) : (
              jobs.map((job) => (
                <Panel key={job.id} className="p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-mono text-sm font-semibold text-white">
                          {job.job_name}
                        </h2>
                        <StatusPill
                          status={job.enabled ? "completed" : "disabled"}
                          label={job.enabled ? "Enabled" : "Disabled"}
                        />
                        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/50 px-2 py-0.5 text-[11px] text-zinc-300">
                          <CalendarClock className="h-3 w-3" />
                          Every {job.interval_minutes} min
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-zinc-400">
                        {job.description ?? "No description."}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-400">
                        {job.task_name}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                        <span>
                          Last run:{" "}
                          <span className="text-zinc-300">
                            {job.last_run_at
                              ? formatRelativeTime(job.last_run_at)
                              : "never"}
                          </span>
                          {job.last_run_at ? (
                            <span title={formatDateTime(job.last_run_at)}>
                              {" "}
                              ({formatDateTime(job.last_run_at)})
                            </span>
                          ) : null}
                        </span>
                        {job.last_status ? (
                          <span className="inline-flex items-center gap-1.5">
                            Status: <StatusPill status={job.last_status} />
                          </span>
                        ) : null}
                        {job.next_run_at ? (
                          <span>
                            Next run:{" "}
                            <span className="text-zinc-300">
                              {formatRelativeTime(job.next_run_at)}
                            </span>
                          </span>
                        ) : null}
                        {job.last_task_id ? (
                          <span className="font-mono text-[10px] text-zinc-400">
                            Task: {job.last_task_id}
                          </span>
                        ) : null}
                      </div>

                      {job.last_error ? (
                        <div className="mt-2 flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-red-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span className="break-words">{job.last_error}</span>
                        </div>
                      ) : null}
                    </div>

                    {canManage ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
                        <AdminButton
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setRunError(null);
                            setRunJob(job);
                          }}
                        >
                          <Play className="h-3.5 w-3.5" />
                          Run now
                        </AdminButton>
                        <AdminButton
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(job)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit schedule
                        </AdminButton>
                        <AdminButton
                          variant={job.enabled ? "outline" : "success"}
                          size="sm"
                          loading={togglingJob === job.job_name}
                          disabled={
                            togglingJob !== null && togglingJob !== job.job_name
                          }
                          onClick={() => void toggleJob(job)}
                        >
                          {job.enabled ? (
                            <>
                              <PowerOff className="h-3.5 w-3.5" />
                              Disable
                            </>
                          ) : (
                            <>
                              <Power className="h-3.5 w-3.5" />
                              Enable
                            </>
                          )}
                        </AdminButton>
                      </div>
                    ) : null}
                  </div>
                </Panel>
              ))
            )}
          </div>

          <Panel className="overflow-hidden">
            <div className="border-b border-zinc-800 px-4 py-3.5">
              <h2 className="text-sm font-semibold text-white">
                Job runs &amp; scheduler events
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Queue, completion, skip reason, selected stories and fetched-item summaries, newest first.
              </p>
            </div>
            {data.executions.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No scheduler events yet"
                  description="Job ticks, outcomes, skip reasons, selected stories, fetched items, and failures will appear here."
                  icon={ScrollText}
                />
              </div>
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {data.executions.map((execution) => (
                  <li key={execution.id} className="px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={execution.severity} />
                      <span className="font-medium text-zinc-200">
                        {humanize(execution.event_type)}
                      </span>
                      <span
                        className="ml-auto text-[10px] text-zinc-500"
                        title={formatDateTime(execution.created_at)}
                      >
                        {formatRelativeTime(execution.created_at)}
                      </span>
                    </div>
                    <div className="mt-1 leading-relaxed text-zinc-300">
                      {execution.message}
                    </div>
                    {Object.keys(execution.details).length > 0 ? (
                      <details className="mt-1.5 text-[10px] text-zinc-500">
                        <summary className="cursor-pointer select-none hover:text-zinc-300">
                          Details
                        </summary>
                        <pre className="mt-1 overflow-x-auto rounded border border-zinc-800 bg-zinc-950/60 p-2 font-mono leading-relaxed text-zinc-400">
                          {JSON.stringify(execution.details, null, 2)}
                        </pre>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      ) : null}

      <Modal
        open={editJob !== null}
        onClose={() => {
          if (!savingEdit) setEditJob(null);
        }}
        title={editJob ? `Edit ${editJob.job_name}` : "Edit job"}
        description="Changes take effect on the next Celery Beat schedule tick. Jobs still require the beat process to be running."
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setEditJob(null)}
              disabled={savingEdit}
            >
              Cancel
            </AdminButton>
            <AdminButton loading={savingEdit} onClick={saveEdit}>
              Save schedule
            </AdminButton>
          </>
        }
      >
        {editJob ? (
          <div className="space-y-4">
            {editError ? <ErrorBanner message={editError} /> : null}
            <div>
              <label
                htmlFor="job-interval"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
              >
                Interval (minutes)
              </label>
              <input
                id="job-interval"
                type="number"
                min={1}
                max={1440}
                step={1}
                value={intervalDraft}
                onChange={(event) => setIntervalDraft(event.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-sm text-white focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Between 1 and 1440 minutes. Current value:{" "}
                {editJob.interval_minutes} minutes.
              </p>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={enabledDraft}
                onChange={(event) => setEnabledDraft(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300 focus:ring-zinc-500/30"
              />
              <span>
                <span className="block font-medium text-zinc-200">
                  Job enabled
                </span>
                Disabled jobs remain in the scheduler but are skipped by beat.
              </span>
            </label>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-[11px] text-zinc-500">
              Task: <span className="font-mono">{editJob.task_name}</span>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={runJob !== null}
        onClose={() => {
          if (!running) setRunJob(null);
        }}
        title={runJob ? `Run ${runJob.job_name} now?` : "Run job now?"}
        description="This queues the scheduled task immediately, independent of the next beat interval."
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setRunJob(null)}
              disabled={running}
            >
              Cancel
            </AdminButton>
            <AdminButton loading={running} onClick={submitRun}>
              <Play className="h-3.5 w-3.5" />
              Queue run
            </AdminButton>
          </>
        }
      >
        <div className="space-y-3">
          {runError ? <ErrorBanner message={runError} /> : null}
          {runJob ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2.5 text-xs text-zinc-400">
              <div className="font-medium text-zinc-100">
                {runJob.job_name}
              </div>
              <div className="mt-0.5">{runJob.description ?? runJob.task_name}</div>
              {!data?.beat.running ? (
                <div className="mt-2 text-amber-300">
                  Note: Celery Beat is not running. A manual run is still queued
                  through the worker, but automatic schedules remain inactive.
                </div>
              ) : null}
            </div>
          ) : null}
          <Notice tone="warning">
            Running ingestion or selection jobs can trigger agent work and consume
            LLM budget. Confirm the agents and budget are in an appropriate state.
          </Notice>
        </div>
      </Modal>
    </div>
  );
}

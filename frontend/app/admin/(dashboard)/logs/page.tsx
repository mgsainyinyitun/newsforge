"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ScrollText,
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
import { adminStreamUrl } from "@/lib/admin-api";
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  humanize,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { EventItem, EventsResponse } from "@/types/admin";

const SOURCES = ["all", "system", "agent", "workflow", "admin", "ingestion"];
const SEVERITIES = ["all", "debug", "info", "warning", "error", "critical"];
const SSE_EVENT_TYPES = [
  "system",
  "agent",
  "workflow",
  "admin",
  "ingestion",
  "event",
];

const SEVERITY_DOT: Record<string, string> = {
  debug: "bg-slate-500",
  info: "bg-sky-400",
  warning: "bg-amber-400",
  error: "bg-red-400",
  critical: "bg-rose-400",
};

function eventKey(event: EventItem): string {
  return `${event.kind}:${event.id}`;
}

function EventCard({ event }: { event: EventItem }) {
  const details = event.details ?? {};
  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={cn(
              "mt-1.5 h-2 w-2 shrink-0 rounded-full",
              SEVERITY_DOT[event.severity] ?? "bg-slate-500"
            )}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={event.severity} />
              <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                {humanize(event.kind)}
              </span>
              <span className="text-[10px] text-slate-500">
                {humanize(event.source)} · {humanize(event.event_type)}
              </span>
            </div>
            <div className="mt-1.5 break-words text-xs leading-relaxed text-slate-200">
              {event.message}
            </div>
            {event.entity_type || event.entity_id || event.agent_name || event.story_id ? (
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
                {event.entity_type ? (
                  <span>
                    {humanize(event.entity_type)}
                    {event.entity_id ? `: ${event.entity_id}` : ""}
                  </span>
                ) : null}
                {event.agent_name ? <span>Agent: {event.agent_name}</span> : null}
                {event.story_id ? <span>Story: {event.story_id}</span> : null}
              </div>
            ) : null}
            {Object.keys(details).length > 0 ? (
              <details className="mt-1.5 text-[10px] text-slate-500">
                <summary className="cursor-pointer select-none hover:text-slate-300">
                  Event details
                </summary>
                <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-slate-950/60 p-2 font-mono leading-relaxed text-slate-400">
                  {JSON.stringify(details, null, 2)}
                </pre>
              </details>
            ) : null}
          </div>
        </div>
        <div
          className="shrink-0 pl-4 text-[10px] text-slate-500 sm:text-right"
          title={formatDateTime(event.created_at)}
        >
          {formatRelativeTime(event.created_at)}
        </div>
      </div>
    </li>
  );
}

export default function LogsPage() {
  const [source, setSource] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveEvents, setLiveEvents] = useState<EventItem[]>([]);
  const [streamState, setStreamState] = useState<
    "connected" | "connecting" | "reconnecting" | "paused"
  >("connecting");
  const [streamError, setStreamError] = useState<string | null>(null);

  const params = new URLSearchParams({ limit: "200" });
  if (source !== "all") params.set("source", source);
  if (severity !== "all") params.set("severity", severity);
  const { data, loading, error, reload } = useAdminData<EventsResponse>(
    `/events?${params.toString()}`
  );

  const displayStreamState = liveEnabled ? streamState : "paused";

  useEffect(() => {
    if (!liveEnabled) return;
    const stream = new EventSource(adminStreamUrl("/events/stream"));

    const handleEvent = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data) as EventItem;
        if (!parsed || typeof parsed.id !== "string") return;
        setLiveEvents((previous) => {
          const key = eventKey(parsed);
          if (previous.some((item) => eventKey(item) === key)) return previous;
          return [parsed, ...previous].slice(0, 500);
        });
      } catch {
        // Ignore malformed event payloads.
      }
    };

    stream.onopen = () => {
      setStreamState("connected");
      setStreamError(null);
    };
    stream.onerror = () => {
      setStreamState("reconnecting");
    };
    for (const type of SSE_EVENT_TYPES) {
      stream.addEventListener(type, handleEvent as EventListener);
    }
    stream.addEventListener("stream_error", (raw) => {
      try {
        const parsed = JSON.parse((raw as MessageEvent).data) as {
          message?: string;
        };
        setStreamError(parsed.message ?? "Event stream error");
      } catch {
        setStreamError("Event stream error");
      }
    });

    return () => {
      stream.close();
    };
  }, [liveEnabled]);

  const mergedEvents = useMemo(() => {
    const map = new Map<string, EventItem>();
    for (const event of liveEvents) {
      if (source !== "all" && event.source !== source) continue;
      if (severity !== "all" && event.severity !== severity) continue;
      map.set(eventKey(event), event);
    }
    for (const event of data?.items ?? []) {
      const key = eventKey(event);
      if (!map.has(key)) map.set(key, event);
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.created_at ?? "").localeCompare(a.created_at ?? "")
    );
  }, [data, liveEvents, source, severity]);

  const liveCount = liveEvents.filter(
    (event) =>
      (source === "all" || event.source === source) &&
      (severity === "all" || event.severity === severity)
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Observability"
        title="Logs & events"
        description="Unified timeline of system, agent, workflow, admin, and ingestion activity, with a live server-sent events stream."
        actions={
          <>
            <AdminButton
              variant={liveEnabled ? "secondary" : "success"}
              size="sm"
              onClick={() => {
                if (liveEnabled) {
                  setLiveEnabled(false);
                } else {
                  setStreamState("connecting");
                  setStreamError(null);
                  setLiveEnabled(true);
                }
              }}
            >
              {liveEnabled ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause live
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Resume live
                </>
              )}
            </AdminButton>
            <AdminButton variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </AdminButton>
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] uppercase tracking-wider text-slate-500">
            Source
            <select
              value={source}
              onChange={(event) => setSource(event.target.value)}
              className="ml-2 h-9 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            >
              {SOURCES.map((item) => (
                <option key={item} value={item}>
                  {item === "all" ? "All sources" : humanize(item)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] uppercase tracking-wider text-slate-500">
            Severity
            <select
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              className="ml-2 h-9 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            >
              {SEVERITIES.map((item) => (
                <option key={item} value={item}>
                  {item === "all" ? "All severities" : humanize(item)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium",
              displayStreamState === "connected"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : displayStreamState === "connecting" ||
                    displayStreamState === "reconnecting"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  : "border-slate-700 bg-slate-900 text-slate-400"
            )}
          >
            <Radio
              className={cn(
                "h-3 w-3",
                displayStreamState === "connected" && "animate-pulse"
              )}
            />
            {displayStreamState === "connected"
              ? "Live stream connected"
              : displayStreamState === "connecting"
                ? "Connecting to live stream…"
                : displayStreamState === "reconnecting"
                  ? "Live stream reconnecting…"
                  : "Live stream paused"}
          </span>
          {displayStreamState === "connected" && liveCount > 0 ? (
            <span className="text-slate-500">
              +{formatNumber(liveCount)} live event
              {liveCount === 1 ? "" : "s"}
            </span>
          ) : null}
        </div>
      </div>

      {streamError ? (
        <ErrorBanner message={`Live stream: ${streamError}`} />
      ) : null}
      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading event log…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="inline-flex items-center gap-2">
              <ScrollText className="h-3.5 w-3.5" />
              Showing {formatNumber(mergedEvents.length)} event
              {mergedEvents.length === 1 ? "" : "s"}
              {source !== "all" ? ` from ${humanize(source)}` : ""}
              {severity !== "all" ? ` with ${humanize(severity)} severity` : ""}
            </div>
            <div>
              Snapshot {formatRelativeTime(data.generated_at)}
            </div>
          </div>

          {mergedEvents.length === 0 ? (
            <EmptyState
              title="No events match these filters"
              description="Try widening the source or severity filter, or wait for new activity."
              icon={AlertTriangle}
            />
          ) : (
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-slate-800/60">
                {mergedEvents.map((event) => (
                  <EventCard key={eventKey(event)} event={event} />
                ))}
              </ul>
            </Panel>
          )}

          <div className="text-[11px] leading-relaxed text-slate-600">
            The initial history shows the latest 200 matching events. Live events
            prepend automatically while the stream is enabled. The stream pauses
            automatically when the browser tab is closed.
          </div>
        </>
      ) : null}
    </div>
  );
}

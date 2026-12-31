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
import { AdminApiError, adminApi, adminStreamUrl } from "@/lib/admin-api";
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
  debug: "bg-zinc-500",
  info: "bg-zinc-400",
  warning: "bg-amber-400",
  error: "bg-red-400",
  critical: "bg-zinc-400",
};

function eventKey(event: EventItem): string {
  return `${event.kind}:${event.id}`;
}

function utcDateInput(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function dayRange(dateValue: string): { since: string; until: string } {
  const start = new Date(`${dateValue}T00:00:00.000Z`);
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + 1);
  return { since: start.toISOString(), until: end.toISOString() };
}

function matchesSource(event: EventItem, sourceFilter: string): boolean {
  if (sourceFilter === "all") return true;
  if (sourceFilter === "system") return event.kind === "system";
  return event.source === sourceFilter;
}

function matchesDay(event: EventItem, since: string, until: string): boolean {
  if (!event.created_at) return false;
  const time = Date.parse(event.created_at);
  return (
    !Number.isNaN(time) &&
    time >= Date.parse(since) &&
    time < Date.parse(until)
  );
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
              SEVERITY_DOT[event.severity] ?? "bg-zinc-500"
            )}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={event.severity} />
              <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                {humanize(event.kind)}
              </span>
              <span className="text-[10px] text-zinc-500">
                {humanize(event.source)} · {humanize(event.event_type)}
              </span>
            </div>
            <div className="mt-1.5 break-words text-xs leading-relaxed text-zinc-200">
              {event.message}
            </div>
            {event.entity_type || event.entity_id || event.agent_name || event.story_id ? (
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-500">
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
              <details className="mt-1.5 text-[10px] text-zinc-500">
                <summary className="cursor-pointer select-none hover:text-zinc-300">
                  Event details
                </summary>
                <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-zinc-800 bg-zinc-950/60 p-2 font-mono leading-relaxed text-zinc-400">
                  {JSON.stringify(details, null, 2)}
                </pre>
              </details>
            ) : null}
          </div>
        </div>
        <div
          className="shrink-0 pl-4 text-[10px] text-zinc-500 sm:text-right"
          title={formatDateTime(event.created_at)}
        >
          {formatRelativeTime(event.created_at)}
        </div>
      </div>
    </li>
  );
}

export default function LogsPage() {
  const today = utcDateInput();
  const [selectedDate, setSelectedDate] = useState(today);
  const [source, setSource] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveEvents, setLiveEvents] = useState<EventItem[]>([]);
  const [streamState, setStreamState] = useState<
    "connected" | "connecting" | "reconnecting" | "paused"
  >("connecting");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [older, setOlder] = useState<{
    key: string;
    items: EventItem[];
    hasMore: boolean;
    cursor: { created_at: string; id: string } | null;
  }>({ key: "", items: [], hasMore: false, cursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const { since, until } = dayRange(selectedDate);
  const baseParams = new URLSearchParams({
    limit: "50",
    since,
    until,
  });
  if (source !== "all") baseParams.set("source", source);
  if (severity !== "all") baseParams.set("severity", severity);
  const queryPath = `/events?${baseParams.toString()}`;
  const { data, loading, error, reload } = useAdminData<EventsResponse>(queryPath);

  const isToday = selectedDate === today;
  const liveActive = liveEnabled && isToday;
  const displayStreamState = liveActive ? streamState : "paused";

  useEffect(() => {
    if (!liveActive) return;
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
  }, [liveActive]);

  const activeOlder = older.key === queryPath ? older : null;
  const olderEvents = useMemo(
    () => (older.key === queryPath ? older.items : []),
    [older, queryPath]
  );
  const hasMore = activeOlder ? activeOlder.hasMore : (data?.has_more ?? false);
  const nextCursor = activeOlder
    ? activeOlder.cursor
    : (data?.next_cursor ?? null);

  const mergedEvents = useMemo(() => {
    const map = new Map<string, EventItem>();
    const accept = (event: EventItem) => {
      if (!matchesDay(event, since, until)) return;
      if (!matchesSource(event, source)) return;
      if (severity !== "all" && event.severity !== severity) return;
      const key = eventKey(event);
      if (!map.has(key)) map.set(key, event);
    };
    if (isToday) {
      for (const event of liveEvents) accept(event);
    }
    for (const event of data?.items ?? []) accept(event);
    for (const event of olderEvents) accept(event);
    return Array.from(map.values()).sort((a, b) =>
      (b.created_at ?? "").localeCompare(a.created_at ?? "")
    );
  }, [data, liveEvents, olderEvents, source, severity, since, until, isToday]);

  const liveCount = liveEvents.filter(
    (event) =>
      matchesDay(event, since, until) &&
      matchesSource(event, source) &&
      (severity === "all" || event.severity === severity)
  ).length;

  function changeFilter(setter: (value: string) => void, value: string) {
    setter(value);
    setOlder({ key: "", items: [], hasMore: false, cursor: null });
    setLoadMoreError(null);
  }

  function changeDate(value: string) {
    setSelectedDate(value);
    setOlder({ key: "", items: [], hasMore: false, cursor: null });
    setLoadMoreError(null);
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    const params = new URLSearchParams(baseParams.toString());
    params.set("before_at", nextCursor.created_at);
    params.set("before_id", nextCursor.id);
    try {
      const response = await adminApi<EventsResponse>(
        `/events?${params.toString()}`
      );
      setOlder((previous) => ({
        key: queryPath,
        items: [
          ...(previous.key === queryPath ? previous.items : []),
          ...response.items,
        ],
        hasMore: response.has_more,
        cursor: response.next_cursor,
      }));
    } catch (err) {
      setLoadMoreError(
        err instanceof AdminApiError ? err.detail : "Unable to load older logs."
      );
    } finally {
      setLoadingMore(false);
    }
  }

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
              disabled={!isToday}
              title={isToday ? undefined : "Live stream is only shown for today"}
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
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] uppercase tracking-wider text-zinc-500">
            Day (UTC)
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(event) => {
                if (event.target.value) changeDate(event.target.value);
              }}
              className="ml-2 h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-200 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25"
            />
          </label>
          <AdminButton
            variant={isToday ? "secondary" : "outline"}
            size="sm"
            onClick={() => changeDate(today)}
            disabled={isToday}
          >
            Today
          </AdminButton>
          <label className="text-[11px] uppercase tracking-wider text-zinc-500">
            Source
            <select
              value={source}
              onChange={(event) => changeFilter(setSource, event.target.value)}
              className="ml-2 h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-200 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25"
            >
              {SOURCES.map((item) => (
                <option key={item} value={item}>
                  {item === "all" ? "All sources" : humanize(item)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] uppercase tracking-wider text-zinc-500">
            Severity
            <select
              value={severity}
              onChange={(event) => changeFilter(setSeverity, event.target.value)}
              className="ml-2 h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-200 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25"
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
                  : "border-zinc-700 bg-zinc-900 text-zinc-400"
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
                  : isToday
                    ? "Live stream paused"
                    : "Live stream paused (past day)"}
          </span>
          {displayStreamState === "connected" && liveCount > 0 ? (
            <span className="text-zinc-500">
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
            <div className="inline-flex items-center gap-2">
              <ScrollText className="h-3.5 w-3.5" />
              Showing {formatNumber(mergedEvents.length)} event
              {mergedEvents.length === 1 ? "" : "s"} for {selectedDate} (UTC)
              {source !== "all" ? ` from ${humanize(source)}` : ""}
              {severity !== "all" ? ` with ${humanize(severity)} severity` : ""}
              {hasMore ? " · more available" : ""}
            </div>
            <div>
              Snapshot {formatRelativeTime(data.generated_at)}
            </div>
          </div>

          {mergedEvents.length === 0 ? (
            <EmptyState
              title={`No events on ${selectedDate}`}
              description="Try another day, widen the source or severity filter, or wait for new activity."
              icon={AlertTriangle}
            />
          ) : (
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-zinc-800/60">
                {mergedEvents.map((event) => (
                  <EventCard key={eventKey(event)} event={event} />
                ))}
              </ul>
            </Panel>
          )}

          {loadMoreError ? <ErrorBanner message={loadMoreError} /> : null}
          {hasMore ? (
            <div className="flex justify-center">
              <AdminButton
                variant="outline"
                size="sm"
                loading={loadingMore}
                onClick={() => void loadMore()}
              >
                Load older events
              </AdminButton>
            </div>
          ) : mergedEvents.length > 0 ? (
            <div className="text-center text-[11px] text-zinc-400">
              End of logs for {selectedDate} (UTC).
            </div>
          ) : null}

          <div className="text-[11px] leading-relaxed text-zinc-400">
            Logs are fetched by UTC day (default today) in pages of 50; older
            events load only when requested. Live events prepend automatically
            for today while the stream is enabled and the browser tab is open.
          </div>
        </>
      ) : null}
    </div>
  );
}

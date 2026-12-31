"use client";

import Link from "next/link";
import {
  BarChart3,
  ClipboardCheck,
  Clapperboard,
  Coffee,
  Crown,
  FileText,
  ListChecks,
  Pause,
  PenLine,
  PowerOff,
  Search,
} from "lucide-react";

import { StatusPill } from "@/components/admin/ui";
import {
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { AgentSummary } from "@/types/admin";

type OfficeStatus = "working" | "idle" | "paused" | "disabled";
type IconComponent = typeof Search;

const SEATS: Array<{
  name: string;
  x: number;
  y: number;
  scale?: number;
  behindTable?: boolean;
}> = [
  { name: "editor_in_chief", x: 50, y: 18, scale: 1.06, behindTable: true },
  { name: "researcher", x: 13, y: 36 },
  { name: "fact_checker", x: 87, y: 36 },
  { name: "journalist", x: 10, y: 60 },
  { name: "editorial_qa", x: 90, y: 60 },
  { name: "seo", x: 27, y: 76 },
  { name: "video_scriptwriter", x: 50, y: 81 },
  { name: "storyboard_director", x: 73, y: 76 },
];

const PROFILES: Record<
  string,
  {
    label: string;
    skin: string;
    hair: string;
    shirt: string;
    accent: string;
    Icon: IconComponent;
  }
> = {
  editor_in_chief: {
    label: "Editor-in-Chief",
    skin: "#e4e4e7",
    hair: "#18181b",
    shirt: "#52525b",
    accent: "#fafafa",
    Icon: Crown,
  },
  researcher: {
    label: "Researcher",
    skin: "#d4d4d8",
    hair: "#27272a",
    shirt: "#71717a",
    accent: "#e4e4e7",
    Icon: Search,
  },
  fact_checker: {
    label: "Fact Checker",
    skin: "#c4c4c8",
    hair: "#3f3f46",
    shirt: "#3f3f46",
    accent: "#d4d4d8",
    Icon: ClipboardCheck,
  },
  journalist: {
    label: "Journalist",
    skin: "#e4e4e7",
    hair: "#18181b",
    shirt: "#a1a1aa",
    accent: "#f4f4f5",
    Icon: PenLine,
  },
  editorial_qa: {
    label: "Editorial QA",
    skin: "#b8b8bd",
    hair: "#27272a",
    shirt: "#52525b",
    accent: "#d4d4d8",
    Icon: ListChecks,
  },
  seo: {
    label: "SEO Specialist",
    skin: "#dddddf",
    hair: "#3f3f46",
    shirt: "#71717a",
    accent: "#e4e4e7",
    Icon: BarChart3,
  },
  video_scriptwriter: {
    label: "Video Scriptwriter",
    skin: "#cfcfd3",
    hair: "#18181b",
    shirt: "#27272a",
    accent: "#a1a1aa",
    Icon: FileText,
  },
  storyboard_director: {
    label: "Storyboard Director",
    skin: "#c4c4c8",
    hair: "#27272a",
    shirt: "#52525b",
    accent: "#e4e4e7",
    Icon: Clapperboard,
  },
};

const FALLBACK_PROFILE = {
  label: "Agent",
  skin: "#d4d4d8",
  hair: "#27272a",
  shirt: "#52525b",
  accent: "#e4e4e7",
  Icon: Search,
};

function normalizeStatus(status: string | null | undefined): OfficeStatus {
  if (status === "working" || status === "idle" || status === "paused" || status === "disabled") {
    return status;
  }
  return "idle";
}

function OfficeCharacter({
  agent,
  seat,
}: {
  agent: AgentSummary;
  seat: (typeof SEATS)[number];
}) {
  const profile = PROFILES[agent.name] ?? FALLBACK_PROFILE;
  const Icon = profile.Icon;
  const status = normalizeStatus(agent.status);
  const isWorking = status === "working";
  const isIdle = status === "idle";
  const isPaused = status === "paused";
  const isDisabled = status === "disabled";
  const scale = seat.scale ?? 1;

  return (
    <Link
      href={`/admin/agents/${agent.id}`}
      style={{
        left: `${seat.x}%`,
        top: `${seat.y}%`,
        zIndex: seat.behindTable ? 4 : Math.round(seat.y * 3) + 5,
        transform: `translate(-50%, -50%) scale(${scale})`,
      }}
      className={cn(
        "group absolute flex w-[130px] flex-col items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-zinc-400",
        isDisabled && "opacity-50 grayscale",
        isPaused && "opacity-80"
      )}
      aria-label={`${profile.label}: ${humanize(status)}`}
    >
      <span className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-[300] hidden w-60 -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950/95 p-3 text-left text-[11px] leading-relaxed text-zinc-300 shadow-2xl shadow-black/50 backdrop-blur group-hover:block group-focus-visible:block">
        <span className="flex items-center justify-between gap-2">
          <span className="font-semibold text-white">{profile.label}</span>
          <StatusPill status={agent.status} />
        </span>
        <span className="mt-1 block text-zinc-400">
          {humanize(agent.role)} · {agent.provider ?? "deepseek"} /{" "}
          <span className="font-mono">{agent.model ?? "—"}</span>
        </span>
        {agent.current_task ? (
          <span className="mt-1.5 block text-zinc-300">
            Working on {humanize(agent.current_task.task_type)}:{" "}
            {truncate(
              agent.current_task.story_headline ?? "story",
              80
            )}
          </span>
        ) : isPaused && agent.paused_reason ? (
          <span className="mt-1.5 block text-amber-200">
            Paused: {agent.paused_reason}
          </span>
        ) : agent.latest_run ? (
          <span className="mt-1.5 block text-zinc-400">
            Last run: {humanize(agent.latest_run.task_type)} ·{" "}
            {formatRelativeTime(
              agent.latest_run.finished_at ?? agent.latest_run.started_at
            )}
          </span>
        ) : (
          <span className="mt-1.5 block text-zinc-500">
            No runs yet — taking a nap.
          </span>
        )}
        <span className="mt-1.5 block text-zinc-500">
          Click to open agent details
        </span>
      </span>

      {isIdle ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-5 right-3 z-20 flex items-end gap-0.5 font-serif font-bold text-zinc-200"
        >
          <span className="agent-zzz text-[11px]">z</span>
          <span className="agent-zzz agent-zzz-delay text-[15px]">Z</span>
          <span className="agent-zzz agent-zzz-delay-2 text-[19px]">Z</span>
        </span>
      ) : null}

      {isPaused ? (
        <span
          aria-hidden="true"
          className="agent-paused absolute right-1 top-1 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/20 text-amber-200 shadow-lg"
        >
          <Pause className="h-3 w-3 fill-current" />
        </span>
      ) : null}
      {isDisabled ? (
        <span
          aria-hidden="true"
          className="absolute right-1 top-1 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-500 bg-zinc-800 text-zinc-300"
        >
          <PowerOff className="h-3 w-3" />
        </span>
      ) : null}

      <div className={cn("relative flex flex-col items-center", isIdle && "agent-breathe")}>
        <svg
          viewBox="0 0 120 140"
          className="h-[112px] w-[96px] drop-shadow-[0_10px_10px_rgba(2,6,23,0.45)]"
          aria-hidden="true"
        >
          <rect x="23" y="72" width="74" height="58" rx="18" fill="#0f172a" />
          <ellipse cx="60" cy="133" rx="36" ry="5" fill="rgba(0,0,0,0.35)" />
          <g className={isWorking ? "agent-typing" : undefined}>
            <rect x="18" y="80" width="16" height="36" rx="8" fill={profile.shirt} />
            <rect x="86" y="80" width="16" height="36" rx="8" fill={profile.shirt} />
            <circle cx="26" cy="116" r="7" fill={profile.skin} />
            <circle cx="94" cy="116" r="7" fill={profile.skin} />
          </g>
          <rect x="35" y="72" width="50" height="58" rx="20" fill={profile.shirt} />
          <rect x="49" y="82" width="22" height="36" rx="7" fill="#0f172a" opacity="0.28" />
          <rect x="52" y="68" width="16" height="12" rx="5" fill={profile.skin} />
          <circle cx="60" cy="48" r="25" fill={profile.skin} />
          <path
            d="M37 46 Q38 17 61 17 Q84 18 84 47 Q75 31 58 31 Q45 32 37 46Z"
            fill={profile.hair}
          />
          {isWorking ? (
            <>
              <circle cx="51" cy="48" r="3.6" fill="#0f172a" />
              <circle cx="69" cy="48" r="3.6" fill="#0f172a" />
              <circle cx="52.3" cy="46.7" r="1.1" fill="#f8fafc" />
              <circle cx="70.3" cy="46.7" r="1.1" fill="#f8fafc" />
            </>
          ) : (
            <>
              <path d="M46 48 Q51 52 56 48" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M64 48 Q69 52 74 48" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
            </>
          )}
          <path
            d={
              isIdle
                ? "M55 59 Q60 56 65 59"
                : isWorking
                  ? "M54 58 Q60 65 66 58"
                  : "M55 60 H65"
            }
            fill={isWorking ? "#27272a" : "none"}
            stroke="#27272a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <rect x="44" y="80" width="32" height="5" rx="2.5" fill={profile.accent} />
        </svg>

        <div
          className="relative -mt-4 w-[116px] rounded-t-lg border-2 bg-zinc-900 p-1.5 shadow-lg shadow-black/40"
          style={{ borderColor: isWorking ? profile.accent : "#52525b" }}
        >
          <div
            className={cn(
              "h-[42px] overflow-hidden rounded-sm bg-zinc-950 p-1.5",
              isWorking && "agent-screen"
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: isWorking ? "#fafafa" : "#52525b" }}
              />
              <Icon className="h-3.5 w-3.5" style={{ color: profile.accent }} />
            </div>
            <div className="mt-1.5 space-y-1">
              <div
                className="h-1 rounded bg-current opacity-70"
                style={{ color: profile.accent, width: isWorking ? "88%" : "56%" }}
              />
              <div
                className="h-1 rounded bg-current opacity-40"
                style={{ color: profile.accent, width: isWorking ? "64%" : "72%" }}
              />
              <div
                className="h-1 rounded bg-current opacity-30"
                style={{ color: profile.accent, width: isWorking ? "76%" : "40%" }}
              />
            </div>
          </div>
          <div className="mx-auto mt-1 h-2 w-10 rounded-b bg-zinc-700" />
        </div>
        <div className="mx-auto h-1.5 w-14 rounded-b bg-zinc-800" />
      </div>

      <div className="mt-1 flex items-center gap-1 rounded-full border border-zinc-700/80 bg-zinc-950/85 px-2 py-0.5 text-[10px] font-medium text-zinc-200 shadow-md">
        <Icon className="h-3 w-3" style={{ color: profile.accent }} />
        <span className="max-w-[106px] truncate">{profile.label}</span>
        {isWorking ? (
          <span className="ml-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-100" />
        ) : null}
      </div>
    </Link>
  );
}

function OfficePlant({ className, flip = false }: { className?: string; flip?: boolean }) {
  return (
    <div
      className={cn("agent-plant absolute select-none", className)}
      style={{ transform: flip ? "scaleX(-1)" : undefined }}
      aria-hidden="true"
    >
      <div className="relative mx-auto h-9 w-9">
        <div className="absolute left-1 top-2 h-7 w-4 -rotate-[28deg] rounded-full bg-zinc-500/80" />
        <div className="absolute right-1 top-1 h-8 w-4 rotate-[25deg] rounded-full bg-zinc-600/75" />
        <div className="absolute left-2.5 top-0 h-8 w-4 rounded-full bg-zinc-400/70" />
        <div className="absolute left-1.5 top-5 h-5 w-5 rounded-full bg-zinc-700/70" />
      </div>
      <div className="mx-auto h-7 w-8 rounded-b-xl bg-gradient-to-b from-zinc-600 to-zinc-900 shadow-lg" />
    </div>
  );
}

export function AgentOffice({ agents }: { agents: AgentSummary[] }) {
  const byName = new Map(agents.map((agent) => [agent.name, agent]));
  const counts = {
    working: agents.filter((agent) => agent.status === "working").length,
    idle: agents.filter((agent) => agent.status === "idle").length,
    paused: agents.filter((agent) => agent.status === "paused").length,
    disabled: agents.filter((agent) => agent.status === "disabled").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["working", counts.working, "bg-zinc-100", "text-zinc-100 border-zinc-400 bg-zinc-400/10"],
              ["idle", counts.idle, "bg-zinc-500", "text-zinc-300 border-zinc-700 bg-zinc-500/10"],
              ["paused", counts.paused, "bg-zinc-400", "text-zinc-300 border-zinc-600 bg-zinc-600/15"],
              ["disabled", counts.disabled, "bg-zinc-600", "text-zinc-400 border-zinc-700 bg-zinc-800"],
            ] as const
          ).map(([label, count, dot, tone]) => (
            <span
              key={label}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                tone
              )}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
              {humanize(label)}: {count}
            </span>
          ))}
        </div>
        <div className="text-[11px] text-zinc-500">
          Live office · auto-refreshes every 10s · click a character to inspect
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-2 shadow-inner shadow-black/40">
        <div className="relative h-[620px] min-w-[900px] overflow-hidden rounded-xl bg-zinc-950">
          {/* Walls and floor */}
          <div className="absolute inset-x-0 top-0 h-[64%] bg-gradient-to-b from-zinc-800 via-zinc-900 to-zinc-950" />
          <div className="absolute inset-x-0 top-[63%] h-3 bg-zinc-800/80 shadow-[0_6px_16px_rgba(0,0,0,0.45)]" />
          <div
            className="absolute inset-x-0 bottom-0 h-[37%] bg-gradient-to-b from-zinc-900 via-zinc-950 to-black"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(148,163,184,0.09) 1px, transparent 1px), linear-gradient(0deg, rgba(148,163,184,0.09) 1px, transparent 1px), linear-gradient(180deg, #0f172a, #020617)",
              backgroundSize: "64px 42px, 64px 42px, 100% 100%",
            }}
          />

          {/* Window */}
          <div className="absolute left-[6%] top-[8%] h-[31%] w-[18%] overflow-hidden rounded-t-[46px] border-4 border-zinc-700 bg-gradient-to-b from-zinc-950 via-zinc-900 to-zinc-800 shadow-xl">
            <div className="absolute inset-x-0 top-0 h-3 bg-zinc-700/80" />
            <div className="absolute left-1/2 top-0 h-full w-[2px] bg-zinc-700" />
            <div className="absolute left-0 top-1/2 h-[2px] w-full bg-zinc-700" />
            <div className="absolute right-4 top-6 h-5 w-5 rounded-full bg-zinc-300/80 shadow-[0_0_22px_rgba(228,228,231,0.45)]" />
            <div className="absolute left-4 top-10 h-1 w-1 rounded-full bg-zinc-900/70" />
            <div className="absolute left-10 top-7 h-1 w-1 rounded-full bg-zinc-900/60" />
            <div className="absolute left-7 top-20 h-1 w-1 rounded-full bg-zinc-900/50" />
            <div className="absolute inset-x-0 bottom-0 h-[24%] bg-zinc-950/80" />
            <div className="absolute bottom-0 left-2 h-[20%] w-8 bg-zinc-800/80" />
            <div className="absolute bottom-0 left-12 h-[26%] w-10 bg-zinc-800/70" />
          </div>

          {/* Whiteboard */}
          <div className="absolute right-[6%] top-[8%] h-[29%] w-[25%] rounded-xl border-4 border-zinc-600/90 bg-zinc-800/95 p-4 shadow-xl shadow-black/30">
            <div className="flex items-center justify-between border-b border-zinc-700 pb-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                Grey Box Media · Agent Office
              </span>
              <Coffee className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
              <span className="rounded-md bg-zinc-200 px-2 py-1 font-semibold text-zinc-900">
                Working {counts.working}
              </span>
              <span className="rounded-md bg-zinc-700 px-2 py-1 font-semibold text-zinc-100">
                Idle {counts.idle}
              </span>
              <span className="rounded-md bg-zinc-500 px-2 py-1 font-semibold text-zinc-50">
                Paused {counts.paused}
              </span>
              <span className="rounded-md bg-zinc-900 px-2 py-1 font-semibold text-zinc-400">
                Disabled {counts.disabled}
              </span>
            </div>
            <div className="mt-2 truncate font-serif text-sm italic text-zinc-400">
              “Verify first, then publish.”
            </div>
          </div>

          {/* Wall clock */}
          <div className="absolute left-1/2 top-[7%] flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full border-4 border-zinc-700 bg-zinc-900 shadow-lg">
            <div className="relative h-10 w-10 rounded-full">
              <span className="absolute left-1/2 top-0 h-5 w-[2px] -translate-x-1/2 bg-zinc-300" />
              <span className="agent-clock-hand absolute left-1/2 top-0 h-5 w-[2px] -translate-x-1/2 bg-zinc-500" />
              <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-600" />
            </div>
          </div>

          {/* Ceiling lights */}
          <div className="absolute left-[28%] top-0 h-1.5 w-24 rounded-b-full bg-zinc-700/80 shadow-[0_0_36px_14px_rgba(228,228,231,0.16)]" />
          <div className="absolute right-[30%] top-0 h-1.5 w-24 rounded-b-full bg-zinc-700/80 shadow-[0_0_36px_14px_rgba(228,228,231,0.16)]" />

          {/* Plants */}
          <OfficePlant className="bottom-[8%] left-[3%]" />
          <OfficePlant className="bottom-[8%] right-[3%]" flip />

          {/* Conference table */}
          <div className="absolute left-1/2 top-[58%] z-[5] h-[205px] w-[54%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border border-zinc-600/60 bg-gradient-to-br from-zinc-700 via-zinc-800 to-zinc-950 shadow-[0_35px_80px_rgba(0,0,0,0.65)]">
            <div className="absolute inset-2 rounded-[50%] border border-white/5" />
            <div className="absolute left-[35%] top-1/2 h-8 w-8 -translate-y-1/2 rounded-full border border-white/10 bg-zinc-800/60 shadow-inner" />
            <div className="absolute left-[55%] top-[42%] h-3 w-3 rounded-full bg-zinc-300/30 shadow-[0_0_12px_rgba(228,228,231,0.28)]" />
            <div className="absolute left-[48%] top-[66%] h-2.5 w-6 rounded-sm bg-zinc-500/40" />
            <div className="absolute left-[62%] top-[58%] h-4 w-4 rounded-full bg-zinc-200/15" />
          </div>

          {/* Characters */}
          {SEATS.map((seat) => {
            const agent = byName.get(seat.name);
            if (!agent) return null;
            return <OfficeCharacter key={seat.name} agent={agent} seat={seat} />;
          })}

        </div>
      </div>

      <p className="text-center text-[10px] text-zinc-500">
        Zzz = idle nap · typing monitor = working · pause badge = paused · dimmed = disabled
      </p>

      {agents.length === 0 ? (
        <p className="text-center text-sm text-zinc-500">
          No agents are configured yet.
        </p>
      ) : null}
    </div>
  );
}

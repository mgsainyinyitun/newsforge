"use client";

import { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Info,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { humanize } from "@/lib/admin-format";

const BUTTON_VARIANTS: Record<string, string> = {
  primary:
    "bg-blue-600 text-white hover:bg-blue-500 border border-blue-500/60 shadow-sm shadow-blue-950/40",
  secondary:
    "bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700",
  ghost:
    "bg-transparent text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent",
  outline:
    "bg-slate-900 text-slate-200 hover:bg-slate-800 border border-slate-700",
  danger:
    "bg-red-600 text-white hover:bg-red-500 border border-red-500/60",
  success:
    "bg-emerald-600 text-white hover:bg-emerald-500 border border-emerald-500/60",
  warning:
    "bg-amber-500 text-slate-950 hover:bg-amber-400 border border-amber-400/60",
};

const BUTTON_SIZES: Record<string, string> = {
  sm: "h-8 px-2.5 text-xs rounded-md",
  md: "h-9 px-3.5 text-sm rounded-md",
  lg: "h-10 px-4 text-sm rounded-md",
  icon: "h-8 w-8 rounded-md",
};

export interface AdminButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: keyof typeof BUTTON_SIZES;
  loading?: boolean;
}

export function AdminButton({
  className,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  children,
  ...props
}: AdminButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:pointer-events-none disabled:opacity-50",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Panel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-800 bg-slate-900/70 shadow-sm shadow-black/20",
        className
      )}
      {...props}
    />
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-400">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: "default" | "blue" | "amber" | "red" | "emerald" | "violet";
}) {
  const toneClasses: Record<string, string> = {
    default: "bg-slate-800 text-slate-300 border-slate-700",
    blue: "bg-blue-500/10 text-blue-300 border-blue-500/20",
    amber: "bg-amber-500/10 text-amber-300 border-amber-500/20",
    red: "bg-red-500/10 text-red-300 border-red-500/20",
    emerald: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
    violet: "bg-violet-500/10 text-violet-300 border-violet-500/20",
  };
  return (
    <Panel className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {label}
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-white">
            {value}
          </div>
          {hint ? (
            <div className="mt-1 text-xs leading-relaxed text-slate-400">
              {hint}
            </div>
          ) : null}
        </div>
        {Icon ? (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
              toneClasses[tone]
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

const STATUS_STYLES: Record<string, string> = {
  healthy: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  completed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  published: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  verified: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  ready: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  info: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  queued: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  idle: "border-slate-600 bg-slate-800 text-slate-300",
  debug: "border-slate-700 bg-slate-800 text-slate-400",
  archived: "border-slate-700 bg-slate-800 text-slate-400",
  cancelled: "border-slate-700 bg-slate-800 text-slate-400",
  discovered: "border-slate-600 bg-slate-800 text-slate-300",
  working: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  running: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  researching: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  approved_for_human_review: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  approve_for_human_review: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  verify: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  writing: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
  qa_review: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  fact_checking: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  degraded: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  paused: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  on_hold: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  pending_approval: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  needs_revision: "border-orange-500/30 bg-orange-500/10 text-orange-300",
  needs_human_check: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  insufficient_evidence: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  partial: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  error: "border-red-500/30 bg-red-500/10 text-red-300",
  unhealthy: "border-red-500/30 bg-red-500/10 text-red-300",
  failed: "border-red-500/30 bg-red-500/10 text-red-300",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  critical: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  disabled: "border-slate-600 bg-slate-800 text-slate-400",
  not_applicable: "border-slate-700 bg-slate-800 text-slate-400",
  high: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
};

export function StatusPill({
  status,
  label,
  className,
  dot = true,
}: {
  status: string | null | undefined;
  label?: string;
  className?: string;
  dot?: boolean;
}) {
  const key = (status ?? "unknown").toLowerCase();
  const style =
    STATUS_STYLES[key] ?? "border-slate-700 bg-slate-800 text-slate-300";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
        style,
        className
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {label ?? humanize(status ?? "unknown")}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex min-h-full items-center justify-center py-6">
        <div
          className={cn(
            "w-full rounded-xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50",
            width
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white">{title}</h2>
              {description ? (
                <p className="mt-1 text-sm text-slate-400">{description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {children ? <div className="px-5 py-4">{children}</div> : null}
          {footer ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 px-5 py-4">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-slate-400">
      <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
      <div className="text-sm">{label}</div>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="break-words">{message}</span>
      </div>
      {onRetry ? (
        <AdminButton variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </AdminButton>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
}: {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-12 text-center">
      <Icon className="h-6 w-6 text-slate-500" />
      <div className="text-sm font-medium text-slate-300">{title}</div>
      {description ? (
        <p className="max-w-md text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      ) : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warning" | "error" | "success";
  title?: string;
  children: React.ReactNode;
}) {
  const tones: Record<string, { box: string; icon: React.ReactNode }> = {
    info: {
      box: "border-sky-500/30 bg-sky-500/10 text-sky-100",
      icon: <Info className="h-4 w-4 text-sky-300" />,
    },
    warning: {
      box: "border-amber-500/30 bg-amber-500/10 text-amber-100",
      icon: <AlertTriangle className="h-4 w-4 text-amber-300" />,
    },
    error: {
      box: "border-red-500/30 bg-red-500/10 text-red-100",
      icon: <AlertTriangle className="h-4 w-4 text-red-300" />,
    },
    success: {
      box: "border-emerald-500/30 bg-emerald-500/10 text-emerald-100",
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-300" />,
    },
  };
  const toneStyle = tones[tone];
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm",
        toneStyle.box
      )}
    >
      <div className="mt-0.5 shrink-0">{toneStyle.icon}</div>
      <div className="min-w-0 flex-1">
        {title ? <div className="font-medium">{title}</div> : null}
        <div className={cn("leading-relaxed", title && "mt-0.5 opacity-90")}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  tone = "blue",
  className,
}: {
  value: number;
  max: number;
  tone?: "blue" | "emerald" | "amber" | "red";
  className?: string;
}) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const fills: Record<string, string> = {
    blue: "bg-blue-500",
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-red-500",
  };
  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-slate-800",
        className
      )}
    >
      <div
        className={cn("h-full rounded-full transition-all", fills[tone])}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function StatusDot({ status }: { status: string }) {
  const color =
    status === "healthy" || status === "success" || status === "error"
      ? ""
      : "";
  const map: Record<string, string> = {
    healthy: "bg-emerald-400",
    warning: "bg-amber-400",
    error: "bg-red-400",
    degraded: "bg-amber-400",
    unhealthy: "bg-red-400",
  };
  return (
    <span
      className={cn(
        "inline-block h-2 w-2 rounded-full",
        map[status] ?? color ?? "bg-slate-400"
      )}
    />
  );
}

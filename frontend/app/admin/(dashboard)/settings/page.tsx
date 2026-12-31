"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Cpu,
  FileText,
  KeyRound,
  Lock,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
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
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import { AdminApiError, adminApi } from "@/lib/admin-api";
import {
  formatDateTime,
  formatRelativeTime,
  formatUsd,
  humanize,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type {
  SettingsModel,
  SettingsPayload,
  SettingsPrompt,
} from "@/types/admin";

const TABS = [
  { key: "runtime", label: "Runtime limits", icon: SlidersHorizontal },
  { key: "tts", label: "Video & automation", icon: Mic },
  { key: "models", label: "Models", icon: Cpu },
  { key: "prompts", label: "Prompts", icon: FileText },
  { key: "system", label: "System & security", icon: ShieldCheck },
];

type TtsSettingsDraft = {
  provider: string;
  google_voice: string;
  edge_voice: string;
  speaking_rate: string;
  fallback_enabled: boolean;
  auto_max_per_run: string;
  auto_max_per_day: string;
  auto_format: string;
  auto_publish: boolean;
};

type TtsPreviewResponse = {
  url: string;
  provider: string;
  model_family: string;
  voice: string;
  duration_seconds: number;
  characters: number;
  estimated_cost_usd: number;
};

const RUNTIME_FIELDS: {
  key: string;
  label: string;
  min: number;
  max: number;
  step: string;
  integer?: boolean;
  description: string;
}[] = [
  {
    key: "max_daily_llm_budget_usd",
    label: "Daily LLM budget (USD)",
    min: 0.01,
    max: 10000,
    step: "0.01",
    description: "Hard daily spend cap across all agents.",
  },
  {
    key: "max_monthly_llm_budget_usd",
    label: "Monthly LLM budget (USD)",
    min: 0.01,
    max: 100000,
    step: "0.01",
    description: "Hard monthly spend cap across all agents.",
  },
  {
    key: "max_concurrent_agent_runs",
    label: "Max concurrent agent runs",
    min: 1,
    max: 20,
    step: "1",
    integer: true,
    description: "How many agent tasks may execute simultaneously.",
  },
  {
    key: "max_agent_retries",
    label: "Max agent retries",
    min: 0,
    max: 10,
    step: "1",
    integer: true,
    description: "Retries allowed per failed agent task.",
  },
  {
    key: "max_articles_per_day",
    label: "Max articles per day",
    min: 1,
    max: 100,
    step: "1",
    integer: true,
    description: "Maximum articles published per UTC day. Pending/revision drafts do not count.",
  },
  {
    key: "max_research_sources",
    label: "Max research sources",
    min: 1,
    max: 20,
    step: "1",
    integer: true,
    description: "Maximum sources the research agent may consult per story.",
  },
];

const INPUT_CLASS =
  "h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-sm text-white placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 py-2 text-sm text-white placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/25";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400";

export default function SettingsPage() {
  const { permissions, csrfToken, user } = useAdminAuth();
  const canManage = permissions.can_manage_settings;
  const { data, loading, error, reload, setData } = useAdminData<SettingsPayload>(
    canManage ? "/settings" : null
  );
  const [tab, setTab] = useState("runtime");
  const [notice, setNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const [runtimeDraft, setRuntimeDraft] = useState<Record<string, string> | null>(
    null
  );
  const [autoPublishDraft, setAutoPublishDraft] = useState<boolean | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [savingRuntime, setSavingRuntime] = useState(false);
  const [ttsDraft, setTtsDraft] = useState<TtsSettingsDraft | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [savingTts, setSavingTts] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<TtsPreviewResponse | null>(null);

  const [modelEditing, setModelEditing] = useState<SettingsModel | null>(null);
  const [modelProvider, setModelProvider] = useState("deepseek");
  const [modelName, setModelName] = useState("");
  const [modelTemperature, setModelTemperature] = useState("");
  const [modelMaxTokens, setModelMaxTokens] = useState("");
  const [modelActive, setModelActive] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);
  const [savingModel, setSavingModel] = useState(false);

  const [promptEditing, setPromptEditing] = useState<SettingsPrompt | null>(null);
  const [promptText, setPromptText] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);
  const [savingPrompt, setSavingPrompt] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const runtimeForm: Record<string, string> = {};
  if (data) {
    for (const field of RUNTIME_FIELDS) {
      runtimeForm[field.key] =
        runtimeDraft?.[field.key] ?? String(data.runtime[field.key] ?? "");
    }
  }
  const autoPublishValue =
    autoPublishDraft ??
    Boolean(data?.runtime.auto_publish_after_approval ?? false);
  const ttsProvider =
    ttsDraft?.provider ?? String(data?.runtime.video_tts_provider ?? "google");
  const ttsGoogleVoice =
    ttsDraft?.google_voice ??
    String(data?.runtime.video_tts_google_voice ?? "en-US-Chirp3-HD-Charon");
  const ttsEdgeVoice =
    ttsDraft?.edge_voice ??
    String(data?.runtime.video_tts_edge_voice ?? "en-US-AriaNeural");
  const ttsRate =
    ttsDraft?.speaking_rate ??
    String(data?.runtime.video_tts_speaking_rate ?? "1.0");
  const ttsFallback =
    ttsDraft?.fallback_enabled ??
    Boolean(data?.runtime.video_tts_fallback_enabled ?? true);
  const videoAutoMaxPerRun =
    ttsDraft?.auto_max_per_run ??
    String(data?.runtime.video_auto_max_per_run ?? 1);
  const videoAutoMaxPerDay =
    ttsDraft?.auto_max_per_day ??
    String(data?.runtime.video_auto_max_per_day ?? 3);
  const videoAutoFormat =
    ttsDraft?.auto_format ??
    String(data?.runtime.video_auto_format ?? "auto");
  const videoAutoPublish =
    ttsDraft?.auto_publish ??
    Boolean(data?.runtime.video_auto_publish ?? true);
  const selectedTtsVoice = ttsProvider === "google" ? ttsGoogleVoice : ttsEdgeVoice;
  const ttsVoices = data?.video_tts.voices.filter(
    (voice) => voice.provider === ttsProvider
  ) ?? [];
  const selectedVoiceOption = data?.video_tts.voices.find(
    (voice) => voice.id === selectedTtsVoice
  );
  const googleTtsConfigured = Boolean(data?.video_tts.google_configured);

  function flash(message: string) {
    setNotice(message);
    setPageError(null);
  }

  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Configuration"
          title="Settings"
          description="Runtime limits, model routing, agent prompts, and security."
        />
        <Notice tone="warning" title="Administrator access required">
          Settings are restricted to administrator accounts. Your role is{" "}
          <span className="font-medium">{humanize(user?.role)}</span>.
        </Notice>
      </div>
    );
  }

  async function saveRuntime() {
    if (savingRuntime) return;
    setRuntimeError(null);
    const payload: Record<string, number | boolean> = {};
    for (const field of RUNTIME_FIELDS) {
      const raw = runtimeForm[field.key] ?? "";
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        setRuntimeError(`${field.label} must be a number.`);
        return;
      }
      if (field.integer && !Number.isInteger(value)) {
        setRuntimeError(`${field.label} must be a whole number.`);
        return;
      }
      if (value < field.min || value > field.max) {
        setRuntimeError(
          `${field.label} must be between ${field.min} and ${field.max}.`
        );
        return;
      }
      payload[field.key] = value;
    }
    payload.auto_publish_after_approval = autoPublishValue;
    setSavingRuntime(true);
    try {
      const updated = await adminApi<SettingsPayload>("/settings", {
        method: "PUT",
        csrfToken: csrfToken ?? undefined,
        body: payload,
      });
      setData(updated);
      setRuntimeDraft(null);
      setAutoPublishDraft(null);
      flash("Runtime settings updated and recorded in the audit log.");
    } catch (err) {
      setRuntimeError(
        err instanceof AdminApiError ? err.detail : "Unable to save runtime settings."
      );
    } finally {
      setSavingRuntime(false);
    }
  }

  function loadRuntimeDefaults() {
    if (!data) return;
    const next: Record<string, string> = {};
    for (const field of RUNTIME_FIELDS) {
      next[field.key] = String(data.runtime_defaults[field.key] ?? "");
    }
    setRuntimeDraft(next);
    setAutoPublishDraft(Boolean(data.runtime_defaults.auto_publish_after_approval));
    setRuntimeError(null);
    setNotice("Environment defaults loaded into the form. Save to apply them.");
  }

  function updateTtsDraft(patch: Partial<TtsSettingsDraft>) {
    setTtsDraft({
      provider: ttsProvider,
      google_voice: ttsGoogleVoice,
      edge_voice: ttsEdgeVoice,
      speaking_rate: ttsRate,
      fallback_enabled: ttsFallback,
      auto_max_per_run: videoAutoMaxPerRun,
      auto_max_per_day: videoAutoMaxPerDay,
      auto_format: videoAutoFormat,
      auto_publish: videoAutoPublish,
      ...patch,
    });
    setTtsError(null);
  }

  function loadTtsDefaults() {
    if (!data) return;
    setTtsDraft({
      provider: String(data.runtime_defaults.video_tts_provider ?? "google"),
      google_voice: String(
        data.runtime_defaults.video_tts_google_voice ?? "en-US-Chirp3-HD-Charon"
      ),
      edge_voice: String(
        data.runtime_defaults.video_tts_edge_voice ?? "en-US-AriaNeural"
      ),
      speaking_rate: String(data.runtime_defaults.video_tts_speaking_rate ?? "1.0"),
      fallback_enabled: Boolean(
        data.runtime_defaults.video_tts_fallback_enabled ?? true
      ),
      auto_max_per_run: String(
        data.runtime_defaults.video_auto_max_per_run ?? 1
      ),
      auto_max_per_day: String(
        data.runtime_defaults.video_auto_max_per_day ?? 3
      ),
      auto_format: String(data.runtime_defaults.video_auto_format ?? "auto"),
      auto_publish: Boolean(data.runtime_defaults.video_auto_publish ?? true),
    });
    setTtsError(null);
    setPreviewUrl(null);
    setPreviewMeta(null);
    setNotice("Video environment defaults loaded. Save to apply them.");
  }

  async function saveTtsSettings() {
    if (savingTts) return;
    setTtsError(null);
    const rate = Number(ttsRate);
    if (!Number.isFinite(rate) || rate < 0.75 || rate > 1.3) {
      setTtsError("Speaking rate must be between 0.75 and 1.30.");
      return;
    }
    const maxPerRun = Number(videoAutoMaxPerRun);
    if (!Number.isInteger(maxPerRun) || maxPerRun < 1 || maxPerRun > 10) {
      setTtsError("Videos per run must be a whole number between 1 and 10.");
      return;
    }
    const maxPerDay = Number(videoAutoMaxPerDay);
    if (!Number.isInteger(maxPerDay) || maxPerDay < 1 || maxPerDay > 50) {
      setTtsError("Videos per day must be a whole number between 1 and 50.");
      return;
    }
    if (!["auto", "SHORT", "LONG"].includes(videoAutoFormat)) {
      setTtsError("Format preference must be auto, SHORT or LONG.");
      return;
    }
    setSavingTts(true);
    try {
      const updated = await adminApi<SettingsPayload>("/settings", {
        method: "PUT",
        csrfToken: csrfToken ?? undefined,
        body: {
          video_tts_provider: ttsProvider,
          video_tts_google_voice: ttsGoogleVoice,
          video_tts_edge_voice: ttsEdgeVoice,
          video_tts_speaking_rate: rate,
          video_tts_fallback_enabled: ttsFallback,
          video_auto_max_per_run: maxPerRun,
          video_auto_max_per_day: maxPerDay,
          video_auto_format: videoAutoFormat,
          video_auto_publish: videoAutoPublish,
        },
      });
      setData(updated);
      setTtsDraft(null);
      flash("Video narration settings updated and recorded in the audit log.");
    } catch (err) {
      setTtsError(
        err instanceof AdminApiError
          ? err.detail
          : "Unable to save narration settings."
      );
    } finally {
      setSavingTts(false);
    }
  }

  async function testTtsVoice() {
    if (previewing) return;
    setTtsError(null);
    setPreviewUrl(null);
    setPreviewMeta(null);
    const rate = Number(ttsRate);
    if (!Number.isFinite(rate) || rate < 0.75 || rate > 1.3) {
      setTtsError("Speaking rate must be between 0.75 and 1.30.");
      return;
    }
    setPreviewing(true);
    try {
      const result = await adminApi<TtsPreviewResponse>("/videos/tts/preview", {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body: {
          provider: ttsProvider,
          voice: selectedTtsVoice,
          speaking_rate: rate,
        },
      });
      setPreviewUrl(result.url);
      setPreviewMeta(result);
    } catch (err) {
      setTtsError(
        err instanceof AdminApiError ? err.detail : "Voice preview failed."
      );
    } finally {
      setPreviewing(false);
    }
  }

  function openModel(model: SettingsModel) {
    setModelEditing(model);
    setModelProvider(model.provider);
    setModelName(model.model);
    setModelTemperature(
      model.temperature !== null ? String(model.temperature) : ""
    );
    setModelMaxTokens(
      model.max_output_tokens !== null ? String(model.max_output_tokens) : ""
    );
    setModelActive(model.is_active);
    setModelError(null);
  }

  async function saveModel() {
    if (!modelEditing || savingModel) return;
    setModelError(null);
    if (!modelProvider.trim() || !modelName.trim()) {
      setModelError("Provider and model are required.");
      return;
    }
    let temperature: number | null = null;
    if (modelTemperature.trim() !== "") {
      temperature = Number(modelTemperature);
      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        setModelError("Temperature must be between 0 and 2, or left blank.");
        return;
      }
    }
    let maxTokens: number | null = null;
    if (modelMaxTokens.trim() !== "") {
      maxTokens = Number(modelMaxTokens);
      if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 32768) {
        setModelError(
          "Max output tokens must be a whole number between 1 and 32768, or left blank."
        );
        return;
      }
    }
    setSavingModel(true);
    try {
      const updated = await adminApi<SettingsPayload>("/settings/models", {
        method: "PUT",
        csrfToken: csrfToken ?? undefined,
        body: {
          task_type: modelEditing.task_type,
          provider: modelProvider.trim(),
          model: modelName.trim(),
          temperature,
          max_output_tokens: maxTokens,
          is_active: modelActive,
        },
      });
      setData(updated);
      setModelEditing(null);
      flash(
        `Model routing for ${humanize(modelEditing.task_type)} updated to ${modelProvider.trim()}/${modelName.trim()}.`
      );
    } catch (err) {
      setModelError(
        err instanceof AdminApiError ? err.detail : "Unable to update model routing."
      );
    } finally {
      setSavingModel(false);
    }
  }

  function openPrompt(prompt: SettingsPrompt) {
    setPromptEditing(prompt);
    setPromptText(prompt.prompt_text);
    setPromptError(null);
  }

  async function savePrompt() {
    if (!promptEditing || savingPrompt) return;
    setPromptError(null);
    if (promptText.trim().length < 20) {
      setPromptError("Prompt text must be at least 20 characters.");
      return;
    }
    setSavingPrompt(true);
    try {
      const updated = await adminApi<SettingsPayload>("/settings/prompts", {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body: {
          agent_name: promptEditing.agent_name,
          prompt_text: promptText,
        },
      });
      setData(updated);
      const newPrompt = updated.prompts.find(
        (item) => item.agent_name === promptEditing.agent_name
      );
      setPromptEditing(null);
      flash(
        `New active prompt version created for ${humanize(promptEditing.agent_name)}${newPrompt ? ` (v${newPrompt.prompt_version})` : ""}.`
      );
    } catch (err) {
      setPromptError(
        err instanceof AdminApiError ? err.detail : "Unable to create prompt version."
      );
    } finally {
      setSavingPrompt(false);
    }
  }

  async function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPassword) return;
    setPasswordError(null);
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await adminApi("/auth/change-password", {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice(
        "Password changed. Other active admin sessions were revoked."
      );
    } catch (err) {
      setPasswordError(
        err instanceof AdminApiError ? err.detail : "Unable to change password."
      );
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Tune runtime limits and budgets, adjust model routing, manage active prompt versions, and change your admin password."
        actions={
          <AdminButton variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </AdminButton>
        }
      />

      {notice ? (
        <Notice tone="success" title="Saved">
          {notice}
        </Notice>
      ) : null}
      {pageError ? <ErrorBanner message={pageError} /> : null}

      {error && !data ? <ErrorBanner message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingState label="Loading settings…" /> : null}

      {data ? (
        <>
          {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

          <div className="flex flex-wrap gap-1.5 border-b border-zinc-800 pb-2">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    tab === item.key
                      ? "bg-zinc-600/20 text-zinc-300 ring-1 ring-inset ring-zinc-500/30"
                      : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                  {item.key === "models" ? (
                    <span className="font-mono text-[10px] opacity-70">
                      {data.models.length}
                    </span>
                  ) : null}
                  {item.key === "prompts" ? (
                    <span className="font-mono text-[10px] opacity-70">
                      {data.prompts.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {tab === "runtime" ? (
            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <SlidersHorizontal className="h-4 w-4 text-zinc-300" />
                    Runtime limits
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Database-backed settings override environment defaults and take
                    effect on the next agent or scheduler check.
                  </p>
                </div>
                <AdminButton
                  variant="outline"
                  size="sm"
                  onClick={loadRuntimeDefaults}
                  disabled={savingRuntime}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Load env defaults
                </AdminButton>
              </div>

              {runtimeError ? (
                <div className="mt-4">
                  <ErrorBanner message={runtimeError} />
                </div>
              ) : null}

              <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950/40 p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    id="runtime-auto-publish"
                    type="checkbox"
                    checked={autoPublishValue}
                    onChange={(event) => setAutoPublishDraft(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300 focus:ring-zinc-500/30"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                      Auto-publish after human approval
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          autoPublishValue
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                            : "border-zinc-700 bg-zinc-800 text-zinc-300"
                        )}
                      >
                        {autoPublishValue ? "On" : "Off"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-zinc-400">
                      When enabled, approving a pending article immediately runs the
                      publish action and makes it visible on the public site. This
                      does not require AI agents to approve anything—a human still
                      clicks Approve, but no separate Publish click is needed.
                    </span>
                    <span className="mt-1 block text-[11px] text-zinc-500">
                      Env default:{" "}
                      <span className="font-mono text-zinc-400">
                        {data.runtime_defaults.auto_publish_after_approval
                          ? "On"
                          : "Off"}
                      </span>
                      . Existing approved articles are not published retroactively.
                    </span>
                  </span>
                </label>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {RUNTIME_FIELDS.map((field) => {
                  const defaultVal = data.runtime_defaults[field.key];
                  return (
                    <div
                      key={field.key}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3.5"
                    >
                      <label htmlFor={`runtime-${field.key}`} className={LABEL_CLASS}>
                        {field.label}
                      </label>
                      <input
                        id={`runtime-${field.key}`}
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={runtimeForm[field.key] ?? ""}
                        onChange={(event) =>
                          setRuntimeDraft({
                            ...runtimeForm,
                            [field.key]: event.target.value,
                          })
                        }
                        className={INPUT_CLASS}
                      />
                      <div className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">
                        {field.description} Allowed: {field.min}–{field.max}.
                        {defaultVal !== undefined ? (
                          <>
                            {" "}
                            Env default:{" "}
                            <span className="font-mono text-zinc-400">
                              {field.key.endsWith("_usd")
                                ? formatUsd(Number(defaultVal))
                                : String(defaultVal)}
                            </span>
                            .
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-800 pt-4">
                <AdminButton
                  variant="ghost"
                  onClick={() => {
                    setRuntimeDraft(null);
                    setAutoPublishDraft(null);
                    setRuntimeError(null);
                  }}
                  disabled={savingRuntime}
                >
                  Revert edits
                </AdminButton>
                <AdminButton loading={savingRuntime} onClick={saveRuntime}>
                  <Save className="h-3.5 w-3.5" />
                  Save runtime settings
                </AdminButton>
              </div>
            </Panel>
          ) : null}

          {tab === "tts" ? (
            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Mic className="h-4 w-4 text-zinc-300" />
                    Video narration
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Choose the default TTS provider, US English voice and speaking
                    rate for new narration jobs. Edge TTS stays available as a
                    fallback. Changes affect the next narration run.
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                    googleTtsConfigured
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  )}
                >
                  {googleTtsConfigured ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  Google key {googleTtsConfigured ? "mounted" : "missing"}
                </span>
              </div>

              {!googleTtsConfigured && ttsProvider === "google" ? (
                <div className="mt-4">
                  <Notice tone="warning" title="Google Cloud TTS credentials not mounted">
                    Google narration will temporarily fall back to Edge TTS until
                    the service-account JSON is placed in the mounted secret path.
                    Edge-only preview still works.
                  </Notice>
                </div>
              ) : null}

              {ttsError ? (
                <div className="mt-4">
                  <ErrorBanner message={ttsError} />
                </div>
              ) : null}

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3.5">
                  <label htmlFor="tts-provider" className={LABEL_CLASS}>
                    Provider
                  </label>
                  <select
                    id="tts-provider"
                    value={ttsProvider}
                    onChange={(event) =>
                      updateTtsDraft({ provider: event.target.value })
                    }
                    className={INPUT_CLASS}
                  >
                    {(data.video_tts.providers ?? []).map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.label}
                        {provider.configured ? "" : " — key missing"}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    Chirp 3 HD is the default. Studio voices are selectable below
                    and cost more per character.
                  </p>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3.5">
                  <label htmlFor="tts-voice" className={LABEL_CLASS}>
                    Voice
                  </label>
                  <select
                    id="tts-voice"
                    value={selectedTtsVoice}
                    onChange={(event) =>
                      updateTtsDraft(
                        ttsProvider === "google"
                          ? { google_voice: event.target.value }
                          : { edge_voice: event.target.value }
                      )
                    }
                    className={INPUT_CLASS}
                  >
                    {ttsVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    {selectedVoiceOption
                      ? `${selectedVoiceOption.model_family} · ${selectedVoiceOption.language_code} · ${
                          selectedVoiceOption.cost_per_million_chars_usd > 0
                            ? `$${selectedVoiceOption.cost_per_million_chars_usd.toFixed(0)} / 1M chars`
                            : "no per-character cost"
                        }`
                      : "Select a voice to see its details."}
                  </p>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3.5">
                  <label htmlFor="tts-rate" className={LABEL_CLASS}>
                    Base speaking rate
                  </label>
                  <input
                    id="tts-rate"
                    type="number"
                    min={0.75}
                    max={1.3}
                    step="0.01"
                    value={ttsRate}
                    onChange={(event) =>
                      updateTtsDraft({ speaking_rate: event.target.value })
                    }
                    className={INPUT_CLASS}
                  />
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    1.0 is natural. Allowed: 0.75–1.30. Per-segment pace and
                    pauses are applied on top of this.
                  </p>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3.5">
                  <span className={LABEL_CLASS}>Fallback behaviour</span>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={ttsFallback}
                      onChange={(event) =>
                        updateTtsDraft({ fallback_enabled: event.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300 focus:ring-zinc-500/30"
                    />
                    <span className="text-xs leading-relaxed text-zinc-400">
                      If Google Cloud TTS is unavailable or fails, continue with
                      Edge TTS and record the fallback reason in the video event
                      log.
                    </span>
                  </label>
                </div>
              </div>

              <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                      <Volume2 className="h-3.5 w-3.5" />
                      Voice audition
                    </h3>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Synthesizes a short Grey Box sample with pauses using the
                      provider, voice and rate above before saving.
                    </p>
                  </div>
                  <AdminButton
                    variant="outline"
                    size="sm"
                    loading={previewing}
                    onClick={testTtsVoice}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Test voice
                  </AdminButton>
                </div>
                {previewUrl ? (
                  <div className="mt-3 space-y-2">
                    <audio
                      key={previewUrl}
                      controls
                      src={previewUrl}
                      className="h-10 w-full"
                    />
                    {previewMeta ? (
                      <p className="text-[11px] text-zinc-500">
                        {previewMeta.provider} · {previewMeta.voice} ·{" "}
                        {previewMeta.duration_seconds.toFixed(1)}s ·{" "}
                        {previewMeta.characters} chars · estimated{" "}
                        {formatUsd(previewMeta.estimated_cost_usd)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950/40 p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  <Clapperboard className="h-3.5 w-3.5" />
                  Automated video pipeline
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                  Scheduler job <span className="font-mono text-zinc-400">video_generation</span>{" "}
                  runs every 3 hours. It selects published articles without a
                  video project, chooses SHORT or LONG from length/structure,
                  then runs script → storyboard → Google narration → final
                  render → publish.
                </p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <label htmlFor="video-auto-max-run" className={LABEL_CLASS}>
                      Videos per run
                    </label>
                    <input
                      id="video-auto-max-run"
                      type="number"
                      min={1}
                      max={10}
                      step="1"
                      value={videoAutoMaxPerRun}
                      onChange={(event) =>
                        updateTtsDraft({ auto_max_per_run: event.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      Whole number 1–10. Default 1.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="video-auto-max-day" className={LABEL_CLASS}>
                      Videos per day
                    </label>
                    <input
                      id="video-auto-max-day"
                      type="number"
                      min={1}
                      max={50}
                      step="1"
                      value={videoAutoMaxPerDay}
                      onChange={(event) =>
                        updateTtsDraft({ auto_max_per_day: event.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      Daily cap across manual and automated projects. Default 3.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="video-auto-format" className={LABEL_CLASS}>
                      Format preference
                    </label>
                    <select
                      id="video-auto-format"
                      value={videoAutoFormat}
                      onChange={(event) =>
                        updateTtsDraft({ auto_format: event.target.value })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="auto">Auto — decide by article structure</option>
                      <option value="SHORT">Always SHORT (9:16)</option>
                      <option value="LONG">Always LONG (16:9)</option>
                    </select>
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      Auto picks LONG for deeper articles and SHORT for focused
                      updates.
                    </p>
                  </div>
                  <div>
                    <span className={LABEL_CLASS}>Publishing</span>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                      <input
                        type="checkbox"
                        checked={videoAutoPublish}
                        onChange={(event) =>
                          updateTtsDraft({ auto_publish: event.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300 focus:ring-zinc-500/30"
                      />
                      <span className="text-xs leading-relaxed text-zinc-400">
                        Auto-approve and publish the final render. When off,
                        videos stop at Pending approval for a human decision.
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-800 pt-4">
                <AdminButton
                  variant="ghost"
                  onClick={loadTtsDefaults}
                  disabled={savingTts}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Load env defaults
                </AdminButton>
                <AdminButton
                  variant="ghost"
                  onClick={() => {
                    setTtsDraft(null);
                    setTtsError(null);
                    setPreviewUrl(null);
                    setPreviewMeta(null);
                  }}
                  disabled={savingTts}
                >
                  Revert edits
                </AdminButton>
                <AdminButton loading={savingTts} onClick={saveTtsSettings}>
                  <Save className="h-3.5 w-3.5" />
                  Save narration settings
                </AdminButton>
              </div>
            </Panel>
          ) : null}

          {tab === "models" ? (
            <div className="space-y-4">
              <Panel className="p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Cpu className="h-4 w-4 text-zinc-300" />
                  Task model routing
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Each task type resolves to a provider and model. Changes affect
                  future LLM requests; in-flight requests keep their current model.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.system.providers.map((provider) => (
                    <span
                      key={provider.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                        provider.configured
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                          : "border-red-500/30 bg-red-500/10 text-red-200"
                      )}
                      title={provider.base_url}
                    >
                      {provider.configured ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {provider.label}
                      {provider.configured ? " · key configured" : " · key missing"}
                    </span>
                  ))}
                </div>
              </Panel>
              <div className="grid gap-4 xl:grid-cols-2">
                {data.models.map((model) => (
                  <Panel key={model.task_type} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">
                            {humanize(model.task_type)}
                          </h3>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                              model.source === "database"
                                ? "border-zinc-500/30 bg-zinc-500/10 text-zinc-300"
                                : "border-zinc-700 bg-zinc-800 text-zinc-300"
                            )}
                          >
                            {model.source === "database"
                              ? "Database override"
                              : "Env default"}
                          </span>
                          {!model.is_active ? (
                            <StatusPill status="disabled" label="Inactive" />
                          ) : null}
                        </div>
                        <div className="mt-2 font-mono text-sm text-zinc-200">
                          {model.provider} / {model.model}
                        </div>
                        <div className="mt-1 text-[11px] text-zinc-500">
                          Env default:{" "}
                          <span className="font-mono">{model.env_default_model}</span>
                        </div>
                      </div>
                      <AdminButton
                        variant="outline"
                        size="sm"
                        onClick={() => openModel(model)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </AdminButton>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3 text-[11px] text-zinc-400 sm:grid-cols-4">
                      <div>
                        <div className="text-zinc-500">Provider</div>
                        <div className="mt-0.5 text-zinc-200">{model.provider}</div>
                      </div>
                      <div>
                        <div className="text-zinc-500">Temperature</div>
                        <div className="mt-0.5 font-mono text-zinc-200">
                          {model.temperature !== null ? model.temperature : "default"}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">Max output</div>
                        <div className="mt-0.5 font-mono text-zinc-200">
                          {model.max_output_tokens !== null
                            ? model.max_output_tokens
                            : "default"}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">Updated</div>
                        <div className="mt-0.5 text-zinc-200">
                          {model.updated_at
                            ? formatRelativeTime(model.updated_at)
                            : "—"}
                        </div>
                      </div>
                    </div>
                  </Panel>
                ))}
              </div>
            </div>
          ) : null}

          {tab === "prompts" ? (
            <div className="space-y-4">
              <Notice tone="info">
                Prompt files are the default. Creating a database prompt version
                immediately makes it the active prompt for that agent on future
                runs. Previous versions remain stored but inactive.
              </Notice>
              {data.prompts.length === 0 ? (
                <EmptyState title="No prompts configured" icon={FileText} />
              ) : (
                <div className="space-y-4">
                  {data.prompts.map((prompt) => (
                    <Panel key={prompt.agent_name} className="p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-white">
                              {humanize(prompt.agent_name)}
                            </h3>
                            <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                              {humanize(prompt.role)}
                            </span>
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                prompt.prompt_source === "database"
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                                  : "border-zinc-700 bg-zinc-800 text-zinc-300"
                              )}
                            >
                              {prompt.prompt_source === "database"
                                ? `Database · v${prompt.prompt_version}`
                                : "Prompt file"}
                            </span>
                            <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                              {prompt.resolved_model}
                            </span>
                          </div>
                          {prompt.description ? (
                            <p className="mt-1 text-xs text-zinc-400">
                              {prompt.description}
                            </p>
                          ) : null}
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-zinc-500">
                            <span>Task: {humanize(prompt.task_type)}</span>
                            {prompt.prompt_created_by ? (
                              <span>Created by {prompt.prompt_created_by}</span>
                            ) : null}
                            {prompt.prompt_created_at ? (
                              <span>{formatDateTime(prompt.prompt_created_at)}</span>
                            ) : null}
                          </div>
                        </div>
                        <AdminButton
                          variant="outline"
                          size="sm"
                          onClick={() => openPrompt(prompt)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          New version
                        </AdminButton>
                      </div>
                      <details className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-xs">
                        <summary className="cursor-pointer select-none text-zinc-400 hover:text-zinc-200">
                          View active prompt text
                        </summary>
                        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded border border-zinc-800 bg-zinc-950/70 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
                          {prompt.prompt_text || "(empty prompt)"}
                        </pre>
                      </details>
                    </Panel>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === "system" ? (
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-6">
                <Panel className="p-5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Settings className="h-4 w-4 text-zinc-400" />
                    System information
                  </h2>
                  <dl className="mt-3 space-y-2.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-500">Environment</dt>
                      <dd className="text-zinc-200">{data.system.environment}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-500">LLM providers</dt>
                      <dd>
                        {data.system.api_key_configured ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {data.system.providers.filter((p) => p.configured).length}{" "}
                            configured
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            None configured
                          </span>
                        )}
                      </dd>
                    </div>
                    {data.system.providers.map((provider) => (
                      <div
                        key={provider.id}
                        className="flex items-start justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-200">
                            {provider.label}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                            {provider.base_url}
                          </div>
                        </div>
                        {provider.configured ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Configured
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 text-red-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Missing key
                          </span>
                        )}
                      </div>
                    ))}
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-500">Signed in as</dt>
                      <dd className="text-zinc-200">
                        {user?.email} ({humanize(user?.role)})
                      </dd>
                    </div>
                  </dl>
                </Panel>

                <Panel className="p-5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Cpu className="h-4 w-4 text-zinc-400" />
                    Default task routing
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Environment-level task model mapping used when no database
                    override exists.
                  </p>
                  <div className="mt-3 space-y-1.5">
                    {Object.entries(data.default_routing).map(([task, model]) => (
                      <div
                        key={task}
                        className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950/40 px-2.5 py-1.5 text-xs"
                      >
                        <span className="text-zinc-400">{humanize(task)}</span>
                        <span className="font-mono text-[11px] text-zinc-200">
                          {model}
                        </span>
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>

              <Panel className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  Change admin password
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Changing your password revokes other active sessions. Your
                  current session stays signed in.
                </p>
                {passwordError ? (
                  <div className="mt-4">
                    <ErrorBanner message={passwordError} />
                  </div>
                ) : null}
                {passwordNotice ? (
                  <div className="mt-4">
                    <Notice tone="success">{passwordNotice}</Notice>
                  </div>
                ) : null}
                <form onSubmit={savePassword} className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="current-password" className={LABEL_CLASS}>
                      Current password
                    </label>
                    <input
                      id="current-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="new-password" className={LABEL_CLASS}>
                      New password
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      className={INPUT_CLASS}
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Minimum 8 characters.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="confirm-password" className={LABEL_CLASS}>
                      Confirm new password
                    </label>
                    <input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <AdminButton type="submit" loading={savingPassword}>
                      <Lock className="h-3.5 w-3.5" />
                      Update password
                    </AdminButton>
                  </div>
                </form>
              </Panel>
            </div>
          ) : null}
        </>
      ) : null}

      <Modal
        open={modelEditing !== null}
        onClose={() => {
          if (!savingModel) setModelEditing(null);
        }}
        title={modelEditing ? `Edit model routing: ${humanize(modelEditing.task_type)}` : "Edit model"}
        description="Override the environment default for this task type. Environment defaults remain visible for reference."
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setModelEditing(null)}
              disabled={savingModel}
            >
              Cancel
            </AdminButton>
            <AdminButton loading={savingModel} onClick={saveModel}>
              Save model
            </AdminButton>
          </>
        }
      >
        {modelEditing ? (
          <div className="space-y-4">
            {modelError ? <ErrorBanner message={modelError} /> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="model-provider" className={LABEL_CLASS}>
                  Provider
                </label>
                <select
                  id="model-provider"
                  value={modelProvider}
                  onChange={(event) => setModelProvider(event.target.value)}
                  className={INPUT_CLASS}
                >
                  {data?.system.providers.some((p) => p.id === modelProvider) ? null : (
                    <option value={modelProvider}>{modelProvider}</option>
                  )}
                  {data?.system.providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.label}
                      {provider.configured ? "" : " (key missing)"}
                    </option>
                  ))}
                </select>
                {data?.system.providers.find((p) => p.id === modelProvider) ? (
                  <p className="mt-1 truncate font-mono text-[10px] text-zinc-500">
                    {data.system.providers.find((p) => p.id === modelProvider)?.base_url}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="model-name" className={LABEL_CLASS}>
                  Model
                </label>
                <input
                  id="model-name"
                  type="text"
                  maxLength={150}
                  value={modelName}
                  onChange={(event) => setModelName(event.target.value)}
                  className={INPUT_CLASS}
                />
                <p className="mt-1 text-[10px] text-zinc-500">
                  Env default: {modelEditing.env_default_model}
                </p>
              </div>
              <div>
                <label htmlFor="model-temperature" className={LABEL_CLASS}>
                  Temperature (optional)
                </label>
                <input
                  id="model-temperature"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={modelTemperature}
                  onChange={(event) => setModelTemperature(event.target.value)}
                  placeholder="Provider default"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="model-tokens" className={LABEL_CLASS}>
                  Max output tokens (optional)
                </label>
                <input
                  id="model-tokens"
                  type="number"
                  min={1}
                  max={32768}
                  step={1}
                  value={modelMaxTokens}
                  onChange={(event) => setModelMaxTokens(event.target.value)}
                  placeholder="Provider default"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={modelActive}
                onChange={(event) => setModelActive(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-zinc-300 focus:ring-zinc-500/30"
              />
              <span>
                <span className="block font-medium text-zinc-200">
                  Routing active
                </span>
                Inactive routing is stored but ignored when resolving the model for
                this task.
              </span>
            </label>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={promptEditing !== null}
        onClose={() => {
          if (!savingPrompt) setPromptEditing(null);
        }}
        title={
          promptEditing
            ? `New prompt version: ${humanize(promptEditing.agent_name)}`
            : "New prompt version"
        }
        description="Saving creates a new active prompt version and deactivates the previous database version. The prompt file on disk is not modified."
        width="max-w-3xl"
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setPromptEditing(null)}
              disabled={savingPrompt}
            >
              Cancel
            </AdminButton>
            <AdminButton loading={savingPrompt} onClick={savePrompt}>
              Create version
            </AdminButton>
          </>
        }
      >
        {promptEditing ? (
          <div className="space-y-4">
            {promptError ? <ErrorBanner message={promptError} /> : null}
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px]">
                Current:{" "}
                {promptEditing.prompt_source === "database"
                  ? `Database v${promptEditing.prompt_version}`
                  : "Prompt file"}
              </span>
              <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[10px]">
                {promptEditing.resolved_model}
              </span>
              <span className="text-[10px] text-zinc-500">
                {promptText.length} characters
              </span>
            </div>
            <div>
              <label htmlFor="prompt-text" className={LABEL_CLASS}>
                Prompt text
              </label>
              <textarea
                id="prompt-text"
                rows={18}
                maxLength={50000}
                value={promptText}
                onChange={(event) => setPromptText(event.target.value)}
                className={cn(TEXTAREA_CLASS, "font-mono text-xs leading-relaxed")}
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Minimum 20 characters, maximum 50,000. Changes apply to future
                runs only.
              </p>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

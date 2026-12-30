"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  History,
  Link2,
  Pencil,
  PlayCircle,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import {
  AdminButton,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  Notice,
  Panel,
  StatusPill,
} from "@/components/admin/ui";
import { useAdminData } from "@/hooks/use-admin-data";
import { AdminApiError, adminApi } from "@/lib/admin-api";
import {
  formatDateTime,
  formatDurationMs,
  formatRelativeTime,
  humanize,
  truncate,
} from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type {
  ArticleReviewPayload,
  ArticleSection,
  JsonObject,
} from "@/types/admin";

type TabKey = "content" | "evidence" | "checks" | "history";
type ActionType = "approve" | "reject" | "revision" | "hold" | "publish";

const TABS: { key: TabKey; label: string }[] = [
  { key: "content", label: "Content" },
  { key: "evidence", label: "Sources & evidence" },
  { key: "checks", label: "Research & checks" },
  { key: "history", label: "History" },
];

const ACTION_CONFIG: Record<
  ActionType,
  {
    title: string;
    description: string;
    button: string;
    path: string;
    variant: "primary" | "success" | "danger" | "warning";
    requireComments?: boolean;
    placeholder?: string;
  }
> = {
  approve: {
    title: "Approve article",
    description:
      "Approval marks the article ready for publication. It does not publish it automatically; publishing is a separate explicit action.",
    button: "Approve",
    path: "approve",
    variant: "success",
    placeholder: "Optional approval notes…",
  },
  reject: {
    title: "Reject article",
    description:
      "Rejecting ends this article's path to publication. Provide a clear reason for the audit trail.",
    button: "Reject",
    path: "reject",
    variant: "danger",
    requireComments: true,
    placeholder: "Why is this article being rejected?",
  },
  revision: {
    title: "Request revision",
    description:
      "Send the article back for another editorial pass. Describe exactly what must change.",
    button: "Request revision",
    path: "revision",
    variant: "warning",
    requireComments: true,
    placeholder: "What should the writing agent revise?",
  },
  hold: {
    title: "Place article on hold",
    description:
      "Holding pauses the workflow so the article can be revisited later without approving or rejecting it.",
    button: "Place on hold",
    path: "hold",
    variant: "warning",
    requireComments: true,
    placeholder: "Why is this article being held?",
  },
  publish: {
    title: "Publish article",
    description:
      "This makes the article immediately visible on the public NewsForge site. This action cannot be undone from Mission Control.",
    button: "Publish now",
    path: "publish",
    variant: "primary",
  },
};

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400";

function JsonDetails({
  label,
  value,
}: {
  label: string;
  value: unknown;
}) {
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && Object.keys(value as object).length === 0) {
    return null;
  }
  if (Array.isArray(value) && value.length === 0) return null;
  return (
    <details className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs">
      <summary className="cursor-pointer select-none text-slate-400 hover:text-slate-200">
        {label}
      </summary>
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-300">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

function StringList({
  items,
  emptyLabel = "None recorded",
  tone = "default",
}: {
  items: unknown[] | undefined | null;
  emptyLabel?: string;
  tone?: "default" | "warning" | "danger";
}) {
  const list = (items ?? []).map((item) =>
    typeof item === "string" ? item : JSON.stringify(item)
  );
  if (list.length === 0) {
    return <p className="text-xs text-slate-500">{emptyLabel}</p>;
  }
  const marker =
    tone === "danger"
      ? "text-red-400"
      : tone === "warning"
        ? "text-amber-400"
        : "text-slate-500";
  return (
    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
      {list.map((item, index) => (
        <li key={index} className="flex gap-2">
          <span className={cn("mt-0.5 shrink-0", marker)}>•</span>
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function serializeSections(sections: ArticleSection[]): ArticleSection[] {
  return sections
    .map((section) => {
      const heading =
        typeof section.heading === "string" ? section.heading.trim() : "";
      const paragraphs = (Array.isArray(section.paragraphs) ? section.paragraphs : [])
        .map((paragraph) => String(paragraph).trim())
        .filter((paragraph) => paragraph.length > 0);
      const rest: ArticleSection = { ...section };
      delete rest.heading;
      delete rest.paragraphs;
      return { ...rest, heading, paragraphs };
    })
    .filter((section) => section.heading !== "" || (section.paragraphs?.length ?? 0) > 0);
}

function normalizeSections(content: JsonObject | undefined): ArticleSection[] {
  const raw = content && Array.isArray(content.sections) ? content.sections : [];
  return raw.map((item) => {
    const source = (item ?? {}) as ArticleSection;
    return {
      ...source,
      heading: typeof source.heading === "string" ? source.heading : "",
      paragraphs: Array.isArray(source.paragraphs)
        ? source.paragraphs.map((p) => String(p))
        : [],
    };
  });
}

export default function ApprovalDetailPage() {
  const params = useParams<{ article_id: string }>();
  const articleId = params?.article_id;
  const { data, loading, error, reload } = useAdminData<ArticleReviewPayload>(
    articleId ? `/approvals/${articleId}` : null
  );
  const { permissions, csrfToken } = useAdminAuth();
  const [tab, setTab] = useState<TabKey>("content");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modal, setModal] = useState<ActionType | null>(null);
  const [comments, setComments] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editSeoTitle, setEditSeoTitle] = useState("");
  const [editSeoDescription, setEditSeoDescription] = useState("");
  const [editFeaturedImage, setEditFeaturedImage] = useState("");
  const [editSourceUrls, setEditSourceUrls] = useState("");
  const [editSections, setEditSections] = useState<ArticleSection[]>([]);
  const [editBaseline, setEditBaseline] = useState<{
    title: string;
    summary: string;
    category: string;
    seoTitle: string;
    seoDescription: string;
    featuredImage: string;
    sourceUrls: string;
    sectionsJson: string;
  } | null>(null);
  const [changeReason, setChangeReason] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sensitiveTopics = useMemo(() => {
    const metadata = data?.story?.metadata ?? {};
    const raw = Array.isArray(metadata.sensitive_topics)
      ? metadata.sensitive_topics
      : metadata.sensitive_topic
        ? [metadata.sensitive_topic]
        : [];
    return raw.map((item) => String(item));
  }, [data]);

  if (!articleId) {
    return <ErrorBanner message="Missing article identifier." />;
  }

  if (loading && !data) {
    return <LoadingState label="Loading review package…" />;
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/approvals"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to approvals
        </Link>
        <ErrorBanner message={error} onRetry={reload} />
      </div>
    );
  }

  if (!data) return null;

  const { article, story, actions } = data;
  const autoPublish = data.auto_publish_after_approval === true;
  const contentSections = normalizeSections(article.content);
  const sectionData = Array.isArray(article.content?.sections)
    ? serializeSections(contentSections)
    : [];

  const canReview = permissions.can_review;

  function openAction(type: ActionType) {
    setComments("");
    setModalError(null);
    setActionError(null);
    setModal(type);
  }

  async function submitAction() {
    if (!modal || submitting) return;
    const config = ACTION_CONFIG[modal];
    if (config.requireComments && !comments.trim()) {
      setModalError("Please add comments before continuing.");
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      await adminApi(`/approvals/${article.id}/${config.path}`, {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
        body:
          modal === "publish"
            ? undefined
            : { comments: comments.trim() || undefined },
      });
      const doneNotice: Record<ActionType, string> = {
        approve: autoPublish
          ? "Article approved and automatically published to the public site."
          : "Article approved. Use Publish when you are ready to make it public.",
        reject: "Article rejected.",
        revision: "Revision requested from the writing agent.",
        hold: "Article placed on hold.",
        publish: "Article published to the public site.",
      };
      setNotice(doneNotice[modal]);
      setModal(null);
      reload();
    } catch (err) {
      setModalError(
        err instanceof AdminApiError ? err.detail : "The action could not be completed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit() {
    const normalized = normalizeSections(article.content);
    const serializedForBaseline = serializeSections(normalized);
    const urlText = (article.source_urls ?? [])
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "url" in item) {
          const value = (item as { url?: unknown }).url;
          return typeof value === "string" ? value : "";
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
    setEditTitle(article.title);
    setEditSummary(article.summary ?? "");
    setEditCategory(article.category ?? "");
    setEditSeoTitle(article.seo_title ?? "");
    setEditSeoDescription(article.seo_description ?? "");
    setEditFeaturedImage(article.featured_image_url ?? "");
    setEditSourceUrls(urlText);
    setEditSections(normalized.map((section) => ({ ...section, paragraphs: [...(section.paragraphs ?? [])] })));
    setEditBaseline({
      title: article.title,
      summary: article.summary ?? "",
      category: article.category ?? "",
      seoTitle: article.seo_title ?? "",
      seoDescription: article.seo_description ?? "",
      featuredImage: article.featured_image_url ?? "",
      sourceUrls: urlText,
      sectionsJson: JSON.stringify(serializedForBaseline),
    });
    setChangeReason("");
    setEditError(null);
    setEditOpen(true);
  }

  function updateSection(index: number, updater: (section: ArticleSection) => ArticleSection) {
    setEditSections((previous) =>
      previous.map((section, i) => (i === index ? updater(section) : section))
    );
  }

  function updateParagraph(sectionIndex: number, paragraphIndex: number, value: string) {
    updateSection(sectionIndex, (section) => ({
      ...section,
      paragraphs: (section.paragraphs ?? []).map((paragraph, i) =>
        i === paragraphIndex ? value : paragraph
      ),
    }));
  }

  function addParagraph(sectionIndex: number) {
    updateSection(sectionIndex, (section) => ({
      ...section,
      paragraphs: [...(section.paragraphs ?? []), ""],
    }));
  }

  function removeParagraph(sectionIndex: number, paragraphIndex: number) {
    updateSection(sectionIndex, (section) => ({
      ...section,
      paragraphs: (section.paragraphs ?? []).filter((_, i) => i !== paragraphIndex),
    }));
  }

  async function saveEdit() {
    if (!editBaseline || saving) return;
    setEditError(null);
    const changes: Record<string, unknown> = {};
    if (editTitle.trim() !== editBaseline.title) changes.title = editTitle.trim();
    if (editSummary !== editBaseline.summary) changes.summary = editSummary;
    if (editCategory.trim() !== editBaseline.category) changes.category = editCategory.trim();
    if (editSeoTitle.trim() !== editBaseline.seoTitle) changes.seo_title = editSeoTitle.trim();
    if (editSeoDescription.trim() !== editBaseline.seoDescription)
      changes.seo_description = editSeoDescription.trim();
    if (editFeaturedImage.trim() !== editBaseline.featuredImage)
      changes.featured_image_url = editFeaturedImage.trim();

    const serializedSections = serializeSections(editSections);
    if (JSON.stringify(serializedSections) !== editBaseline.sectionsJson) {
      changes.content = {
        ...(article.content ?? {}),
        sections: serializedSections,
      };
    }

    const nextUrls = editSourceUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const baselineUrls = editBaseline.sourceUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (JSON.stringify(nextUrls) !== JSON.stringify(baselineUrls)) {
      changes.source_urls = nextUrls;
    }

    if (Object.keys(changes).length === 0) {
      setEditError("Make at least one change before saving.");
      return;
    }
    if (changeReason.trim()) changes.change_reason = changeReason.trim();

    setSaving(true);
    try {
      const result = await adminApi<{
        result?: { revision_number?: number };
      }>(`/articles/${article.id}`, {
        method: "PATCH",
        csrfToken: csrfToken ?? undefined,
        body: changes,
      });
      const revision = result.result?.revision_number;
      setNotice(
        revision
          ? `Manual edit saved as revision ${revision}.`
          : "Manual edit saved."
      );
      setEditOpen(false);
      reload();
    } catch (err) {
      setEditError(
        err instanceof AdminApiError ? err.detail : "Unable to save article changes."
      );
    } finally {
      setSaving(false);
    }
  }

  const modalConfig = modal ? ACTION_CONFIG[modal] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/approvals"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to approvals
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {story ? (
            <Link
              href={`/admin/workflows/${story.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Open workflow
            </Link>
          ) : null}
          {article.published_at && article.status === "published" ? (
            <a
              href={`/article/${article.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/20"
            >
              View public article
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
          <AdminButton variant="ghost" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </AdminButton>
        </div>
      </div>

      {notice ? (
        <Notice tone="success" title="Review action completed">
          {notice}
        </Notice>
      ) : null}
      {actionError ? <ErrorBanner message={actionError} /> : null}

      <Panel className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <StatusPill status={data.current_state} />
              <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Article: {humanize(article.status)}
              </span>
              {article.category ? (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  {humanize(article.category)}
                </span>
              ) : null}
              {story?.priority !== undefined ? (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  Priority {story.priority}
                </span>
              ) : null}
            </div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-white">
              {article.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span>Slug: {article.slug}</span>
              <span>Waiting since {formatRelativeTime(data.waiting_since)}</span>
              <span>Updated {formatRelativeTime(article.updated_at)}</span>
              {article.published_at ? (
                <span>Published {formatDateTime(article.published_at)}</span>
              ) : null}
            </div>
          </div>

          {canReview ? (
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              {actions.can_approve ? (
                <AdminButton
                  variant="success"
                  size="sm"
                  onClick={() => openAction("approve")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </AdminButton>
              ) : null}
              {actions.can_publish ? (
                <AdminButton
                  variant="primary"
                  size="sm"
                  onClick={() => openAction("publish")}
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Publish
                </AdminButton>
              ) : null}
              {actions.can_request_revision ? (
                <AdminButton
                  variant="warning"
                  size="sm"
                  onClick={() => openAction("revision")}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Request revision
                </AdminButton>
              ) : null}
              {actions.can_hold ? (
                <AdminButton
                  variant="outline"
                  size="sm"
                  onClick={() => openAction("hold")}
                >
                  Place on hold
                </AdminButton>
              ) : null}
              {actions.can_reject ? (
                <AdminButton
                  variant="danger"
                  size="sm"
                  onClick={() => openAction("reject")}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </AdminButton>
              ) : null}
              {actions.can_edit ? (
                <AdminButton variant="secondary" size="sm" onClick={openEdit}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </AdminButton>
              ) : null}
              {!actions.can_approve &&
              !actions.can_publish &&
              !actions.can_request_revision &&
              !actions.can_hold &&
              !actions.can_reject &&
              !actions.can_edit ? (
                <span className="text-xs text-slate-500">
                  No review actions available in state {humanize(data.current_state)}.
                </span>
              ) : null}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs text-slate-400">
              Read-only access. Reviewer or administrator role is required to act
              on this article.
            </div>
          )}
        </div>

        {data.risk_warnings.length > 0 ? (
          <div className="mt-4">
            <Notice tone="warning" title="Review warnings">
              <ul className="mt-1 space-y-1">
                {data.risk_warnings.map((warning, index) => (
                  <li key={index} className="flex gap-2">
                    <span className="shrink-0">•</span>
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            </Notice>
          </div>
        ) : null}

        {sensitiveTopics.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-[11px] uppercase tracking-wider text-amber-300">
              Sensitive topics:
            </span>
            {sensitiveTopics.map((topic) => (
              <span
                key={topic}
                className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
              >
                {humanize(topic)}
              </span>
            ))}
          </div>
        ) : null}
      </Panel>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === item.key
                ? "bg-blue-600/20 text-blue-200 ring-1 ring-inset ring-blue-500/30"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            )}
          >
            {item.label}
            {item.key === "evidence" ? (
              <span className="ml-1.5 font-mono text-[10px] opacity-70">
                {data.sources.length}/{data.claims.length}
              </span>
            ) : null}
            {item.key === "checks" ? (
              <span className="ml-1.5 font-mono text-[10px] opacity-70">
                {data.reviews.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === "content" ? (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <Panel className="p-5">
              <h2 className="text-sm font-semibold text-white">Summary</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                {article.summary || "No summary provided."}
              </p>
              {story ? (
                <div className="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
                  <span className="text-slate-500">Story headline: </span>
                  {story.headline}
                  {story.description ? (
                    <p className="mt-1 text-slate-500">{story.description}</p>
                  ) : null}
                </div>
              ) : null}
            </Panel>

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Article body</h2>
              <span className="text-[11px] text-slate-500">
                {sectionData.length} section{sectionData.length === 1 ? "" : "s"}
              </span>
            </div>
            {sectionData.length === 0 ? (
              <EmptyState
                title="No structured sections"
                description="This article has no sections in its content JSON. Open the Raw data tab below for the complete payload."
                icon={FileText}
              />
            ) : (
              <div className="space-y-4">
                {sectionData.map((section, index) => (
                  <Panel key={index} className="p-5">
                    {section.heading ? (
                      <h3 className="text-lg font-semibold text-white">
                        {section.heading}
                      </h3>
                    ) : null}
                    <div className="mt-3 space-y-3">
                      {(section.paragraphs ?? []).map((paragraph, pIndex) => (
                        <p
                          key={pIndex}
                          className="whitespace-pre-wrap text-sm leading-7 text-slate-300"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </Panel>
                ))}
              </div>
            )}

            <Panel className="p-4">
              <JsonDetails label="Raw article content JSON" value={article.content} />
              <div className="mt-2">
                <JsonDetails
                  label="SEO metadata"
                  value={article.seo_metadata}
                />
              </div>
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel className="p-4">
              <h2 className="text-sm font-semibold text-white">Metadata</h2>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Article ID</dt>
                  <dd className="truncate font-mono text-[10px] text-slate-300">
                    {article.id}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Story ID</dt>
                  <dd className="truncate font-mono text-[10px] text-slate-300">
                    {article.story_id ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Category</dt>
                  <dd className="text-slate-300">{article.category ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Created</dt>
                  <dd className="text-right text-slate-300">
                    {formatDateTime(article.created_at)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Updated</dt>
                  <dd className="text-right text-slate-300">
                    {formatDateTime(article.updated_at)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">SEO title</dt>
                  <dd className="max-w-[65%] text-right text-slate-300">
                    {article.seo_title ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">SEO description</dt>
                  <dd className="max-w-[65%] text-right text-slate-300">
                    {article.seo_description ?? "—"}
                  </dd>
                </div>
              </dl>
            </Panel>

            <Panel className="p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Link2 className="h-4 w-4 text-slate-400" />
                Source URLs
              </h2>
              {article.source_urls.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No source URLs attached.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {article.source_urls.map((entry, index) => {
                    const url =
                      typeof entry === "string"
                        ? entry
                        : entry && typeof entry === "object" && "url" in entry
                          ? String((entry as { url?: unknown }).url ?? "")
                          : "";
                    if (!url) return null;
                    return (
                      <li key={index} className="text-xs">
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all text-blue-400 hover:text-blue-300 hover:underline"
                        >
                          {url}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            {article.featured_image_url ? (
              <Panel className="p-4">
                <h2 className="text-sm font-semibold text-white">Featured image</h2>
                <a
                  href={article.featured_image_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 block break-all text-xs text-blue-400 hover:underline"
                >
                  {article.featured_image_url}
                </a>
              </Panel>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "evidence" ? (
        <div className="space-y-6">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <SearchCheck className="h-4 w-4 text-sky-400" />
                Research sources
              </h2>
              <span className="text-[11px] text-slate-500">
                {data.sources.length} source{data.sources.length === 1 ? "" : "s"}
              </span>
            </div>
            {data.sources.length === 0 ? (
              <EmptyState
                title="No sources attached"
                description="No research source rows were linked to this story."
              />
            ) : (
              <div className="grid gap-3 xl:grid-cols-2">
                {data.sources.map((source) => (
                  <Panel key={source.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-blue-300 hover:text-blue-200 hover:underline"
                      >
                        {source.title}
                      </a>
                      <div className="flex shrink-0 flex-wrap justify-end gap-1">
                        {typeof source.relevance_score === "number" ? (
                          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                            Relevance {source.relevance_score.toFixed(2)}
                          </span>
                        ) : null}
                        {source.cited_in_article ? (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                            Cited
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                      {source.publisher || source.source_name ? (
                        <span>{source.publisher ?? source.source_name}</span>
                      ) : null}
                      {source.published_at ? (
                        <span>Published {formatDateTime(source.published_at)}</span>
                      ) : null}
                      {source.fetched_at ? (
                        <span>Fetched {formatRelativeTime(source.fetched_at)}</span>
                      ) : null}
                    </div>
                    {source.summary ? (
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">
                        {truncate(source.summary, 400)}
                      </p>
                    ) : null}
                    {source.citation_note ? (
                      <p className="mt-2 rounded border border-slate-800 bg-slate-950/50 px-2.5 py-2 text-[11px] italic text-slate-400">
                        {source.citation_note}
                      </p>
                    ) : null}
                    <div className="mt-2 break-all font-mono text-[10px] text-slate-600">
                      {source.url}
                    </div>
                  </Panel>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ClipboardCheck className="h-4 w-4 text-emerald-400" />
                Claim ledger
              </h2>
              <span className="text-[11px] text-slate-500">
                {data.claims.length} claim{data.claims.length === 1 ? "" : "s"}
              </span>
            </div>
            {data.claims.length === 0 ? (
              <EmptyState
                title="No claims recorded"
                description="No claim-evidence ledger entries exist for this story."
              />
            ) : (
              <div className="space-y-3">
                {data.claims.map((claim) => (
                  <Panel key={claim.id} className="p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={claim.status} />
                      {claim.claim_type ? (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                          {humanize(claim.claim_type)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-200">
                      {claim.claim_text}
                    </p>
                    {claim.evidence.length === 0 ? (
                      <p className="mt-2 text-xs text-amber-300">
                        No supporting evidence attached.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {claim.evidence.map((evidence) => (
                          <div
                            key={evidence.id}
                            className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <a
                                href={evidence.source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs font-medium text-blue-300 hover:underline"
                              >
                                {evidence.source_title ?? evidence.source_url}
                              </a>
                              <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                                <span>{humanize(evidence.evidence_type)}</span>
                                {typeof evidence.confidence_score === "number" ? (
                                  <span>
                                    confidence {evidence.confidence_score.toFixed(2)}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            {evidence.supporting_excerpt ? (
                              <blockquote className="mt-2 border-l-2 border-slate-700 pl-2.5 text-xs italic leading-relaxed text-slate-300">
                                “{evidence.supporting_excerpt}”
                              </blockquote>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </Panel>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {tab === "checks" ? (
        <div className="space-y-6">
          <Panel className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <SearchCheck className="h-4 w-4 text-sky-400" />
                Research findings
              </h2>
              {data.research && data.research.confidence_score !== null ? (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                  Confidence {data.research.confidence_score.toFixed(2)}
                </span>
              ) : null}
            </div>
            {!data.research ? (
              <p className="mt-3 text-xs text-slate-500">
                No research record is attached to this story.
              </p>
            ) : (
              <div className="mt-4 space-y-4 text-xs">
                {data.research.findings.topic ? (
                  <div>
                    <div className={LABEL_CLASS}>Topic</div>
                    <div className="text-slate-200">
                      {data.research.findings.topic}
                    </div>
                  </div>
                ) : null}
                {data.research.findings.summary ? (
                  <div>
                    <div className={LABEL_CLASS}>Summary</div>
                    <p className="whitespace-pre-wrap leading-relaxed text-slate-300">
                      {data.research.findings.summary}
                    </p>
                  </div>
                ) : null}
                {data.research.findings.recommended_angle ? (
                  <div>
                    <div className={LABEL_CLASS}>Recommended angle</div>
                    <p className="leading-relaxed text-slate-300">
                      {data.research.findings.recommended_angle}
                    </p>
                  </div>
                ) : null}
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <div className={LABEL_CLASS}>Key facts</div>
                    <StringList
                      items={data.research.findings.key_facts}
                      emptyLabel="No key facts recorded."
                    />
                  </div>
                  <div>
                    <div className={LABEL_CLASS}>Unverified claims</div>
                    <StringList
                      items={data.research.findings.unverified_claims}
                      emptyLabel="None recorded."
                      tone="warning"
                    />
                  </div>
                  <div>
                    <div className={LABEL_CLASS}>Missing information</div>
                    <StringList
                      items={data.research.findings.missing_information}
                      emptyLabel="None recorded."
                      tone="warning"
                    />
                  </div>
                  <div>
                    <div className={LABEL_CLASS}>Contradictions</div>
                    <StringList
                      items={data.research.findings.contradictions}
                      emptyLabel="None recorded."
                      tone="danger"
                    />
                  </div>
                </div>
                <JsonDetails
                  label="Validation details"
                  value={data.research.findings.validation}
                />
                <JsonDetails
                  label="Full research findings JSON"
                  value={data.research.findings}
                />
              </div>
            )}
          </Panel>

          <Panel className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Fact-check report
              </h2>
              {data.fact_check ? (
                <div className="flex flex-wrap gap-1.5">
                  <StatusPill status={data.fact_check.decision} />
                  {data.fact_check.risk_level ? (
                    <StatusPill
                      status={data.fact_check.risk_level}
                      label={`Risk: ${humanize(data.fact_check.risk_level)}`}
                      dot={false}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
            {!data.fact_check ? (
              <p className="mt-3 text-xs text-slate-500">
                No fact-check report exists for this story.
              </p>
            ) : (
              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <div className={LABEL_CLASS}>Verified claims</div>
                  {data.fact_check.report.verified_claims &&
                  data.fact_check.report.verified_claims.length > 0 ? (
                    <div className="space-y-2">
                      {data.fact_check.report.verified_claims.map((claim, index) => (
                        <div
                          key={index}
                          className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusPill
                              status={claim.status}
                              label={humanize(claim.status)}
                            />
                            <span className="text-slate-200">{claim.claim}</span>
                          </div>
                          {claim.evidence_excerpt ? (
                            <blockquote className="mt-2 border-l-2 border-slate-700 pl-2.5 italic leading-relaxed text-slate-400">
                              “{claim.evidence_excerpt}”
                            </blockquote>
                          ) : null}
                          {claim.notes ? (
                            <p className="mt-1.5 text-slate-400">{claim.notes}</p>
                          ) : null}
                          {claim.evidence_url ? (
                            <a
                              href={claim.evidence_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1.5 block break-all text-blue-400 hover:underline"
                            >
                              {claim.evidence_url}
                            </a>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-500">No verified claim entries.</p>
                  )}
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <div className={LABEL_CLASS}>Unsupported claims</div>
                    <StringList
                      items={data.fact_check.report.unsupported_claims}
                      emptyLabel="None recorded."
                      tone="warning"
                    />
                  </div>
                  <div>
                    <div className={LABEL_CLASS}>Recommendations</div>
                    <StringList
                      items={data.fact_check.report.recommendations}
                      emptyLabel="None recorded."
                    />
                  </div>
                </div>
                {data.fact_check.report.contradictions &&
                data.fact_check.report.contradictions.length > 0 ? (
                  <div>
                    <div className={LABEL_CLASS}>Contradictions</div>
                    <div className="space-y-2">
                      {data.fact_check.report.contradictions.map((item, index) => (
                        <div
                          key={index}
                          className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-red-100"
                        >
                          <div>{item.description ?? JSON.stringify(item)}</div>
                          {item.source_urls && item.source_urls.length > 0 ? (
                            <ul className="mt-1.5 space-y-1">
                              {item.source_urls.map((url) => (
                                <li key={url} className="break-all text-[10px]">
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-blue-300 hover:underline"
                                  >
                                    {url}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <JsonDetails
                  label="Full fact-check report JSON"
                  value={data.fact_check.report}
                />
              </div>
            )}
          </Panel>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Editorial reviews</h2>
              <span className="text-[11px] text-slate-500">
                {data.reviews.length} review{data.reviews.length === 1 ? "" : "s"}
              </span>
            </div>
            {data.reviews.length === 0 ? (
              <EmptyState
                title="No editorial reviews"
                description="QA and editorial review results will appear here."
              />
            ) : (
              <div className="space-y-3">
                {data.reviews.map((review) => (
                  <Panel key={review.id} className="p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={review.decision} />
                      <span className="text-xs font-medium text-slate-200">
                        {humanize(review.review_type)}
                      </span>
                      {review.score !== null ? (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                          Score {review.score}
                        </span>
                      ) : null}
                      {review.requires_human_review ? (
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                          Human review required
                        </span>
                      ) : null}
                      <span className="ml-auto text-[10px] text-slate-500">
                        {formatDateTime(review.created_at)}
                      </span>
                    </div>
                    <div className="mt-3 space-y-3 text-xs">
                      {review.report.rationale ? (
                        <p className="leading-relaxed text-slate-300">
                          {review.report.rationale}
                        </p>
                      ) : null}
                      {review.report.issues && review.report.issues.length > 0 ? (
                        <div>
                          <div className={LABEL_CLASS}>Issues</div>
                          <StringList items={review.report.issues} tone="warning" />
                        </div>
                      ) : null}
                      {review.report.revision_instructions &&
                      review.report.revision_instructions.length > 0 ? (
                        <div>
                          <div className={LABEL_CLASS}>Revision instructions</div>
                          <StringList items={review.report.revision_instructions} />
                        </div>
                      ) : null}
                      {review.report.conflicting_findings &&
                      review.report.conflicting_findings.length > 0 ? (
                        <div>
                          <div className={LABEL_CLASS}>Conflicting findings</div>
                          <StringList
                            items={review.report.conflicting_findings}
                            tone="danger"
                          />
                        </div>
                      ) : null}
                      {review.report.workflow_notes ? (
                        <div>
                          <div className={LABEL_CLASS}>Workflow notes</div>
                          <p className="text-slate-300">{review.report.workflow_notes}</p>
                        </div>
                      ) : null}
                      {review.report.checks &&
                      Object.keys(review.report.checks).length > 0 ? (
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {Object.entries(review.report.checks).map(([key, value]) => (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/40 px-2.5 py-1.5"
                            >
                              <span className="text-slate-500">{humanize(key)}</span>
                              <StatusPill status={value} label={humanize(value)} />
                            </div>
                          ))}
                        </div>
                      ) : null}
                      <JsonDetails label="Full review report JSON" value={review.report} />
                    </div>
                  </Panel>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {tab === "history" ? (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel className="p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <History className="h-4 w-4 text-slate-400" />
                Workflow transitions
              </h2>
              {data.transitions.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No transitions recorded.</p>
              ) : (
                <ol className="mt-4 space-y-4">
                  {data.transitions.map((transition) => (
                    <li key={transition.id} className="relative border-l border-slate-800 pl-4">
                      <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-blue-500" />
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-400">
                          {transition.from_state ? humanize(transition.from_state) : "Start"}
                        </span>
                        <span className="text-slate-600">→</span>
                        <StatusPill status={transition.to_state} />
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {formatDateTime(transition.created_at)} ·{" "}
                        {humanize(transition.actor_type)}
                        {transition.actor_id ? ` (${transition.actor_id})` : ""}
                      </div>
                      {transition.reason ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          {transition.reason}
                        </p>
                      ) : null}
                      <div className="mt-1.5">
                        <JsonDetails label="Transition details" value={transition.details} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            <div className="space-y-6">
              <Panel className="p-5">
                <h2 className="text-sm font-semibold text-white">Human approvals</h2>
                {data.approvals.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No human decisions recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {data.approvals.map((approval) => (
                      <div
                        key={approval.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusPill status={approval.decision} />
                          <span className="text-[10px] text-slate-500">
                            {formatDateTime(approval.created_at)}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          Reviewer: {approval.reviewer_id ?? "—"}
                        </div>
                        {approval.comments ? (
                          <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-300">
                            {approval.comments}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="p-5">
                <h2 className="text-sm font-semibold text-white">Revisions</h2>
                {data.revisions.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No revisions yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.revisions.map((revision) => (
                      <div
                        key={revision.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-200">
                            Revision {revision.revision_number}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {formatDateTime(revision.created_at)}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-400">{revision.title}</div>
                        {revision.change_reason ? (
                          <div className="mt-1 text-[11px] text-slate-500">
                            Reason: {revision.change_reason}
                          </div>
                        ) : null}
                        <div className="mt-2">
                          <JsonDetails label="Revision content" value={revision.content} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          </div>

          <Panel className="overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3.5">
              <h2 className="text-sm font-semibold text-white">Agent runs for this story</h2>
            </div>
            {data.agent_runs.length === 0 ? (
              <p className="px-4 py-5 text-xs text-slate-500">No agent runs recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Agent</th>
                      <th className="px-4 py-2.5 font-medium">Task</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Started</th>
                      <th className="px-4 py-2.5 font-medium">Finished</th>
                      <th className="px-4 py-2.5 font-medium">Duration</th>
                      <th className="px-4 py-2.5 font-medium">Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data.agent_runs.map((run) => (
                      <tr key={run.id} className="text-slate-300">
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {run.agent_name ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          {humanize(run.task_type)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <StatusPill status={run.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                          {formatDateTime(run.started_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                          {formatDateTime(run.finished_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-400">
                          {formatDurationMs(
                            run.started_at && run.finished_at
                              ? new Date(run.finished_at).getTime() -
                                  new Date(run.started_at).getTime()
                              : null
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-2.5 text-red-300">
                          {run.error_message ? truncate(run.error_message, 160) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      ) : null}

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!submitting) setModal(null);
        }}
        title={modalConfig?.title ?? ""}
        description={
          modalConfig
            ? modal === "approve" && autoPublish
              ? "Auto-publish after approval is enabled. Approving this article immediately publishes it to the public site."
              : modalConfig.description
            : undefined
        }
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setModal(null)}
              disabled={submitting}
            >
              Cancel
            </AdminButton>
            <AdminButton
              variant={modalConfig?.variant ?? "primary"}
              loading={submitting}
              onClick={submitAction}
            >
              {modalConfig?.button ?? "Confirm"}
            </AdminButton>
          </>
        }
      >
        {modalConfig ? (
          <div className="space-y-4">
            {modalError ? <ErrorBanner message={modalError} /> : null}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
              Article:{" "}
              <span className="font-medium text-slate-100">{article.title}</span>
              <div className="mt-1">
                Current state:{" "}
                <span className="text-slate-200">{humanize(data.current_state)}</span>
              </div>
            </div>
            {modal === "approve" && autoPublish ? (
              <Notice tone="warning">
                Auto-publish is enabled. Approving will immediately publish this
                article to the public site.
              </Notice>
            ) : null}
            {modal !== "publish" ? (
              <div>
                <label htmlFor="action-comments" className={LABEL_CLASS}>
                  Comments {modalConfig.requireComments ? "(required)" : "(optional)"}
                </label>
                <textarea
                  id="action-comments"
                  rows={4}
                  maxLength={4000}
                  value={comments}
                  onChange={(event) => setComments(event.target.value)}
                  placeholder={modalConfig.placeholder ?? "Add notes for the audit trail…"}
                  className={INPUT_CLASS}
                />
                <div className="mt-1 text-right text-[10px] text-slate-600">
                  {comments.length}/4000
                </div>
              </div>
            ) : (
              <Notice tone="warning">
                Publishing is an explicit, irreversible public action. The article
                will appear on the public site immediately.
              </Notice>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => {
          if (!saving) setEditOpen(false);
        }}
        title="Edit article"
        description="Manual edits create a revision and are recorded in the audit log. Only changed fields are saved."
        width="max-w-4xl"
        footer={
          <>
            <AdminButton
              variant="ghost"
              onClick={() => setEditOpen(false)}
              disabled={saving}
            >
              Cancel
            </AdminButton>
            <AdminButton loading={saving} onClick={saveEdit}>
              Save changes
            </AdminButton>
          </>
        }
      >
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
          {editError ? <ErrorBanner message={editError} /> : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label htmlFor="edit-title" className={LABEL_CLASS}>
                Title
              </label>
              <input
                id="edit-title"
                type="text"
                maxLength={300}
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="edit-summary" className={LABEL_CLASS}>
                Summary
              </label>
              <textarea
                id="edit-summary"
                rows={3}
                maxLength={5000}
                value={editSummary}
                onChange={(event) => setEditSummary(event.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="edit-category" className={LABEL_CLASS}>
                Category
              </label>
              <input
                id="edit-category"
                type="text"
                maxLength={100}
                value={editCategory}
                onChange={(event) => setEditCategory(event.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="edit-featured" className={LABEL_CLASS}>
                Featured image URL
              </label>
              <input
                id="edit-featured"
                type="url"
                maxLength={2000}
                value={editFeaturedImage}
                onChange={(event) => setEditFeaturedImage(event.target.value)}
                placeholder="https://…"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="edit-seo-title" className={LABEL_CLASS}>
                SEO title
              </label>
              <input
                id="edit-seo-title"
                type="text"
                maxLength={300}
                value={editSeoTitle}
                onChange={(event) => setEditSeoTitle(event.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="edit-seo-description" className={LABEL_CLASS}>
                SEO description
              </label>
              <textarea
                id="edit-seo-description"
                rows={2}
                maxLength={500}
                value={editSeoDescription}
                onChange={(event) => setEditSeoDescription(event.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className={cn(LABEL_CLASS, "mb-0")}>Article sections</span>
              <AdminButton
                variant="outline"
                size="sm"
                type="button"
                onClick={() =>
                  setEditSections((previous) => [
                    ...previous,
                    { heading: "", paragraphs: [""] },
                  ])
                }
              >
                Add section
              </AdminButton>
            </div>
            {editSections.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 px-4 py-6 text-center text-xs text-slate-500">
                No sections. Add one to start building the article body.
              </div>
            ) : (
              <div className="space-y-3">
                {editSections.map((section, sectionIndex) => (
                  <div
                    key={sectionIndex}
                    className="rounded-lg border border-slate-800 bg-slate-950/40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                        Section {sectionIndex + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditSections((previous) =>
                            previous.filter((_, i) => i !== sectionIndex)
                          )
                        }
                        className="rounded px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10"
                      >
                        Remove section
                      </button>
                    </div>
                    <input
                      type="text"
                      value={section.heading ?? ""}
                      onChange={(event) =>
                        updateSection(sectionIndex, (current) => ({
                          ...current,
                          heading: event.target.value,
                        }))
                      }
                      placeholder="Section heading"
                      className={cn(INPUT_CLASS, "mt-2 font-medium")}
                    />
                    <div className="mt-2 space-y-2">
                      {(section.paragraphs ?? []).map((paragraph, paragraphIndex) => (
                        <div key={paragraphIndex} className="flex items-start gap-2">
                          <textarea
                            rows={3}
                            value={paragraph}
                            onChange={(event) =>
                              updateParagraph(
                                sectionIndex,
                                paragraphIndex,
                                event.target.value
                              )
                            }
                            placeholder={`Paragraph ${paragraphIndex + 1}`}
                            className={INPUT_CLASS}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              removeParagraph(sectionIndex, paragraphIndex)
                            }
                            className="mt-1 shrink-0 rounded px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10"
                            aria-label={`Remove paragraph ${paragraphIndex + 1}`}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => addParagraph(sectionIndex)}
                      className="mt-2 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
                    >
                      Add paragraph
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="edit-sources" className={LABEL_CLASS}>
              Source URLs (one per line)
            </label>
            <textarea
              id="edit-sources"
              rows={4}
              value={editSourceUrls}
              onChange={(event) => setEditSourceUrls(event.target.value)}
              placeholder="https://example.com/source"
              className={cn(INPUT_CLASS, "font-mono text-xs")}
            />
          </div>

          <div>
            <label htmlFor="edit-reason" className={LABEL_CLASS}>
              Change reason
            </label>
            <input
              id="edit-reason"
              type="text"
              maxLength={2000}
              value={changeReason}
              onChange={(event) => setChangeReason(event.target.value)}
              placeholder="Why was this article edited? (recorded in audit log)"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

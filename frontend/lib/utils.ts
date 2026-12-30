import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getSiteUrl(): string {
  const configured =
    process.env.SITE_URL ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    "http://localhost:3000";
  return configured.replace(/\/+$/, "");
}

export function absoluteUrl(path: string): string {
  const base = getSiteUrl();
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function categoryHref(slug: string | null | undefined): string {
  const canonical = (slug || "general").toLowerCase();
  if (canonical === "artificial-intelligence" || canonical === "ai") {
    return "/category/ai";
  }
  return `/category/${encodeURIComponent(canonical)}`;
}

export function categoryLabel(slug: string | null | undefined): string {
  const canonical = (slug || "general").toLowerCase();
  const labels: Record<string, string> = {
    "artificial-intelligence": "Artificial Intelligence",
    ai: "Artificial Intelligence",
    technology: "Technology",
    tech: "Technology",
    business: "Business",
    science: "Science",
    world: "World",
    politics: "Politics",
    health: "Health",
    sports: "Sports",
    entertainment: "Entertainment",
    general: "General",
  };
  return labels[canonical] ?? canonical.replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function articleHref(slug: string): string {
  return `/article/${encodeURIComponent(slug)}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

export function isoDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

export function sourceDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function clampPage(value: string | string[] | undefined, fallback = 1): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, 10000);
}

export function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

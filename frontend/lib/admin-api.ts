export class AdminApiError extends Error {
  status: number;
  detail: string;
  body: unknown;

  constructor(status: number, detail: string, body?: unknown) {
    super(detail);
    this.name = "AdminApiError";
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}

interface AdminRequestOptions {
  method?: string;
  body?: unknown;
  csrfToken?: string;
  signal?: AbortSignal;
}

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const pairs = document.cookie.split(";");
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    if (index === -1) continue;
    const name = pair.slice(0, index).trim();
    if (name === "nf_csrf_token") {
      return decodeURIComponent(pair.slice(index + 1).trim());
    }
  }
  return null;
}

function extractDetail(data: unknown, fallback: string): string {
  if (typeof data === "string" && data.trim()) return data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    const detail = record.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (item && typeof item === "object") {
            const message = (item as Record<string, unknown>).msg;
            if (typeof message === "string") return message;
          }
          return JSON.stringify(item);
        })
        .join("; ");
    }
    if (detail && typeof detail === "object") return JSON.stringify(detail);
  }
  return fallback;
}

export async function adminApi<T>(
  path: string,
  options: AdminRequestOptions = {}
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = { Accept: "application/json" };
  const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (mutating) {
    const csrf = options.csrfToken ?? readCsrfCookie();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method,
      headers,
      credentials: "include",
      cache: "no-store",
      signal: options.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AdminApiError(
      0,
      error instanceof Error ? error.message : "Network request failed"
    );
  }
  const text = await response.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    throw new AdminApiError(
      response.status,
      extractDetail(data, response.statusText || "Request failed"),
      data
    );
  }
  return data as T;
}

export function adminStreamUrl(path: string): string {
  return `/api/admin${path}`;
}

import type {
  ArticleDetail,
  ArticleListResponse,
  ArticleSummary,
  CategoryArticlesResponse,
  CategoryListResponse,
  PublicVideo,
  PublicVideoList,
} from "@/types";

export function getApiUrl(): string {
  return (process.env.NEWSFORGE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
}

const DEFAULT_REVALIDATE = 60;

interface RequestOptions {
  revalidate?: number;
  noStore?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T | null> {
  const url = `${getApiUrl()}${path}`;
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      ...(options.noStore
        ? { cache: "no-store" as const }
        : { next: { revalidate: options.revalidate ?? DEFAULT_REVALIDATE } }),
    });

    if (!response.ok) {
      if (response.status !== 404) {
        console.error(`Public API request failed (${response.status}): ${path}`);
      }
      return null;
    }

    return (await response.json()) as T;
  } catch (error) {
    console.error(`Public API request error: ${path}`, error);
    return null;
  }
}

function emptyPage(page: number, limit: number): ArticleListResponse {
  return { items: [], page, limit, total: 0, total_pages: 0 };
}

export async function getLatestArticles(
  page = 1,
  limit = 12
): Promise<ArticleListResponse> {
  const data = await request<ArticleListResponse>(
    `/api/v1/public/articles?page=${page}&limit=${limit}`
  );
  return data ?? emptyPage(page, limit);
}

export async function getFeatured(limit = 5): Promise<ArticleSummary[]> {
  const data = await request<ArticleListResponse>(
    `/api/v1/public/featured?limit=${limit}`
  );
  return data?.items ?? [];
}

export async function getTrending(limit = 6): Promise<ArticleSummary[]> {
  const data = await request<ArticleListResponse>(
    `/api/v1/public/trending?limit=${limit}`
  );
  return data?.items ?? [];
}

export async function getCategories(): Promise<CategoryListResponse> {
  const data = await request<CategoryListResponse>("/api/v1/public/categories");
  return data ?? { items: [] };
}

export async function getCategory(
  slug: string,
  page = 1,
  limit = 12
): Promise<CategoryArticlesResponse | null> {
  return request<CategoryArticlesResponse>(
    `/api/v1/public/categories/${encodeURIComponent(slug)}?page=${page}&limit=${limit}`
  );
}

export async function searchArticles(
  query: string,
  page = 1,
  limit = 12
): Promise<ArticleListResponse> {
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    limit: String(limit),
  });
  const data = await request<ArticleListResponse>(
    `/api/v1/public/search?${params.toString()}`,
    { noStore: true }
  );
  return data ?? emptyPage(page, limit);
}

export async function getArticle(slug: string): Promise<ArticleDetail | null> {
  return request<ArticleDetail>(
    `/api/v1/public/articles/${encodeURIComponent(slug)}`
  );
}

export async function getRelated(articleId: string, limit = 3): Promise<ArticleSummary[]> {
  const data = await request<ArticleSummary[]>(
    `/api/v1/public/related/${encodeURIComponent(articleId)}?limit=${limit}`
  );
  return data ?? [];
}

export async function getVideos(format?: "SHORT" | "LONG"): Promise<PublicVideoList> {
  const query = format ? `?format=${format}` : "";
  const data = await request<PublicVideoList>(
    `/api/v1/public/videos${query}`,
    { noStore: true }
  );
  return data ?? { items: [], total: 0 };
}

export async function getVideo(slug: string): Promise<PublicVideo | null> {
  return request<PublicVideo>(
    `/api/v1/public/videos/${encodeURIComponent(slug)}`,
    { noStore: true }
  );
}

export async function getAllPublishedForSitemap(maxPages = 10): Promise<ArticleSummary[]> {
  const first = await getLatestArticles(1, 24);
  const items = [...first.items];
  const pages = Math.min(first.total_pages, maxPages);
  for (let page = 2; page <= pages; page += 1) {
    const next = await getLatestArticles(page, 24);
    items.push(...next.items);
  }
  return items;
}

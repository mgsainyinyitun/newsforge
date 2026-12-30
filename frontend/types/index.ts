export interface ArticleSummary {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  category: string | null;
  category_label: string;
  seo_title: string | null;
  seo_description: string | null;
  featured_image_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  reading_time_minutes: number;
  tags: string[];
  author: string;
}

export interface ContentSection {
  heading?: string;
  paragraphs?: string[];
}

export interface ContentBlock {
  type?: string;
  text?: string;
  level?: number;
  items?: string[];
  attribution?: string;
  heading?: string;
  paragraphs?: string[];
}

export interface ArticleContent {
  sections?: ContentSection[];
  blocks?: ContentBlock[];
  [key: string]: unknown;
}

export interface ImageMetadata {
  provider?: string;
  title?: string;
  creator?: string | null;
  creator_url?: string | null;
  license?: string | null;
  license_version?: string | null;
  license_url?: string | null;
  source?: string | null;
  source_url?: string | null;
  width?: number | null;
  height?: number | null;
  downloaded_at?: string;
  file?: string;
}

export interface ArticleDetail extends ArticleSummary {
  content: ArticleContent | ContentBlock[];
  source_urls: string[];
  image_metadata?: ImageMetadata | null;
}

export interface ArticleListResponse {
  items: ArticleSummary[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface Category {
  slug: string;
  name: string;
  short_name: string;
  description: string;
  count: number;
  aliases: string[];
}

export interface CategoryListResponse {
  items: Category[];
}

export interface CategoryArticlesResponse extends ArticleListResponse {
  category: Category;
}

export interface PublicVideo {
  id: string;
  title: string;
  slug: string;
  format: "SHORT" | "LONG" | string;
  width: number;
  height: number;
  fps: number;
  published_at: string | null;
  video_url: string | null;
  duration_seconds: number | null;
  checksum: string | null;
  poster_url: string | null;
  article: { id: string; title: string; slug: string } | null;
  transcript: string;
  subtitle_url: string | null;
  scenes: number;
  sources: string[];
}

export interface PublicVideoList {
  items: PublicVideo[];
  total: number;
}

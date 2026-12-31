import type { ArticleDetail } from "@/types";

export type NavItem = {
  label: string;
  href: string;
};

export const NAV_CATEGORIES: NavItem[] = [
  { label: "AI", href: "/category/ai" },
  { label: "Technology", href: "/category/technology" },
  { label: "Business", href: "/category/business" },
  { label: "Science", href: "/category/science" },
  { label: "World", href: "/category/world" },
];

export const FOOTER_SECTIONS: NavItem[] = [
  ...NAV_CATEGORIES,
  { label: "Latest", href: "/latest" },
  { label: "Videos", href: "/videos" },
];

export const FOOTER_COMPANY: NavItem[] = [
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Editorial Policy", href: "/editorial-policy" },
];

export const FOOTER_LEGAL: NavItem[] = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms of Use", href: "/terms" },
];

export const HOMEPAGE_SECTIONS: Array<{ slug: string; label: string }> = [
  { slug: "artificial-intelligence", label: "Artificial Intelligence" },
  { slug: "technology", label: "Technology" },
  { slug: "business", label: "Business" },
  { slug: "science", label: "Science" },
  { slug: "world", label: "World" },
];

export function buildArticleJsonLd(article: ArticleDetail, url: string) {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.seo_description || article.summary || "",
    datePublished: article.published_at,
    dateModified: article.updated_at || article.published_at,
    author: {
      "@type": "Organization",
      name: article.author || "Grey Box Editorial Team",
    },
    publisher: {
      "@type": "Organization",
      name: "Grey Box Media",
      url: process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    articleSection: article.category_label,
    keywords: article.tags.join(", "),
  };

  if (article.featured_image_url) {
    const image = article.featured_image_url;
    data.image = [
      /^https?:\/\//i.test(image) ? image : new URL(image, url).toString(),
    ];
  }

  return data;
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

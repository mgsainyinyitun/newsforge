import { getAllPublishedForSitemap } from "@/lib/api";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const articles = await getAllPublishedForSitemap(5);
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const recent = articles.filter((article) => {
    if (!article.published_at) return false;
    const published = new Date(article.published_at).getTime();
    return Number.isFinite(published) && published >= cutoff;
  });

  const urls = recent
    .map((article) => {
      const loc = absoluteUrl(`/article/${article.slug}`);
      return [
        "<url>",
        `<loc>${escapeXml(loc)}</loc>`,
        "<news:news>",
        "<news:publication>",
        "<news:name>Grey Box Media</news:name>",
        "<news:language>en</news:language>",
        "</news:publication>",
        `<news:publication_date>${escapeXml(article.published_at ?? "")}</news:publication_date>`,
        `<news:title>${escapeXml(article.title)}</news:title>`,
        "</news:news>",
        "</url>",
      ].join("");
    })
    .join("");

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ' +
    'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">' +
    urls +
    "</urlset>";

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}

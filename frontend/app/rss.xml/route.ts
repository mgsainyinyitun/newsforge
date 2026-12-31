import { getApiUrl } from "@/lib/api";
import { getSiteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fallbackFeed(): string {
  const site = escapeXml(getSiteUrl());
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "<channel>",
    "<title>Grey Box Media</title>",
    `<link>${site}</link>`,
    "<description>Independent technology, science and world news — researched and explained.</description>",
    "</channel>",
    "</rss>",
  ].join("");
}

export async function GET() {
  try {
    const response = await fetch(`${getApiUrl()}/api/v1/public/rss.xml`, {
      next: { revalidate: 300 },
      headers: { Accept: "application/rss+xml" },
    });

    if (response.ok) {
      const xml = await response.text();
      return new Response(xml, {
        status: 200,
        headers: {
          "Content-Type": "application/rss+xml; charset=utf-8",
          "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        },
      });
    }
  } catch (error) {
    console.error("RSS feed fetch failed", error);
  }

  return new Response(fallbackFeed(), {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}

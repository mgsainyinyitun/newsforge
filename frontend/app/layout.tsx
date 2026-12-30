import type { Metadata, Viewport } from "next";

import "./globals.css";
import { AppChrome } from "@/components/layout/AppChrome";
import { getSiteUrl } from "@/lib/utils";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "NewsForge AI — Independent news, researched and explained",
    template: "%s | NewsForge AI",
  },
  description:
    "Independent technology, artificial intelligence, science and world news — researched, fact-checked and approved by human editors.",
  applicationName: "NewsForge AI",
  authors: [{ name: "NewsForge Editorial Team" }],
  creator: "NewsForge AI",
  publisher: "NewsForge AI",
  alternates: {
    canonical: "/",
    types: {
      "application/rss+xml": [
        { url: "/rss.xml", title: "NewsForge AI RSS Feed" },
      ],
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "NewsForge AI",
    title: "NewsForge AI — Independent news, researched and explained",
    description:
      "Independent technology, artificial intelligence, science and world news — researched, fact-checked and approved by human editors.",
  },
  twitter: {
    card: "summary_large_image",
    title: "NewsForge AI",
    description:
      "Independent technology, artificial intelligence, science and world news — researched and explained.",
  },
  icons: {
    icon: "/favicon.svg",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-950 antialiased">
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}

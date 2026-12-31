import type { Metadata, Viewport } from "next";

import "./globals.css";
import { AppChrome } from "@/components/layout/AppChrome";
import { getSiteUrl } from "@/lib/utils";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Grey Box Media — Independent news, researched and explained",
    template: "%s | Grey Box",
  },
  description:
    "Grey Box Media — independent technology, artificial intelligence, science and world news, researched, fact-checked and approved by human editors.",
  applicationName: "Grey Box",
  authors: [{ name: "Grey Box Editorial Team" }],
  creator: "Grey Box Media",
  publisher: "Grey Box Media",
  alternates: {
    canonical: "/",
    types: {
      "application/rss+xml": [
        { url: "/rss.xml", title: "Grey Box Media RSS Feed" },
      ],
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "Grey Box",
    title: "Grey Box Media — Independent news, researched and explained",
    description:
      "Independent technology, artificial intelligence, science and world news — researched, fact-checked and approved by human editors.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Grey Box Media",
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
  themeColor: "#09090b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-50 antialiased">
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}

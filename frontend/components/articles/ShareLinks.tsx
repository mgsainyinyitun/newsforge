import { Mail, Share2 } from "lucide-react";

import { CopyLinkButton } from "@/components/articles/CopyLinkButton";

interface ShareLinksProps {
  url: string;
  title: string;
}

export function ShareLinks({ url, title }: ShareLinksProps) {
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  const links = [
    {
      label: "Share on X",
      short: "X",
      href: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    },
    {
      label: "Share on Facebook",
      short: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      label: "Share on LinkedIn",
      short: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    },
    {
      label: "Share by email",
      short: "Email",
      href: `mailto:?subject=${encodedTitle}&body=${encodedUrl}`,
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2.5 border-y border-zinc-800 py-4">
      <span className="mr-1 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300">
        <Share2 className="h-4 w-4" />
        Share
      </span>
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800/60"
          aria-label={link.label}
        >
          {link.short}
        </a>
      ))}
      <CopyLinkButton url={url} />
      <a
        href={`mailto:?subject=${encodedTitle}&body=${encodedUrl}`}
        className="sr-only"
        aria-label="Share by email"
      >
        <Mail className="h-4 w-4" />
      </a>
    </div>
  );
}

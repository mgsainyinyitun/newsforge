import Image from "next/image";
import { Box } from "lucide-react";

import { categoryLabel, cn } from "@/lib/utils";

interface ArticleImageProps {
  src: string | null | undefined;
  alt: string;
  category?: string | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

const GRADIENTS: Record<string, string> = {
  "artificial-intelligence": "from-zinc-800 via-zinc-900 to-zinc-950",
  technology: "from-zinc-700 via-zinc-800 to-zinc-950",
  business: "from-zinc-800 via-zinc-900 to-black",
  science: "from-zinc-900 via-zinc-800 to-zinc-950",
  world: "from-zinc-800 via-zinc-950 to-zinc-900",
  politics: "from-zinc-900 via-zinc-800 to-zinc-950",
  health: "from-zinc-800 via-zinc-900 to-zinc-950",
};

export function ArticleImage({
  src,
  alt,
  category,
  className,
  sizes = "(max-width: 768px) 100vw, 50vw",
  priority = false,
}: ArticleImageProps) {
  const gradient = GRADIENTS[category ?? ""] ?? "from-zinc-900 via-zinc-800 to-zinc-950";

  if (src) {
    return (
      <div
        className={cn(
          "relative overflow-hidden bg-zinc-800 transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]",
          className
        )}
      >
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          unoptimized
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden bg-gradient-to-br transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]",
        gradient,
        className
      )}
      aria-hidden="true"
    >
      <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_20%_20%,rgba(228,228,231,0.4),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(161,161,170,0.3),transparent_50%)]" />
      <div className="relative flex flex-col items-center gap-2 px-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-zinc-500 bg-zinc-200 text-zinc-950">
          <Box className="h-6 w-6" strokeWidth={2.1} />
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-zinc-200">
          GREY BOX
        </span>
        {category ? (
          <span className="hidden max-w-full truncate rounded-full border border-white/10 bg-zinc-900/5 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-300 sm:inline-block">
            {categoryLabel(category)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

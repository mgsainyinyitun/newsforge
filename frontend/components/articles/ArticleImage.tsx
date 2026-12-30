import Image from "next/image";
import { Newspaper } from "lucide-react";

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
  "artificial-intelligence": "from-blue-950 via-slate-900 to-indigo-900",
  technology: "from-slate-900 via-slate-800 to-blue-900",
  business: "from-emerald-950 via-slate-900 to-teal-900",
  science: "from-violet-950 via-slate-900 to-indigo-900",
  world: "from-cyan-950 via-slate-900 to-blue-950",
  politics: "from-rose-950 via-slate-900 to-slate-800",
  health: "from-teal-950 via-slate-900 to-emerald-900",
};

export function ArticleImage({
  src,
  alt,
  category,
  className,
  sizes = "(max-width: 768px) 100vw, 50vw",
  priority = false,
}: ArticleImageProps) {
  const gradient = GRADIENTS[category ?? ""] ?? "from-slate-900 via-slate-800 to-blue-950";

  if (src) {
    return (
      <div
        className={cn(
          "relative overflow-hidden bg-slate-100 transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]",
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
      <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_20%_20%,rgba(96,165,250,0.55),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(129,140,248,0.4),transparent_50%)]" />
      <div className="relative flex flex-col items-center gap-2 px-4 text-center">
        <Newspaper className="h-8 w-8 text-blue-200/80" />
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-blue-100/80">
          NewsForge
        </span>
        {category ? (
          <span className="hidden max-w-full truncate rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-blue-100/70 sm:inline-block">
            {categoryLabel(category)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

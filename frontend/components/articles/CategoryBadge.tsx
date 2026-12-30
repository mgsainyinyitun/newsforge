import Link from "next/link";

import { categoryHref, categoryLabel, cn } from "@/lib/utils";

interface CategoryBadgeProps {
  category: string | null | undefined;
  label?: string | null;
  className?: string;
  light?: boolean;
}

export function CategoryBadge({ category, label, className, light = false }: CategoryBadgeProps) {
  const text = label || categoryLabel(category);
  return (
    <Link
      href={categoryHref(category)}
      className={cn(
        "inline-flex items-center text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors",
        light ? "text-blue-200 hover:text-white" : "text-blue-700 hover:text-blue-900",
        className
      )}
    >
      {text}
    </Link>
  );
}

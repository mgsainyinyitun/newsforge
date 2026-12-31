import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface SearchFormProps {
  initialQuery?: string;
  className?: string;
  inputClassName?: string;
}

export function SearchForm({ initialQuery = "", className, inputClassName }: SearchFormProps) {
  return (
    <form action="/search" method="get" role="search" className={cn("flex gap-2", className)}>
      <label htmlFor="site-search" className="sr-only">
        Search articles
      </label>
      <Input
        id="site-search"
        name="q"
        type="search"
        defaultValue={initialQuery}
        placeholder="Search articles..."
        maxLength={100}
        required
        className={cn("flex-1", inputClassName)}
      />
      <button
        type="submit"
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-zinc-700 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:ring-offset-2"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        Search
      </button>
    </form>
  );
}

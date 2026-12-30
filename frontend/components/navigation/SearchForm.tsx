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
        placeholder="Search articles, topics and keywords"
        maxLength={100}
        required
        className={cn("flex-1", inputClassName)}
      />
      <button
        type="submit"
        className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
      >
        Search
      </button>
    </form>
  );
}

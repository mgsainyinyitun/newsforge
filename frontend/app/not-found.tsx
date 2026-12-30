import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-20 text-center sm:px-6 lg:px-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">
        404 — Not found
      </p>
      <h1 className="mt-3 font-serif text-4xl font-bold tracking-tight text-slate-950">
        This story could not be found
      </h1>
      <p className="mt-4 text-base leading-7 text-slate-600">
        The article may have been moved, unpublished or never existed. Only
        stories approved for publication appear on NewsForge.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
        >
          Back to homepage
        </Link>
        <Link
          href="/latest"
          className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Browse latest news
        </Link>
        <Link
          href="/search"
          className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Search articles
        </Link>
      </div>
    </div>
  );
}

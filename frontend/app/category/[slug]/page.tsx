import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArticleCard } from "@/components/articles/ArticleCard";
import { EmptyState } from "@/components/articles/EmptyState";
import { Pagination } from "@/components/articles/Pagination";
import { getCategory } from "@/lib/api";
import { clampPage, categoryHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}

async function loadCategory(slug: string, page: number) {
  return getCategory(slug, page, 12);
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadCategory(slug, 1);

  if (!data) {
    return { title: "Category not found" };
  }

  return {
    title: data.category.name,
    description: data.category.description,
    alternates: {
      canonical: categoryHref(data.category.slug),
    },
  };
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const page = clampPage(query.page, 1);
  const data = page === 1 ? await loadCategory(slug, 1) : await loadCategory(slug, page);

  if (!data) {
    notFound();
  }

  const canonicalHref = categoryHref(data.category.slug);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/" className="hover:text-blue-700">
          Home
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700">{data.category.name}</span>
      </nav>

      <header className="mt-4 border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
          Section
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          {data.category.name}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
          {data.category.description}
        </p>
        <p className="mt-3 text-sm text-slate-500">
          {data.total} published {data.total === 1 ? "article" : "articles"}
        </p>
      </header>

      {data.items.length > 0 ? (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.total_pages}
            hrefForPage={(nextPage) =>
              nextPage <= 1 ? canonicalHref : `${canonicalHref}?page=${nextPage}`
            }
          />
        </>
      ) : (
        <div className="mt-8">
          <EmptyState
            title={`No ${data.category.name} stories yet`}
            description="Check back soon, or browse the latest published reporting across all sections."
            actionHref="/latest"
            actionLabel="Browse latest news"
          />
        </div>
      )}
    </div>
  );
}

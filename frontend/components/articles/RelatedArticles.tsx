import { ArticleCard } from "@/components/articles/ArticleCard";
import type { ArticleSummary } from "@/types";

export function RelatedArticles({ articles }: { articles: ArticleSummary[] }) {
  if (!articles || articles.length === 0) return null;

  return (
    <section aria-labelledby="related-heading" className="mt-12 border-t border-slate-200 pt-10">
      <h2 id="related-heading" className="font-serif text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
        Related stories
      </h2>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>
    </section>
  );
}

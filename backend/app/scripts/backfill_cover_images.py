import argparse
import asyncio

from sqlalchemy import select

from app.db.session import AsyncSessionLocal, engine
from app.models import Article
from app.services import image_service


async def backfill(limit: int | None = None) -> None:
    async with AsyncSessionLocal() as session:
        statement = (
            select(Article)
            .where(
                Article.status == "published",
                Article.featured_image_url.is_(None),
            )
            .order_by(Article.published_at.asc())
        )
        if limit:
            statement = statement.limit(limit)
        articles = list((await session.execute(statement)).scalars().all())

    print(f"Found {len(articles)} published article(s) without a cover image.")
    for article in articles:
        async with AsyncSessionLocal() as session:
            target = await session.get(Article, article.id)
            if target is None:
                continue
            result = await image_service.ensure_cover_image(session, target)
            if result:
                await session.commit()
                print(
                    f"[ok] {target.slug} -> {result['featured_image_url']} "
                    f"(creator={result.get('creator')}, license={result.get('license')})"
                )
            else:
                print(f"[skip] {target.slug} - no reusable image found")


async def main() -> None:
    parser = argparse.ArgumentParser(
        description="Assign reusable cover images to published articles missing one."
    )
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()
    try:
        await backfill(limit=args.limit)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())

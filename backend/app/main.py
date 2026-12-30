from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from redis.asyncio import Redis

from app.api.admin.deps import get_current_admin
from app.api.admin.router import router as admin_router
from app.api.admin.videos import router as admin_videos_router
from app.api.v1.editorial import router as editorial_router
from app.api.v1.health import router as health_router
from app.api.v1.ingestion import router as ingestion_router
from app.api.v1.media import router as media_router
from app.api.v1.public import router as public_router
from app.core.config import settings
from app.db.session import engine

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Resources initialized when FastAPI starts.
    """

    app.state.redis = Redis.from_url(
        settings.redis_url,
        decode_responses=True,
    )

    yield

    await app.state.redis.aclose()
    await engine.dispose()

app = FastAPI(
    title=settings.app_name,
    description="Autonomous AI-powered news publishing platform.",
    version="0.1.0",
    debug=settings.app_debug,
    lifespan=lifespan,
)

app.include_router(
    health_router,
    prefix="/api/v1",
)

app.include_router(
    admin_router,
    prefix="/api/v1",
)

app.include_router(
    admin_videos_router,
    prefix="/api/v1/admin",
)

app.include_router(
    ingestion_router,
    prefix="/api/v1",
    dependencies=[Depends(get_current_admin)],
)

app.include_router(
    editorial_router,
    prefix="/api/v1",
    dependencies=[Depends(get_current_admin)],
)

app.include_router(
    public_router,
    prefix="/api/v1",
)

app.include_router(
    media_router,
    prefix="/api/v1",
)

@app.get("/")
async def root():
    return {
        "application": settings.app_name,
        "version": "0.1.0",
        "status": "running",
        "docs": "/docs",
    }

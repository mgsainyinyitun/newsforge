from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import text

from app.db.session import engine

router = APIRouter(prefix="/health", tags=["Health"])

@router.get("/live")
async def liveness():
    """
    Confirms that the API process is running.
    """
    return {
        "status": "alive",
        "service": "newsforge-api",
    }

@router.get("/ready")
async def readiness(request: Request):
    """
    Checks whether the API can reach PostgreSQL and Redis.
    """
    checks = {
        "postgres": "unknown",
        "redis": "unknown",
    }

    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))

        checks["postgres"] = "connected"

    except Exception:
        checks["postgres"] = "error"

    try:
        redis_client = request.app.state.redis
        await redis_client.ping()

        checks["redis"] = "connected"

    except Exception:
        checks["redis"] = "error"

    if any(value != "connected" for value in checks.values()):
        raise HTTPException(
            status_code=503,
            detail={
                "status": "not_ready",
                "checks": checks,
            },
        )

    return {
        "status": "ready",
        "checks": checks,
    }

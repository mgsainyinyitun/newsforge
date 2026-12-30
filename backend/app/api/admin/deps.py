import hmac
from typing import Any

from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.services.admin_auth_service import AdminIdentity, resolve_session


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def get_current_admin(request: Request) -> AdminIdentity:
    token = request.cookies.get(settings.admin_cookie_name)
    async with AsyncSessionLocal() as session:
        resolved = await resolve_session(session, token=token)
        if resolved is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required",
            )
        admin_session, user = resolved
        await session.commit()
        identity = AdminIdentity(
            user_id=user.id,
            email=user.email,
            name=user.name,
            role=user.role,
            session_id=admin_session.id,
            csrf_token=admin_session.csrf_token,
        )
    request.state.admin = identity
    return identity


def require_editor(identity: AdminIdentity = Depends(get_current_admin)) -> AdminIdentity:
    if identity.role not in {"admin", "editor"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Editor role required",
        )
    return identity


def require_administrator(
    identity: AdminIdentity = Depends(get_current_admin),
) -> AdminIdentity:
    if identity.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required",
        )
    return identity


def verify_csrf(
    request: Request,
    identity: AdminIdentity = Depends(get_current_admin),
) -> dict[str, Any]:
    header = request.headers.get("x-csrf-token", "")
    if not header or not hmac.compare_digest(header, identity.csrf_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing CSRF token",
        )
    return {"verified": True}


def require_editor_csrf(
    identity: AdminIdentity = Depends(require_editor),
    _: dict[str, Any] = Depends(verify_csrf),
) -> AdminIdentity:
    return identity


def require_admin_csrf(
    identity: AdminIdentity = Depends(require_administrator),
    _: dict[str, Any] = Depends(verify_csrf),
) -> AdminIdentity:
    return identity

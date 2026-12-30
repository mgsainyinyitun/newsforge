from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.admin.deps import client_ip, get_current_admin, verify_csrf
from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models import AdminSession, AdminUser, AuditLog, SystemEvent
from app.services.admin_auth_service import (
    AdminIdentity,
    authenticate_admin,
    hash_password,
    issue_session,
    revoke_session,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Admin Auth"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)


def _set_auth_cookies(response: Response, token: str, csrf_token: str, expires_at: datetime) -> None:
    max_age = max(0, int((expires_at - datetime.now(timezone.utc)).total_seconds()))
    response.set_cookie(
        key=settings.admin_cookie_name,
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.admin_secure_cookies,
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.admin_csrf_cookie_name,
        value=csrf_token,
        httponly=False,
        samesite="lax",
        secure=settings.admin_secure_cookies,
        max_age=max_age,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(settings.admin_cookie_name, path="/")
    response.delete_cookie(settings.admin_csrf_cookie_name, path="/")


def _login_fail_key(ip: str) -> str:
    return f"nf:admin:login_failed:{ip}"


@router.post("/login")
async def login(payload: LoginRequest, request: Request, response: Response):
    ip = client_ip(request)
    redis = getattr(request.app.state, "redis", None)
    fail_key = _login_fail_key(ip)
    window_seconds = settings.admin_login_window_minutes * 60

    if redis is not None:
        try:
            failures = int(await redis.get(fail_key) or 0)
            if failures >= settings.admin_login_max_attempts:
                retry_after = await redis.ttl(fail_key)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many failed login attempts. Try again later.",
                    headers={"Retry-After": str(max(1, retry_after))},
                )
        except HTTPException:
            raise
        except Exception:
            pass

    async with AsyncSessionLocal() as session:
        user = await authenticate_admin(
            session,
            email=payload.email,
            password=payload.password,
        )
        if user is None:
            session.add(
                SystemEvent(
                    event_type="admin.login_failed",
                    severity="warning",
                    source="admin",
                    message=f"Failed admin login for {payload.email[:200]}",
                    details={"email": payload.email[:200], "ip": ip},
                )
            )
            await session.commit()
            if redis is not None:
                try:
                    await redis.incr(fail_key)
                    if await redis.ttl(fail_key) < 0:
                        await redis.expire(fail_key, window_seconds)
                except Exception:
                    pass
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )

        issued = await issue_session(
            session,
            user=user,
            ip_address=ip,
            user_agent=request.headers.get("user-agent"),
        )
        session.add(
            AuditLog(
                actor_type="admin",
                actor_id=user.email,
                action="admin.login",
                entity_type="admin_user",
                entity_id=str(user.id),
                details={"ip": ip},
            )
        )
        session.add(
            SystemEvent(
                event_type="admin.login",
                severity="info",
                source="admin",
                message=f"{user.email} signed in to Mission Control",
                details={"ip": ip, "role": user.role},
                entity_type="admin_user",
                entity_id=str(user.id),
            )
        )
        await session.commit()
        expires_at = issued.expires_at
        user_payload = {
            "id": str(user.id),
            "email": user.email,
            "name": user.name,
            "role": user.role,
        }

    if redis is not None:
        try:
            await redis.delete(fail_key)
        except Exception:
            pass

    _set_auth_cookies(response, issued.token, issued.csrf_token, expires_at)
    return {
        "user": user_payload,
        "csrf_token": issued.csrf_token,
        "expires_at": expires_at.isoformat(),
    }


@router.post("/logout")
async def logout(
    response: Response,
    request: Request,
    identity: AdminIdentity = Depends(get_current_admin),
    _: dict = Depends(verify_csrf),
):
    token = request.cookies.get(settings.admin_cookie_name)
    async with AsyncSessionLocal() as session:
        await revoke_session(session, token=token)
        session.add(
            AuditLog(
                actor_type="admin",
                actor_id=identity.email,
                action="admin.logout",
                entity_type="admin_user",
                entity_id=str(identity.user_id),
                details=None,
            )
        )
        await session.commit()
    _clear_auth_cookies(response)
    return {"status": "logged_out"}


@router.get("/me")
async def me(identity: AdminIdentity = Depends(get_current_admin)):
    return {
        "user": {
            "id": str(identity.user_id),
            "email": identity.email,
            "name": identity.name,
            "role": identity.role,
        },
        "csrf_token": identity.csrf_token,
        "permissions": {
            "can_review": identity.role in {"admin", "editor"},
            "can_control_agents": identity.role == "admin",
            "can_manage_settings": identity.role == "admin",
        },
    }


@router.post("/change-password")
async def change_password(
    payload: ChangePasswordRequest,
    identity: AdminIdentity = Depends(get_current_admin),
    _: dict = Depends(verify_csrf),
):
    async with AsyncSessionLocal() as session:
        user = await session.get(AdminUser, identity.user_id)
        if user is None:
            raise HTTPException(status_code=404, detail="User not found")
        if not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        user.password_hash = hash_password(payload.new_password)
        other_sessions = (
            await session.execute(
                select(AdminSession)
                .where(AdminSession.user_id == user.id)
                .where(AdminSession.id != identity.session_id)
                .where(AdminSession.revoked_at.is_(None))
            )
        ).scalars().all()
        now = datetime.now(timezone.utc)
        for other in other_sessions:
            other.revoked_at = now
        session.add(
            AuditLog(
                actor_type="admin",
                actor_id=identity.email,
                action="admin.password_changed",
                entity_type="admin_user",
                entity_id=str(user.id),
            )
        )
        await session.commit()
    return {"status": "password_changed"}

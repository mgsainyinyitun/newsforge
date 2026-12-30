import base64
import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import AdminAuthError
from app.models import AdminSession, AdminUser, AuditLog

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32


def hash_password(password: str) -> str:
    if not password:
        raise AdminAuthError("Password is required")
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return "$".join(
        [
            "scrypt",
            str(SCRYPT_N),
            str(SCRYPT_R),
            str(SCRYPT_P),
            base64.b64encode(salt).decode("ascii"),
            base64.b64encode(digest).decode("ascii"),
        ]
    )


def verify_password(password: str, encoded: str) -> bool:
    if not password or not encoded:
        return False
    try:
        scheme, n_raw, r_raw, p_raw, salt_raw, digest_raw = encoded.split("$")
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_raw)
        expected = base64.b64decode(digest_raw)
        candidate = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_raw),
            r=int(r_raw),
            p=int(p_raw),
            dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(candidate, expected)


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def session_expiry() -> datetime:
    return utcnow() + timedelta(hours=settings.admin_session_ttl_hours)


@dataclass
class AdminIdentity:
    user_id: UUID
    email: str
    name: str
    role: str
    session_id: UUID
    csrf_token: str


@dataclass
class IssuedSession:
    token: str
    csrf_token: str
    expires_at: datetime
    session: AdminSession


async def authenticate_admin(
    session: AsyncSession,
    *,
    email: str,
    password: str,
) -> AdminUser | None:
    user = await session.scalar(
        select(AdminUser).where(AdminUser.email == email.strip().lower())
    )
    if user is None or not user.is_active:
        return None
    if not verify_password(password, user.password_hash):
        return None
    user.last_login_at = utcnow()
    return user


async def issue_session(
    session: AsyncSession,
    *,
    user: AdminUser,
    ip_address: str | None,
    user_agent: str | None,
) -> IssuedSession:
    token = secrets.token_urlsafe(48)
    csrf_token = secrets.token_urlsafe(32)
    expires_at = session_expiry()
    admin_session = AdminSession(
        user_id=user.id,
        token_hash=hash_session_token(token),
        csrf_token=csrf_token,
        ip_address=(ip_address or "")[:100] or None,
        user_agent=(user_agent or "")[:500] or None,
        expires_at=expires_at,
        last_seen_at=utcnow(),
    )
    session.add(admin_session)
    await session.flush()
    return IssuedSession(
        token=token,
        csrf_token=csrf_token,
        expires_at=expires_at,
        session=admin_session,
    )


async def resolve_session(
    session: AsyncSession,
    *,
    token: str | None,
) -> tuple[AdminSession, AdminUser] | None:
    if not token:
        return None
    row = (
        await session.execute(
            select(AdminSession, AdminUser)
            .join(AdminUser, AdminUser.id == AdminSession.user_id)
            .where(AdminSession.token_hash == hash_session_token(token))
        )
    ).first()
    if row is None:
        return None
    admin_session, user = row
    now = utcnow()
    if admin_session.revoked_at is not None:
        return None
    if admin_session.expires_at <= now:
        return None
    if not user.is_active:
        return None
    admin_session.last_seen_at = now
    return admin_session, user


async def revoke_session(session: AsyncSession, *, token: str | None) -> bool:
    if not token:
        return False
    admin_session = await session.scalar(
        select(AdminSession).where(
            AdminSession.token_hash == hash_session_token(token)
        )
    )
    if admin_session is None or admin_session.revoked_at is not None:
        return False
    admin_session.revoked_at = utcnow()
    return True


async def ensure_admin_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    name: str | None = None,
    role: str = "admin",
    update_password: bool = False,
) -> AdminUser:
    normalized = email.strip().lower()
    if not normalized:
        raise AdminAuthError("Admin email is required")
    if len(password or "") < 8:
        raise AdminAuthError("Admin password must be at least 8 characters")
    if role not in {"admin", "editor", "viewer"}:
        raise AdminAuthError("Invalid admin role")
    user = await session.scalar(
        select(AdminUser).where(AdminUser.email == normalized)
    )
    if user is None:
        user = AdminUser(
            email=normalized,
            name=(name or "NewsForge Administrator")[:200],
            role=role,
            password_hash=hash_password(password),
            is_active=True,
        )
        session.add(user)
        await session.flush()
        return user
    if update_password:
        user.password_hash = hash_password(password)
    if name:
        user.name = name[:200]
    user.role = role
    user.is_active = True
    await session.flush()
    return user


def record_admin_audit(
    session: AsyncSession,
    *,
    identity: AdminIdentity | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    details: dict | None = None,
    actor_id: str | None = None,
) -> AuditLog:
    log = AuditLog(
        actor_type="admin",
        actor_id=identity.email if identity is not None else actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
    )
    session.add(log)
    return log

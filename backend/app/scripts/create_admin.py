import argparse
import asyncio
import secrets
from datetime import datetime, timezone

from app.core.config import settings
from app.db.session import AsyncSessionLocal, engine
from app.models import AuditLog, SystemEvent
from app.services.admin_auth_service import ensure_admin_user
from app.services.agent_control_service import ensure_default_agents
from app.services.scheduler_service import ensure_default_jobs


async def bootstrap(
    *,
    email: str,
    name: str,
    password: str | None,
    role: str,
    reset_password: bool,
) -> dict:
    generated_password = None
    if not password:
        password = secrets.token_urlsafe(18)
        generated_password = password
    try:
        async with AsyncSessionLocal() as session:
            await ensure_default_agents(session)
            await ensure_default_jobs(session)
            user = await ensure_admin_user(
                session,
                email=email,
                password=password,
                name=name,
                role=role,
                update_password=reset_password,
            )
            session.add(
                AuditLog(
                    actor_type="system",
                    actor_id="bootstrap",
                    action="admin.bootstrap",
                    entity_type="admin_user",
                    entity_id=str(user.id),
                    details={
                        "email": user.email,
                        "role": user.role,
                        "password_reset": bool(reset_password),
                    },
                )
            )
            session.add(
                SystemEvent(
                    event_type="admin.bootstrap",
                    severity="info",
                    source="system",
                    message=f"Bootstrapped admin user {user.email} ({user.role})",
                    details={
                        "email": user.email,
                        "role": user.role,
                        "created_at": datetime.now(timezone.utc).isoformat(),
                    },
                    entity_type="admin_user",
                    entity_id=str(user.id),
                )
            )
            await session.commit()
            return {
                "id": str(user.id),
                "email": user.email,
                "name": user.name,
                "role": user.role,
                "password": generated_password,
            }
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Bootstrap NewsForge Mission Control admin, agents and scheduler jobs"
    )
    parser.add_argument("--email", default=settings.admin_email)
    parser.add_argument("--name", default=settings.admin_name)
    parser.add_argument("--password", default=None)
    parser.add_argument("--role", default="admin", choices=["admin", "editor", "viewer"])
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Overwrite the password for an existing admin user",
    )
    args = parser.parse_args()
    password = args.password
    if password is None:
        import os

        password = os.getenv("ADMIN_PASSWORD") or None
    result = asyncio.run(
        bootstrap(
            email=args.email,
            name=args.name,
            password=password,
            role=args.role,
            reset_password=args.reset_password,
        )
    )
    print(f"Admin ready: {result['email']} ({result['role']}) id={result['id']}")
    if result["password"]:
        print(f"Generated password: {result['password']}")
        print("Store this password now; it will not be shown again.")


if __name__ == "__main__":
    main()

from celery import Celery

from app.core.config import settings


celery_app = Celery(
    "newsforge",
    broker=settings.redis_url,
    backend=settings.redis_url.replace("/0", "/1"),
    include=[
        "app.tasks.ingestion_tasks",
        "app.tasks.editorial_tasks",
        "app.tasks.system_tasks",
        "app.tasks.video_tasks",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    result_expires=3600,
)

celery_app.conf.beat_schedule = {
    "scheduler-heartbeat-every-30-seconds": {
        "task": "app.tasks.system_tasks.scheduler_heartbeat",
        "schedule": 30.0,
    },
    "scheduler-tick-every-minute": {
        "task": "app.tasks.system_tasks.scheduler_tick",
        "schedule": 60.0,
    },
}

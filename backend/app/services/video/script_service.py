import json
import re
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.video import build_video_scriptwriter_agent
from app.models import (
    Article,
    FactCheckReport,
    ResearchReport,
    StoryClaim,
    SystemEvent,
    Video,
    VideoScript,
)
from app.schemas.video.delivery import DeliveryDirection
from app.schemas.video.script import VideoScript as VideoScriptSchema
from app.services import agent_service
from app.services.video.tts.ssml_builder import (
    estimated_pause_seconds,
    sanitize_delivery,
)
from app.services.video.video_service import (
    _current_script,
    get_video_detail,
    iso,
    log_video_event,
    set_video_status,
    utcnow,
)

FORMAT_DURATION_LIMITS = {
    "SHORT": (15, 100),
    "LONG": (90, 420),
}


def _utcnow():
    return utcnow()


def _content_text(content: Any) -> str:
    if isinstance(content, dict):
        parts: list[str] = []
        sections = content.get("sections")
        if isinstance(sections, list):
            for section in sections:
                if isinstance(section, dict):
                    if section.get("heading"):
                        parts.append(str(section["heading"]))
                    for paragraph in section.get("paragraphs") or []:
                        if paragraph:
                            parts.append(str(paragraph))
        return "\n\n".join(parts)
    return str(content or "")


def _estimate_script_seconds(script: VideoScriptSchema) -> int:
    text = " ".join(
        [
            script.hook,
            *[segment.narration for segment in script.segments],
            script.closing_text,
        ]
    )
    words = len(re.findall(r"\b[\w'-]+\b", text))
    pause_seconds = sum(
        estimated_pause_seconds(segment.delivery)
        for segment in script.segments
    )
    return max(1, round(words / 150 * 60 + pause_seconds))


def _segment_delivery(
    segment,
    script: VideoScriptSchema,
) -> tuple[DeliveryDirection, list[str]]:
    sanitized, dropped = sanitize_delivery(segment.delivery, segment.narration)
    if sanitized is None and script.delivery is not None:
        sanitized = DeliveryDirection(
            tone=script.delivery.tone,
            pace=script.delivery.pace,
            pause_cues=[],
        )
    if sanitized is None:
        sanitized = DeliveryDirection()
    return sanitized, dropped


async def load_article_context(
    session: AsyncSession, video: Video
) -> dict[str, Any]:
    article = await session.get(Article, video.article_id)
    if article is None:
        raise ValueError("Video article not found")
    if article.status not in {"approved", "published"}:
        raise ValueError(
            "Video script generation requires an approved or published article"
        )
    story_id = article.story_id
    research = None
    fact_check = None
    claims: list[StoryClaim] = []
    if story_id is not None:
        research = await session.scalar(
            select(ResearchReport)
            .where(ResearchReport.story_id == story_id)
            .order_by(ResearchReport.created_at.desc())
            .limit(1)
        )
        fact_check = await session.scalar(
            select(FactCheckReport)
            .where(FactCheckReport.story_id == story_id)
            .order_by(FactCheckReport.created_at.desc())
            .limit(1)
        )
        claims = list(
            (
                await session.execute(
                    select(StoryClaim)
                    .where(StoryClaim.story_id == story_id)
                    .order_by(StoryClaim.created_at.asc())
                )
            )
            .scalars()
            .all()
        )
    return {
        "article": article,
        "research": research,
        "fact_check": fact_check,
        "claims": claims,
    }


def _script_payload(video: Video, context: dict[str, Any]) -> dict[str, Any]:
    article: Article = context["article"]
    research = context["research"]
    fact_check = context["fact_check"]
    claims: list[StoryClaim] = context["claims"]
    verified_claims = [
        {
            "id": str(claim.id),
            "claim": claim.claim_text,
            "status": claim.status,
        }
        for claim in claims
        if claim.status == "verified"
    ]
    all_claims = [
        {"id": str(claim.id), "claim": claim.claim_text, "status": claim.status}
        for claim in claims
    ]
    source_urls = list(dict.fromkeys(
        [str(url) for url in (article.source_urls or []) if url]
        + [
            str(source.get("url"))
            for source in ((research.findings or {}).get("sources") or [])
            if isinstance(source, dict) and source.get("url")
        ]
    ))
    return {
        "format": video.format,
        "target_duration_seconds": video.target_duration_seconds,
        "video_dimensions": {"width": video.width, "height": video.height, "fps": video.fps},
        "article": {
            "id": str(article.id),
            "title": article.title,
            "summary": article.summary,
            "category": article.category,
            "content_text": _content_text(article.content),
            "source_urls": source_urls,
        },
        "research": research.findings if research else {},
        "fact_check": fact_check.report if fact_check else {},
        "verified_claims": verified_claims,
        "all_claims": all_claims,
        "source_urls": source_urls,
    }


async def generate_script(video_id: UUID, actor: str | None = None) -> dict:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        if video.status == "PUBLISHED":
            raise ValueError("Published video scripts cannot be regenerated")
        context = await load_article_context(session, video)
        payload = _script_payload(video, context)
        article: Article = context["article"]
        verified_ids = {item["id"] for item in payload["verified_claims"]}
        input_text = (
            "Create a spoken narration script for the requested Grey Box video format. "
            "Use only the supplied verified research, article material and claims. "
            "Return only the VideoScript structured output. "
            "Write for a human presenter speaking to one listener, not for a reader: "
            "use contractions, short sentences, varied rhythm, spoken transitions "
            "and natural punctuation. Avoid written-news phrasing, parentheticals, "
            "URLs, citation markers, markdown and tongue-twisters. Spell out numbers, "
            "dates and abbreviations the way they should be spoken. "
            "Fill delivery tone and pace for the script and every segment. "
            "Add zero to three meaningful pause_cues per segment: each cue.after must "
            "be an exact phrase copied verbatim from that segment's narration, including "
            "punctuation, and cues must appear in narration order. Do not pause at every "
            "comma or sentence; use short, medium, long or breath only where a presenter "
            "would naturally pause or take a breath. Keep narration plain text with no "
            "SSML or pause tags. Estimated durations should include natural pauses. "
            "Every factual segment must reference only IDs from verified_claims; "
            "use an empty list when no claim ID applies. Do not invent claim IDs or sources.\n\n"
            + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
        )
        await set_video_status(
            session,
            video,
            "SCRIPTING",
            event_type="video.script_requested",
            message=f"Generating {video.format} video script for '{article.title}'",
            details={"video_id": str(video.id), "actor": actor},
        )
        await session.commit()

        result = await agent_service.execute_agent(
            agent_name="video_scriptwriter",
            role="Video Scriptwriter",
            task_type="video_script",
            story_id=article.story_id,
            input_data={
                "video_id": str(video.id),
                "article_id": str(article.id),
                "format": video.format,
                "target_duration_seconds": video.target_duration_seconds,
            },
            input_text=input_text,
            output_type=VideoScriptSchema,
            agent_factory=build_video_scriptwriter_agent,
            max_turns=4,
        )

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        article = await session.get(Article, video.article_id)
        script: VideoScriptSchema = result.output
        if script.format != video.format:
            raise ValueError(
                f"Script format mismatch: expected {video.format}, got {script.format}"
            )
        low, high = FORMAT_DURATION_LIMITS[video.format]
        estimated_seconds = _estimate_script_seconds(script)
        if estimated_seconds < low or estimated_seconds > high:
            raise ValueError(
                f"Script estimated duration {estimated_seconds}s is outside "
                f"{video.format} range ({low}-{high}s)"
            )
        allowed_claim_ids = set(verified_ids)
        unknown_ids: list[str] = []
        dropped_pause_cues: list[str] = []
        segments_payload: list[dict[str, Any]] = []
        for segment in script.segments:
            filtered_ids: list[str] = []
            for claim_id in segment.source_claim_ids:
                if claim_id in allowed_claim_ids:
                    filtered_ids.append(claim_id)
                else:
                    unknown_ids.append(claim_id)
            delivery, dropped = _segment_delivery(segment, script)
            dropped_pause_cues.extend(dropped)
            segments_payload.append(
                {
                    "segment_number": segment.segment_number,
                    "narration": segment.narration,
                    "estimated_duration_seconds": segment.estimated_duration_seconds,
                    "delivery": delivery.model_dump(mode="json"),
                    "source_claim_ids": filtered_ids,
                }
            )
        latest_version = (
            await session.scalar(
                select(func.coalesce(func.max(VideoScript.version), 0)).where(
                    VideoScript.video_id == video.id
                )
            )
            or 0
        ) + 1
        row = VideoScript(
            video_id=video.id,
            version=int(latest_version),
            title=script.title,
            language=script.language,
            hook=script.hook,
            segments=segments_payload,
            closing_text=script.closing_text,
            source_urls=list(dict.fromkeys(
                [url for url in script.source_urls if url in payload["source_urls"]]
            )),
            target_duration_seconds=estimated_seconds,
            model_name=result.model_name,
            provider=None,
            prompt_version=None,
        )
        session.add(row)
        await session.flush()
        video.current_script_id = row.id
        video.current_storyboard_id = None
        video.current_render_id = None
        video.published_render_id = None
        await set_video_status(
            session,
            video,
            "SCRIPT_READY",
            event_type="video.script_ready",
            message=f"Video script v{row.version} generated ({estimated_seconds}s estimated)",
            details={
                "script_id": str(row.id),
                "version": row.version,
                "estimated_duration_seconds": estimated_seconds,
                "unknown_claim_ids": unknown_ids[:25],
                "dropped_pause_cues": dropped_pause_cues[:25],
                "agent_run_id": str(result.run_id),
                "actor": actor,
            },
        )
        await session.commit()
        return await get_video_detail(session, video.id) or {}

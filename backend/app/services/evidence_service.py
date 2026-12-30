import logging
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    ClaimEvidence,
    FactCheckReport as FactCheckReportRow,
    RawNewsItem,
    ResearchReport as ResearchReportRow,
    Story,
    StoryClaim,
    StorySource,
)
from app.schemas.fact_check import FactCheckReport
from app.schemas.research import ResearchReport
from app.tools.validation.evidence_validator import validate_evidence
from app.tools.validation.url_validator import is_valid_public_url_syntax

logger = logging.getLogger(__name__)


def _parse_datetime(value: str | None) -> datetime:
    if value:
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            return parsed
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def _normalize_claim(text: str) -> str:
    return " ".join(
        token
        for token in "".join(
            ch.lower() if ch.isalnum() or ch.isspace() else " " for ch in (text or "")
        ).split()
    )


def _claims_match(left: str, right: str) -> bool:
    a = _normalize_claim(left)
    b = _normalize_claim(right)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    a_terms = set(a.split())
    b_terms = set(b.split())
    if not a_terms or not b_terms:
        return False
    overlap = len(a_terms & b_terms)
    return overlap / min(len(a_terms), len(b_terms)) >= 0.6 and overlap >= 2


async def save_research_report(
    session: AsyncSession,
    *,
    story: Story,
    agent_run_id: UUID | None,
    report: ResearchReport,
) -> ResearchReport:
    validated_facts = []
    validation_entries = []
    rejected = []

    for evidence in report.key_facts:
        result = await validate_evidence(evidence)
        if result.evidence is not None:
            normalized = result.evidence
            validated_facts.append(normalized)
            validation_entries.append(
                {
                    "claim": normalized.claim,
                    "source_url": normalized.source_url,
                    "warnings": result.warnings,
                }
            )
        else:
            rejected.append(
                {
                    "claim": evidence.claim,
                    "source_url": evidence.source_url,
                    "errors": result.errors,
                }
            )

    validated_report = report.model_copy(update={"key_facts": validated_facts})

    findings = validated_report.model_dump(mode="json")
    findings["validation"] = {
        "accepted_evidence": len(validated_facts),
        "rejected_evidence": rejected,
        "warnings": validation_entries,
    }

    confidence_score = None
    if validated_facts:
        confidence_score = round(
            sum(e.confidence for e in validated_facts) / len(validated_facts)
        )

    session.add(
        ResearchReportRow(
            story_id=story.id,
            agent_run_id=agent_run_id,
            findings=findings,
            confidence_score=confidence_score,
        )
    )

    await session.execute(delete(StoryClaim).where(StoryClaim.story_id == story.id))
    await session.flush()

    raw_item_urls = {
        row.url: row.id
        for row in (
            await session.execute(
                select(RawNewsItem)
                .join(StorySource, StorySource.raw_news_item_id == RawNewsItem.id)
                .where(StorySource.story_id == story.id)
            )
        )
        .scalars()
        .all()
    }

    for fact in validated_facts:
        claim = StoryClaim(
            story_id=story.id,
            claim_text=fact.claim,
            claim_type="key_fact",
            status="unverified",
        )
        session.add(claim)
        await session.flush()
        session.add(
            ClaimEvidence(
                claim_id=claim.id,
                source_id=raw_item_urls.get(fact.source_url),
                source_url=fact.source_url,
                source_title=fact.source_title[:500] if fact.source_title else None,
                supporting_excerpt=fact.supporting_excerpt,
                evidence_type="supports",
                confidence_score=fact.confidence,
                accessed_at=_parse_datetime(fact.accessed_at),
            )
        )

    for unverified in validated_report.unverified_claims:
        if not unverified.strip():
            continue
        session.add(
            StoryClaim(
                story_id=story.id,
                claim_text=unverified.strip(),
                claim_type="unverified_claim",
                status="unverified",
            )
        )

    await session.flush()
    return validated_report


async def apply_fact_check_report(
    session: AsyncSession,
    *,
    story: Story,
    agent_run_id: UUID | None,
    report: FactCheckReport,
) -> FactCheckReport:
    session.add(
        FactCheckReportRow(
            story_id=story.id,
            agent_run_id=agent_run_id,
            decision=report.decision,
            risk_level=report.risk_level,
            report=report.model_dump(mode="json"),
        )
    )

    claims = (
        (
            await session.execute(
                select(StoryClaim).where(StoryClaim.story_id == story.id)
            )
        )
        .scalars()
        .all()
    )

    status_map = {
        "verified": "verified",
        "unsupported": "unsupported",
        "contradicted": "contradicted",
        "needs_revision": "needs_revision",
        "insufficient_evidence": "unverified",
    }

    for claim in claims:
        for verified_claim in report.verified_claims:
            if not _claims_match(claim.claim_text, verified_claim.claim):
                continue
            mapped_status = status_map.get(verified_claim.status, "unverified")
            claim.status = mapped_status
            evidence_url = (verified_claim.evidence_url or "").strip()
            if evidence_url and is_valid_public_url_syntax(evidence_url):
                evidence_type = {
                    "verified": "supports",
                    "contradicted": "contradicts",
                    "unsupported": "insufficient",
                    "insufficient_evidence": "insufficient",
                    "needs_revision": "contextualizes",
                }.get(verified_claim.status, "supports")
                session.add(
                    ClaimEvidence(
                        claim_id=claim.id,
                        source_url=evidence_url,
                        source_title="",
                        supporting_excerpt=(
                            verified_claim.evidence_excerpt
                            or verified_claim.notes
                            or ""
                        ),
                        evidence_type=evidence_type,
                        confidence_score=90 if mapped_status == "verified" else 50,
                        accessed_at=datetime.now(timezone.utc),
                    )
                )
            break

        for unsupported in report.unsupported_claims:
            if _claims_match(claim.claim_text, unsupported):
                claim.status = "unsupported"
                break

        for contradiction in report.contradictions:
            for contradicted_claim in contradiction.claims:
                if _claims_match(claim.claim_text, contradicted_claim):
                    claim.status = "contradicted"
                    source_url = (
                        contradiction.source_urls[0]
                        if contradiction.source_urls
                        and is_valid_public_url_syntax(contradiction.source_urls[0])
                        else None
                    )
                    if source_url:
                        session.add(
                            ClaimEvidence(
                                claim_id=claim.id,
                                source_url=source_url,
                                source_title="",
                                supporting_excerpt=contradiction.description,
                                evidence_type="contradicts",
                                confidence_score=70,
                                accessed_at=datetime.now(timezone.utc),
                            )
                        )
                    break

    await session.flush()
    return report


async def get_research_report_for_story(
    session: AsyncSession, story_id: UUID
) -> ResearchReportRow | None:
    result = await session.execute(
        select(ResearchReportRow)
        .where(ResearchReportRow.story_id == story_id)
        .order_by(ResearchReportRow.created_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def get_latest_fact_check(
    session: AsyncSession, story_id: UUID
) -> FactCheckReportRow | None:
    result = await session.execute(
        select(FactCheckReportRow)
        .where(FactCheckReportRow.story_id == story_id)
        .order_by(FactCheckReportRow.created_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()

from dataclasses import dataclass, field
from datetime import datetime, timezone

from app.schemas.research import Evidence
from app.tools.sources.extract_metadata import classify_source_type
from app.tools.validation.url_validator import (
    URLValidationError,
    is_valid_public_url_syntax,
    validate_public_url,
)


@dataclass
class EvidenceValidationResult:
    evidence: Evidence | None
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


async def validate_evidence(evidence: Evidence) -> EvidenceValidationResult:
    errors: list[str] = []
    warnings: list[str] = []

    claim = evidence.claim.strip()
    if len(claim) < 5:
        errors.append("Evidence claim is too short")

    source_url = evidence.source_url.strip()
    if not source_url or not is_valid_public_url_syntax(source_url):
        errors.append(f"Invalid source URL: {source_url!r}")
    else:
        try:
            await validate_public_url(source_url)
        except URLValidationError as exc:
            errors.append(f"Rejected source URL {source_url!r}: {exc}")

    excerpt = evidence.supporting_excerpt.strip()
    if len(excerpt) < 20:
        warnings.append("Supporting excerpt is shorter than 20 characters")

    if not evidence.source_title.strip():
        warnings.append("Source title is missing")

    if evidence.source_type not in {"official", "primary", "news", "independent", "database", "other"}:
        inferred = classify_source_type(source_url)
        if inferred and evidence.source_type.lower() not in {inferred, "official"}:
            warnings.append(
                f"Source type {evidence.source_type!r} was normalized to {inferred!r}"
            )

    if errors:
        return EvidenceValidationResult(evidence=None, errors=errors, warnings=warnings)

    normalized = evidence.model_copy(
        update={
            "claim": claim,
            "source_url": source_url,
            "supporting_excerpt": excerpt,
            "source_title": evidence.source_title.strip(),
            "accessed_at": evidence.accessed_at or datetime.now(timezone.utc).isoformat(),
            "confidence": max(0, min(100, int(evidence.confidence))),
        }
    )
    return EvidenceValidationResult(
        evidence=normalized,
        errors=errors,
        warnings=warnings,
    )

from typing import Literal

from pydantic import BaseModel, Field


class VerifiedClaim(BaseModel):
    claim: str
    status: Literal[
        "verified",
        "unsupported",
        "contradicted",
        "needs_revision",
        "insufficient_evidence",
    ] = "verified"
    evidence_url: str | None = None
    evidence_excerpt: str | None = None
    notes: str | None = None


class Contradiction(BaseModel):
    description: str
    source_urls: list[str] = Field(default_factory=list)
    claims: list[str] = Field(default_factory=list)


class FactCheckReport(BaseModel):
    decision: Literal[
        "verified",
        "needs_revision",
        "insufficient_evidence",
        "rejected",
    ]
    verified_claims: list[VerifiedClaim] = Field(default_factory=list)
    unsupported_claims: list[str] = Field(default_factory=list)
    contradictions: list[Contradiction] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    risk_level: Literal["low", "medium", "high", "critical"] = "medium"

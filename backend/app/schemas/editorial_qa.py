from typing import Literal

from pydantic import BaseModel, Field

CheckStatus = Literal[
    "passed",
    "failed",
    "needs_human_check",
    "not_applicable",
]


class QAChecks(BaseModel):
    accuracy: CheckStatus = "not_applicable"
    evidence_coverage: CheckStatus = "not_applicable"
    citations: CheckStatus = "not_applicable"
    originality: CheckStatus = "not_applicable"
    readability: CheckStatus = "not_applicable"
    structure: CheckStatus = "not_applicable"
    headline: CheckStatus = "not_applicable"
    seo: CheckStatus = "not_applicable"
    editorial: CheckStatus = "not_applicable"
    legal_privacy: CheckStatus = "not_applicable"
    advertising_policy: CheckStatus = "not_applicable"


class QAReport(BaseModel):
    decision: Literal[
        "approved_for_human_review",
        "needs_revision",
        "rejected",
    ]
    score: int = Field(ge=0, le=100)
    checks: QAChecks = Field(default_factory=QAChecks)
    issues: list[str] = Field(default_factory=list)
    revision_instructions: list[str] = Field(default_factory=list)
    requires_human_review: bool = True


class EditorInChiefReport(BaseModel):
    decision: Literal[
        "approve_for_human_review",
        "needs_revision",
    ]
    rationale: str
    conflicting_findings: list[str] = Field(default_factory=list)
    revision_instructions: list[str] = Field(default_factory=list)
    workflow_notes: str | None = None

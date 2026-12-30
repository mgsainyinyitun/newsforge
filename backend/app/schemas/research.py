from pydantic import BaseModel, Field


class SourceReference(BaseModel):
    url: str
    title: str | None = None
    publisher: str | None = None
    published_at: str | None = None
    source_type: str = "other"
    accessed_at: str | None = None


class Evidence(BaseModel):
    claim: str
    source_url: str
    source_title: str = ""
    source_type: str = "other"
    supporting_excerpt: str = ""
    confidence: int = Field(ge=0, le=100)
    published_at: str | None = None
    accessed_at: str | None = None


class ResearchReport(BaseModel):
    topic: str
    summary: str
    key_facts: list[Evidence] = Field(default_factory=list)
    unverified_claims: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    recommended_angle: str = ""
    sources: list[SourceReference] = Field(default_factory=list)
    contradictions: list[str] = Field(default_factory=list)

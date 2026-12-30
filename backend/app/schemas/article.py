from pydantic import BaseModel, Field


class ArticleSection(BaseModel):
    heading: str
    paragraphs: list[str] = Field(default_factory=list)


class ArticleContent(BaseModel):
    sections: list[ArticleSection] = Field(default_factory=list)


class ArticleDraft(BaseModel):
    title: str
    slug: str
    summary: str
    category: str
    content: ArticleContent
    seo_title: str
    seo_description: str
    source_urls: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)

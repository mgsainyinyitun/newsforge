import re

from bs4 import BeautifulSoup

REMOVE_TAGS = (
    "script",
    "style",
    "noscript",
    "svg",
    "canvas",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "iframe",
    "button",
)

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "have", "has",
    "are", "was", "were", "will", "would", "could", "should", "about",
    "into", "over", "after", "before", "their", "there", "they", "them",
    "than", "then", "when", "where", "which", "while", "what", "who",
    "how", "why", "not", "but", "its", "it's", "itself", "also", "been",
    "being", "more", "most", "other", "some", "such", "only", "just",
    "very", "can", "may", "might", "must", "shall", "new", "news",
    "said", "says", "according", "report", "reports", "reported",
}


def extract_main_text(html: str, *, max_chars: int = 15_000) -> str:
    soup = BeautifulSoup(html, "html.parser")

    for tag in soup.find_all(REMOVE_TAGS):
        tag.decompose()

    container = (
        soup.find("article")
        or soup.find("main")
        or soup.find(attrs={"role": "main"})
        or soup.body
        or soup
    )

    raw_text = container.get_text(separator="\n")
    lines = []

    for line in raw_text.splitlines():
        cleaned = re.sub(r"\s+", " ", line).strip()
        if len(cleaned) < 25:
            continue
        if cleaned.lower() in {"advertisement", "sign up", "subscribe"}:
            continue
        lines.append(cleaned)

    text = "\n".join(lines)
    return text[:max_chars]


def _tokens(text: str) -> set[str]:
    return {
        token
        for token in re.findall(r"[a-zA-Z0-9][a-zA-Z0-9'-]{2,}", text.lower())
        if token not in STOPWORDS
    }


def extract_evidence_passages(
    text: str,
    claim: str,
    *,
    max_passages: int = 5,
    max_chars_per_passage: int = 700,
) -> list[str]:
    passages = [p.strip() for p in re.split(r"\n+", text) if len(p.strip()) >= 40]
    if not passages:
        passages = [text.strip()] if text.strip() else []

    claim_terms = _tokens(claim)
    if not claim_terms:
        return [p[:max_chars_per_passage] for p in passages[:max_passages]]

    scored: list[tuple[float, int, str]] = []
    for index, passage in enumerate(passages):
        passage_terms = _tokens(passage)
        if not passage_terms:
            continue
        overlap = len(claim_terms & passage_terms)
        score = overlap / len(claim_terms)
        if overlap > 0:
            scored.append((score, -index, passage))

    scored.sort(reverse=True)
    selected = [passage[:max_chars_per_passage] for _, _, passage in scored[:max_passages]]

    if not selected:
        selected = [p[:max_chars_per_passage] for p in passages[: min(3, max_passages)]]

    return selected

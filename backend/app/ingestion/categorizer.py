CATEGORY_KEYWORDS = {
    "artificial-intelligence": [
        "artificial intelligence",
        "generative ai",
        "large language model",
        "llm",
        "chatgpt",
        "openai",
        "deepseek",
        "anthropic",
        "machine learning",
        "neural network",
    ],
    "technology": [
        "software",
        "programming",
        "developer",
        "computer",
        "linux",
        "cloud computing",
        "cybersecurity",
        "database",
        "smartphone",
    ],
    "business": [
        "company",
        "revenue",
        "earnings",
        "stock",
        "market",
        "investment",
        "startup",
        "acquisition",
    ],
    "science": [
        "research",
        "scientist",
        "study",
        "space",
        "physics",
        "biology",
        "discovery",
    ],
    "world": [
        "government",
        "president",
        "parliament",
        "international",
        "diplomacy",
        "election",
    ],
}


def categorize_news(
    title: str,
    summary: str | None,
) -> str:
    """
    Basic keyword-based classification.

    This is a preliminary rule-based classifier, not an AI fact-checker.
    """

    text = f"{title} {summary or ''}".lower()

    scores = {}

    for category, keywords in CATEGORY_KEYWORDS.items():
        scores[category] = sum(
            text.count(keyword)
            for keyword in keywords
        )

    best_category = max(scores, key=scores.get)

    if scores[best_category] == 0:
        return "general"

    return best_category

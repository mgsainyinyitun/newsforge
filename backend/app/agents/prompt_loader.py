from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"

PROMPT_FILES = {
    "researcher": "researcher.md",
    "fact_checker": "fact_checker.md",
    "journalist": "journalist.md",
    "editorial_qa": "editorial_qa.md",
    "seo": "seo.md",
    "editor_in_chief": "editor_in_chief.md",
    "video_scriptwriter": "video_scriptwriter.md",
    "storyboard_director": "storyboard_director.md",
    "video_editor": "video_editor.md",
}


def load_prompt_file(agent_name: str) -> str:
    filename = PROMPT_FILES.get(agent_name)
    if not filename:
        raise ValueError(f"Unknown agent prompt: {agent_name}")
    path = PROMPTS_DIR / filename
    return path.read_text(encoding="utf-8")

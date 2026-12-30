from app.core.exceptions import WorkflowTransitionError

DISCOVERED = "discovered"
RESEARCHING = "researching"
FACT_CHECKING = "fact_checking"
WRITING = "writing"
QA_REVIEW = "qa_review"
PENDING_APPROVAL = "pending_approval"
APPROVED = "approved"
PUBLISHED = "published"
NEEDS_REVISION = "needs_revision"
REJECTED = "rejected"
ON_HOLD = "on_hold"
FAILED = "failed"
ARCHIVED = "archived"

ALL_STATES = {
    DISCOVERED,
    RESEARCHING,
    FACT_CHECKING,
    WRITING,
    QA_REVIEW,
    PENDING_APPROVAL,
    APPROVED,
    PUBLISHED,
    NEEDS_REVISION,
    REJECTED,
    ON_HOLD,
    FAILED,
    ARCHIVED,
}

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    DISCOVERED: {RESEARCHING, ON_HOLD, FAILED, REJECTED, ARCHIVED},
    RESEARCHING: {FACT_CHECKING, NEEDS_REVISION, FAILED, ON_HOLD},
    FACT_CHECKING: {WRITING, NEEDS_REVISION, FAILED, ON_HOLD},
    WRITING: {QA_REVIEW, NEEDS_REVISION, FAILED, ON_HOLD},
    QA_REVIEW: {PENDING_APPROVAL, NEEDS_REVISION, FAILED, ON_HOLD},
    PENDING_APPROVAL: {APPROVED, REJECTED, NEEDS_REVISION, ON_HOLD},
    APPROVED: {PUBLISHED, REJECTED, NEEDS_REVISION, ON_HOLD},
    NEEDS_REVISION: {RESEARCHING, WRITING, QA_REVIEW, REJECTED, FAILED, ON_HOLD},
    ON_HOLD: {RESEARCHING, WRITING, QA_REVIEW, NEEDS_REVISION, REJECTED, ARCHIVED},
    FAILED: {RESEARCHING, WRITING, QA_REVIEW, ON_HOLD, ARCHIVED},
    PUBLISHED: {ARCHIVED},
    REJECTED: {ARCHIVED},
    ARCHIVED: set(),
}

WORKFLOW_ACTOR_TYPES = {"workflow", "system", "agent", "editor_in_chief"}
WORKFLOW_ALLOWED_TARGETS = {
    RESEARCHING,
    FACT_CHECKING,
    WRITING,
    QA_REVIEW,
    PENDING_APPROVAL,
    NEEDS_REVISION,
    FAILED,
    ON_HOLD,
}
HUMAN_ALLOWED_TARGETS = ALL_STATES - {PUBLISHED}

ARTICLE_STATUSES = ALL_STATES | {"draft", "scheduled", "ready_for_writing"}

ACTIVE_PIPELINE_STATES = {
    RESEARCHING,
    FACT_CHECKING,
    WRITING,
    QA_REVIEW,
}


def normalize_state(state: str) -> str:
    normalized = (state or "").strip().lower()
    if normalized not in ALL_STATES:
        raise WorkflowTransitionError(f"Unknown workflow state: {state!r}")
    return normalized


def can_transition(from_state: str, to_state: str, actor_type: str) -> bool:
    from_state = normalize_state(from_state)
    to_state = normalize_state(to_state)

    if to_state not in ALLOWED_TRANSITIONS.get(from_state, set()):
        return False

    actor_type = (actor_type or "").lower()
    if actor_type == "publisher":
        return from_state == APPROVED and to_state == PUBLISHED
    if actor_type in WORKFLOW_ACTOR_TYPES:
        return to_state in WORKFLOW_ALLOWED_TARGETS and from_state != PUBLISHED
    if actor_type in {"human", "admin"}:
        return to_state in HUMAN_ALLOWED_TARGETS
    return False


def validate_transition(from_state: str, to_state: str, actor_type: str) -> tuple[str, str]:
    normalized_from = normalize_state(from_state)
    normalized_to = normalize_state(to_state)
    if not can_transition(normalized_from, normalized_to, actor_type):
        raise WorkflowTransitionError(
            f"Transition {normalized_from} -> {normalized_to} is not permitted "
            f"for actor type {actor_type!r}"
        )
    return normalized_from, normalized_to

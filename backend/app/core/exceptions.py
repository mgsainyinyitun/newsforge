class NewsForgeError(Exception):
    pass


class AgentExecutionError(NewsForgeError):
    pass


class InvalidAgentOutputError(AgentExecutionError):
    pass


class BudgetExceededError(NewsForgeError):
    pass


class ConcurrencyLimitError(NewsForgeError):
    pass


class WorkflowTransitionError(NewsForgeError):
    pass


class URLValidationError(NewsForgeError):
    pass


class PageFetchError(NewsForgeError):
    pass


class ApprovalError(NewsForgeError):
    pass


class AgentControlError(NewsForgeError):
    pass


class AdminAuthError(NewsForgeError):
    pass


class AdminOperationError(NewsForgeError):
    pass

import asyncio
import logging
from typing import Awaitable, Callable, TypeVar

from app.core.exceptions import AgentControlError, BudgetExceededError, ConcurrencyLimitError

logger = logging.getLogger(__name__)

T = TypeVar("T")


async def run_with_retries(
    operation: Callable[[int], Awaitable[T]],
    *,
    max_retries: int,
    on_retry: Callable[[int, Exception], Awaitable[None]] | None = None,
    base_delay_seconds: float = 1.0,
) -> T:
    last_error: Exception | None = None

    for attempt in range(max_retries + 1):
        try:
            return await operation(attempt)
        except (AgentControlError, BudgetExceededError, ConcurrencyLimitError):
            raise
        except Exception as exc:
            last_error = exc
            if attempt >= max_retries:
                raise
            next_attempt = attempt + 1
            logger.warning(
                "Operation failed (attempt %s/%s): %s",
                next_attempt,
                max_retries + 1,
                exc,
            )
            if on_retry is not None:
                await on_retry(next_attempt, exc)
            await asyncio.sleep(min(20.0, base_delay_seconds * (2**attempt)))

    if last_error is not None:
        raise last_error
    raise RuntimeError("Retry operation failed without an exception")

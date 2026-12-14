"""What the server has spent on the services since it started, and what keeps that in bounds."""
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

spent = {"usd": 0.0, "chars": 0}
_asked: defaultdict[tuple[str, str], deque[float]] = defaultdict(deque)


def limit(name: str) -> float:
    return float(os.getenv(name) or 0)


def over_budget() -> bool:
    budget = limit("VOICE_AGENT_BUDGET_USD")
    return bool(budget) and spent["usd"] >= budget


async def not_too_often(request: Request) -> None:
    """At most INTELLIGENT_UI_PER_MINUTE requests a minute (60 unless set, 0 for no limit) to one address from one visitor."""
    most = int(os.getenv("INTELLIGENT_UI_PER_MINUTE") or 60)
    if not most:
        return
    now = time.monotonic()
    for who in [w for w, times in _asked.items() if now - times[-1] > 60]:
        del _asked[who]
    times = _asked[(request.client.host if request.client else "", request.url.path)]
    while times and now - times[0] > 60:
        times.popleft()
    if len(times) >= most:
        raise HTTPException(429, "Too many requests in one minute. Wait a moment and try again.")
    times.append(now)

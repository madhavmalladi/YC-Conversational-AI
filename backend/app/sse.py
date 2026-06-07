"""In-memory SSE hub: one asyncio.Queue list per deliberation.

The orchestrator publishes events; the /stream endpoint drains. Dead simple by
design (plan §10.1) — the UI can always fall back to GET /deliberations/{id}.
"""
from __future__ import annotations

import asyncio
import json
from collections import defaultdict

_subscribers: dict[str, list[asyncio.Queue]] = defaultdict(list)


def subscribe(deliberation_id: str) -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue()
    _subscribers[deliberation_id].append(q)
    return q


def unsubscribe(deliberation_id: str, q: asyncio.Queue) -> None:
    try:
        _subscribers[deliberation_id].remove(q)
    except ValueError:
        pass


def publish(deliberation_id: str, event: dict) -> None:
    """Non-blocking fan-out to all current subscribers of a deliberation."""
    for q in list(_subscribers.get(deliberation_id, [])):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:  # pragma: no cover
            pass


def format_sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"

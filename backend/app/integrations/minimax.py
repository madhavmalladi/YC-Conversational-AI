"""Minimax — agent reasoning engine.

Produces one typed action (OFFER/COUNTEROFFER/ACCEPT/REJECT/ESCALATE). Mock =
the scripted action table keyed by the deliberation's cursor, guaranteeing the
demo arc. Real output is validated against AgentAction; on parse failure we
fall back to the scripted action so the loop never stalls (plan §7.4, §10.1).
"""
from __future__ import annotations

import json
import logging

import httpx

from ..config import settings
from ..fixtures.scripted_actions import action_at
from ..models import AgentAction

log = logging.getLogger("mesa.minimax")

_SCHEMA_HINT = (
    'Return ONLY JSON: {"type": "OFFER|COUNTEROFFER|ACCEPT|REJECT|ESCALATE", '
    '"actor": "requester|provider", "terms": {...}, "reasoning": "..."}'
)


def _scripted(cursor: int) -> AgentAction | None:
    raw = action_at(cursor)
    if raw is None:
        return None
    return AgentAction(**raw)


def _real_act(role: str, persona: str, history: list[dict], context: dict, cursor: int) -> AgentAction:
    headers = {"Authorization": f"Bearer {settings.minimax_api_key}"}
    prompt = {
        "model": settings.minimax_model,
        "messages": [
            {"role": "system", "content": f"{persona}\n\n{_SCHEMA_HINT}"},
            {
                "role": "user",
                "content": json.dumps(
                    {"role": role, "history": history, "retrieved_context": context}
                ),
            },
        ],
    }
    resp = httpx.post(
        f"{settings.minimax_base_url}/v1/text/chatcompletion_v2",
        headers=headers,
        json=prompt,
        timeout=20.0,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    # Validate against the strict schema; raises on failure -> caught by caller.
    return AgentAction(**json.loads(content))


def act(role: str, persona: str, history: list[dict], context: dict, cursor: int) -> AgentAction:
    if settings.use_real_minimax and settings.minimax_api_key:
        try:
            return _real_act(role, persona, history, context, cursor)
        except Exception as e:  # noqa: BLE001 — scripted fallback keeps loop alive
            log.warning("Minimax real call failed/invalid, using scripted action: %s", e)
    scripted = _scripted(cursor)
    if scripted is None:
        # Defensive: nothing scripted left -> accept to close gracefully.
        return AgentAction(type="ACCEPT", actor=role, terms=context.get("terms", {}), reasoning="No further actions.")
    return scripted

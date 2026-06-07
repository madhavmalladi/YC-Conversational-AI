"""Moss — real-time retrieval (lead sponsor).

Before every agent action, retrieve relevant policies, contract terms, and
historical precedents across three indexes. Mock = keyword/tag match over the
seeded JSON index returning the exact real-API shape.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import httpx

from ..config import settings

log = logging.getLogger("mesa.moss")
_INDEX_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "moss_index.json"


def _load_index() -> dict:
    return json.loads(_INDEX_PATH.read_text())


# In-memory index so uploaded documents can be added at runtime (Unsiloed flow).
_INDEX: dict = _load_index()


def index_document(doc_id: str, chunks: list[dict]) -> int:
    """Add extracted chunks to the in-memory Moss index as retrievable terms."""
    added = 0
    for i, ch in enumerate(chunks):
        _INDEX.setdefault("terms", []).append(
            {
                "id": f"{doc_id}#chunk_{i}",
                "text": ch.get("text", ""),
                "tags": _tokenize(ch.get("text", "")),
            }
        )
        added += 1
    return added


def _tokenize(text: str) -> list[str]:
    return [t.strip(".,;:()").lower() for t in text.split() if len(t) > 3]


def _score(item: dict, query_tokens: set[str]) -> int:
    tags = set(item.get("tags", []))
    text_tokens = set(_tokenize(item.get("text", "")))
    return len(query_tokens & tags) * 2 + len(query_tokens & text_tokens)


def _mock_retrieve(query: str, k: int) -> dict:
    qt = set(_tokenize(query))
    out: dict[str, list] = {}
    for bucket in ("policies", "terms", "precedents"):
        scored = sorted(
            (( _score(it, qt), it) for it in _INDEX.get(bucket, [])),
            key=lambda x: x[0],
            reverse=True,
        )
        out[bucket] = [it for s, it in scored if s > 0][:k]
        if not out[bucket]:  # always return something visible on screen
            out[bucket] = _INDEX.get(bucket, [])[:1]
    return out


def _real_retrieve(query: str, indexes: list[str], k: int) -> dict:
    headers = {"Authorization": f"Bearer {settings.moss_api_key}"}
    resp = httpx.post(
        f"{settings.moss_base_url}/v1/retrieve",
        headers=headers,
        json={
            "project_id": settings.moss_project_id,
            "query": query,
            "indexes": indexes,
            "k": k,
        },
        timeout=10.0,
    )
    resp.raise_for_status()
    data = resp.json()
    return {
        "policies": data.get("policies", []),
        "terms": data.get("terms", []),
        "precedents": data.get("precedents", []),
    }


def retrieve(query: str, indexes: list[str] | None = None, k: int = 3) -> dict:
    indexes = indexes or ["policies", "documents", "history"]
    if settings.use_real_moss and settings.moss_api_key:
        try:
            return _real_retrieve(query, indexes, k)
        except Exception as e:  # noqa: BLE001 — fall back to mock per golden rule
            log.warning("Moss real call failed, using mock: %s", e)
    return _mock_retrieve(query, k)

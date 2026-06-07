from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException

from .. import db, orchestrator
from ..models import HitlDecisionRequest, Status

router = APIRouter(prefix="/api/hitl", tags=["hitl"])


@router.get("/queue")
def hitl_queue():
    """Pending escalations: the latest HITL_TRIGGERED for each AWAITING_HUMAN deliberation."""
    with db.get_conn() as conn:
        delibs = conn.execute(
            "SELECT id, title FROM deliberations WHERE status=?", (Status.AWAITING_HUMAN,)
        ).fetchall()
        out = []
        for d in delibs:
            ev = conn.execute(
                "SELECT * FROM events WHERE deliberation_id=? AND type='HITL_TRIGGERED' ORDER BY seq DESC LIMIT 1",
                (d["id"],),
            ).fetchone()
            if ev is None:
                continue
            payload = json.loads(ev["payload_json"])
            out.append(
                {
                    "deliberation_id": d["id"],
                    "title": d["title"],
                    "summary": payload.get("summary"),
                    "audio_url": payload.get("audio_url"),
                    "alternative": payload.get("alternative"),
                    "blocked_terms": payload.get("blocked_terms"),
                    "created_at": ev["created_at"],
                }
            )
        return out


@router.post("/{delib_id}/decision")
def hitl_decision(delib_id: str, req: HitlDecisionRequest):
    with db.get_conn() as conn:
        try:
            return orchestrator.hitl_decision(
                conn, delib_id, req.approve, req.alternative, req.reviewer, req.note
            )
        except ValueError as e:
            raise HTTPException(404, str(e))

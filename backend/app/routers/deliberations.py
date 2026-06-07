from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from .. import db, orchestrator, seed, sse
from ..events import emit, load_events
from ..models import (
    Actor,
    CreateDeliberationRequest,
    EventType,
    RunRequest,
    Status,
)
from ..seed import AGENT_PROVIDER, AGENT_REQUESTER
from ..fixtures.scripted_actions import COMPLIANT_OFFER

router = APIRouter(prefix="/api/deliberations", tags=["deliberations"])

DEFAULT_TITLE = "Diagnosis-code data license"


def _commitment_for(conn, delib_id: str) -> dict | None:
    row = conn.execute(
        "SELECT * FROM commitment_records WHERE deliberation_id=? ORDER BY created_at DESC LIMIT 1",
        (delib_id,),
    ).fetchone()
    if row is None:
        return None
    d = dict(row)
    d["terms"] = json.loads(d.pop("terms_json"))
    return d


@router.post("")
def create_deliberation(req: CreateDeliberationRequest):
    requester_id = req.requester_agent_id or AGENT_REQUESTER
    provider_id = req.provider_agent_id or AGENT_PROVIDER
    initial_terms = req.initial_terms or dict(COMPLIANT_OFFER)

    with db.get_conn() as conn:
        req_agent = conn.execute("SELECT * FROM agents WHERE id=?", (requester_id,)).fetchone()
        prov_agent = conn.execute("SELECT * FROM agents WHERE id=?", (provider_id,)).fetchone()
        if req_agent is None or prov_agent is None:
            raise HTTPException(400, "requester/provider agent not found (run seed?)")

        delib_id = db.new_id("delib")
        ts = db.now_iso()
        ctx = {"terms": initial_terms, "cursor": 0, "history": [], "accepted": []}
        conn.execute(
            """INSERT INTO deliberations
               (id, title, status, requester_agent_id, provider_agent_id, current_turn, context_json, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (delib_id, req.title or DEFAULT_TITLE, Status.NEGOTIATING, requester_id, provider_id,
             Actor.REQUESTER, json.dumps(ctx), ts, ts),
        )

        req_org = conn.execute("SELECT name FROM organizations WHERE id=?", (req_agent["org_id"],)).fetchone()["name"]
        prov_org = conn.execute("SELECT name FROM organizations WHERE id=?", (prov_agent["org_id"],)).fetchone()["name"]
        emit(conn, delib_id, EventType.NEGOTIATION_STARTED, Actor.SYSTEM,
             {"subject": req.title or DEFAULT_TITLE, "requester": req_org, "provider": prov_org})

        status = Status.NEGOTIATING
        if req.auto_first_step:
            status = orchestrator.step(conn, delib_id)["status"]

    return {"deliberation_id": delib_id, "status": status}


@router.get("")
def list_deliberations():
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT id, title, status, updated_at FROM deliberations ORDER BY updated_at DESC"
        ).fetchall()
        return db.rows_to_dicts(rows)


@router.get("/{delib_id}")
def get_deliberation(delib_id: str):
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM deliberations WHERE id=?", (delib_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "deliberation not found")
        delib = dict(row)
        delib["context"] = json.loads(delib.pop("context_json"))
        return {
            "deliberation": delib,
            "events": load_events(conn, delib_id),
            "commitment": _commitment_for(conn, delib_id),
        }


@router.post("/{delib_id}/step")
def step_deliberation(delib_id: str):
    with db.get_conn() as conn:
        try:
            return orchestrator.step(conn, delib_id)
        except ValueError as e:
            raise HTTPException(404, str(e))


@router.post("/{delib_id}/run")
def run_deliberation(delib_id: str, req: RunRequest):
    with db.get_conn() as conn:
        try:
            return orchestrator.run(conn, delib_id, max_steps=req.max_steps)
        except ValueError as e:
            raise HTTPException(404, str(e))


@router.get("/{delib_id}/stream")
async def stream_deliberation(delib_id: str):
    queue = sse.subscribe(delib_id)

    async def event_gen():
        try:
            # Replay current events so a late subscriber is in sync immediately.
            with db.get_conn() as conn:
                for ev in load_events(conn, delib_id):
                    yield sse.format_sse(ev)
            while True:
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield sse.format_sse(ev)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            sse.unsubscribe(delib_id, queue)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/demo/reset")
def demo_reset():
    """Reseed a clean slate for a rehearsal/demo run."""
    seed.reset_deliberations()
    return {"status": "reset"}

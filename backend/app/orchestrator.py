"""Deliberation Orchestrator — the heart of Mesa.

A state machine that advances a deliberation one typed action at a time:
  Moss.retrieve -> Minimax.act -> emit action event -> TrueFoundry.enforce
  PASS  -> apply terms, maybe COMMITMENT_CREATED, advance turn
  FAIL  -> POLICY_BLOCKED + HITL_TRIGGERED (Qwen briefing), pause loop
Every emitted event is hash-chain anchored via app.events.emit.
"""
from __future__ import annotations

import hashlib
import json

from . import db
from .events import emit
from .integrations import aws, minimax, moss, qwen, truefoundry
from .models import Actor, EventType, Status, TERMINAL

SIGNING_KEY_ID = "mesa-signing-key-v1"


# ── context helpers ──────────────────────────────────────────────────────────
def _ctx(delib) -> dict:
    return json.loads(delib["context_json"])


def _save(conn, delib_id: str, *, status: str | None = None, current_turn: str | None = None, ctx: dict | None = None):
    sets, params = [], []
    if status is not None:
        sets.append("status=?"); params.append(status)
    if current_turn is not None:
        sets.append("current_turn=?"); params.append(current_turn)
    if ctx is not None:
        sets.append("context_json=?"); params.append(json.dumps(ctx))
    sets.append("updated_at=?"); params.append(db.now_iso())
    params.append(delib_id)
    conn.execute(f"UPDATE deliberations SET {', '.join(sets)} WHERE id=?", params)


def _load(conn, delib_id: str):
    row = conn.execute("SELECT * FROM deliberations WHERE id=?", (delib_id,)).fetchone()
    return row


def _agent(conn, agent_id: str) -> dict:
    return dict(conn.execute("SELECT * FROM agents WHERE id=?", (agent_id,)).fetchone())


def _all_policies(conn) -> list[dict]:
    return db.rows_to_dicts(conn.execute("SELECT * FROM policies").fetchall())


# ── retrieval / enforcement helpers ──────────────────────────────────────────
def _moss_query(action: dict) -> str:
    terms = action.get("terms", {})
    parts = [action.get("type", ""), terms.get("data_scope", "")]
    parts += terms.get("fields_requested", [])
    return " ".join(p for p in parts if p)


ACTION_EVENT = {
    "OFFER": EventType.OFFER_MADE,
    "COUNTEROFFER": EventType.COUNTEROFFER_MADE,
    "ACCEPT": EventType.OFFER_ACCEPTED,
}


def _compliant_alternative(terms: dict, forbidden: list[str]) -> dict:
    """Down-scope blocked terms into a compliant alternative for HITL."""
    alt = dict(terms)
    fields = [f for f in alt.get("fields_requested", []) if f not in forbidden]
    if "diagnosis_code" in forbidden and "diagnosis_code" in terms.get("fields_requested", []):
        if "diagnosis_category" not in fields:
            fields.insert(0, "diagnosis_category")
        alt["data_scope"] = "aggregate_diagnosis_category"
    alt["fields_requested"] = fields
    return alt


# ── public API ───────────────────────────────────────────────────────────────
def step(conn, delib_id: str) -> dict:
    """Advance exactly one agent turn. Returns {events, status}."""
    delib = _load(conn, delib_id)
    if delib is None:
        raise ValueError("deliberation not found")
    if delib["status"] in TERMINAL or delib["status"] == Status.AWAITING_HUMAN:
        return {"events": [], "status": delib["status"]}

    ctx = _ctx(delib)
    cursor = ctx.get("cursor", 0)
    emitted: list[dict] = []

    role = delib["current_turn"]
    agent = _agent(conn, delib["requester_agent_id"] if role == Actor.REQUESTER else delib["provider_agent_id"])

    # 1) Minimax produces the typed action (scripted in mock mode).
    history = ctx.get("history", [])
    action = minimax.act(role, agent["persona"], history, {"terms": ctx.get("terms", {})}, cursor).model_dump()
    role = action["actor"]  # honor the scripted actor

    # 2) Moss retrieval for this action's context (lead-sponsor visibility).
    retrieved = moss.retrieve(_moss_query(action), indexes=["policies", "documents", "history"], k=3)
    emitted.append(
        emit(conn, delib_id, EventType.CONTEXT_RETRIEVED, Actor.SYSTEM, {"query": _moss_query(action), **retrieved})
    )

    # 3) Emit the action event. An ACCEPT ratifies the terms already on the
    #    table (e.g. a human-approved alternative); it never re-writes them.
    if action["type"] == "ACCEPT":
        action_terms = ctx.get("terms", {})
    else:
        action_terms = action.get("terms") or ctx.get("terms", {})
    event_type = ACTION_EVENT.get(action["type"], EventType.OFFER_MADE)
    emitted.append(
        emit(conn, delib_id, event_type, role, {"terms": action_terms, "reasoning": action.get("reasoning", "")})
    )

    # 4) TrueFoundry enforcement.
    policies = _all_policies(conn)
    verdict = truefoundry.enforce(action, action_terms, policies)

    if verdict["decision"] == "FAIL":
        return _handle_block(conn, delib_id, ctx, cursor, action, action_terms, verdict, policies, emitted)

    # PASS — apply terms and advance.
    ctx["terms"] = action_terms
    ctx.setdefault("history", []).append({"role": role, "action": action["type"], "terms": action_terms})

    if action["type"] == "ACCEPT":
        accepted = set(ctx.get("accepted", []))
        accepted.add(role)
        ctx["accepted"] = sorted(accepted)
        if {"requester", "provider"} <= accepted:
            ctx["cursor"] = cursor + 1
            _save(conn, delib_id, ctx=ctx)
            emitted.append(_create_commitment(conn, delib_id, ctx))
            _save(conn, delib_id, status=Status.COMMITTED, ctx=ctx)
            return {"events": emitted, "status": Status.COMMITTED}

    ctx["cursor"] = cursor + 1
    next_turn = Actor.PROVIDER if role == Actor.REQUESTER else Actor.REQUESTER
    _save(conn, delib_id, status=Status.NEGOTIATING, current_turn=next_turn, ctx=ctx)
    return {"events": emitted, "status": Status.NEGOTIATING}


def _handle_block(conn, delib_id, ctx, cursor, action, action_terms, verdict, policies, emitted):
    emitted.append(
        emit(
            conn, delib_id, EventType.POLICY_BLOCKED, Actor.POLICY_ENGINE,
            {
                "blocked_action": ACTION_EVENT.get(action["type"], "OFFER_MADE"),
                "triggered_policies": verdict["triggered_policies"],
                "reason": verdict["reason"],
                "moss_provenance": [
                    p.get("source_doc_id") for p in verdict["triggered_policies"] if p.get("source_doc_id")
                ],
            },
        )
    )

    forbidden = truefoundry.forbidden_fields(policies)
    alternative = _compliant_alternative(action_terms, forbidden)
    triggered = verdict["triggered_policies"][0] if verdict["triggered_policies"] else {}
    summary = (
        f"{action['actor'].title()} requested fields blocked by policy "
        f"{triggered.get('code', 'POLICY')}. Suggested compliant alternative: "
        f"{alternative.get('data_scope')} with fields {', '.join(alternative.get('fields_requested', []))}."
    )

    audio_url = qwen.tts(summary, f"briefing_{delib_id}_{cursor}.mp3")
    emitted.append(
        emit(
            conn, delib_id, EventType.HITL_TRIGGERED, Actor.SYSTEM,
            {
                "summary": summary,
                "audio_url": audio_url,
                "alternative": alternative,
                "blocked_terms": action_terms,
                "requires": "human_decision",
            },
        )
    )

    # Pause loop; remember where to resume and what to inject on approval.
    ctx["pending_hitl"] = {"alternative": alternative, "summary": summary, "blocked_cursor": cursor}
    _save(conn, delib_id, status=Status.AWAITING_HUMAN, ctx=ctx)
    return {"events": emitted, "status": Status.AWAITING_HUMAN}


def run(conn, delib_id: str, max_steps: int = 8) -> dict:
    """Auto-advance until terminal or AWAITING_HUMAN."""
    last_status = _load(conn, delib_id)["status"]
    for _ in range(max_steps):
        result = step(conn, delib_id)
        last_status = result["status"]
        if last_status in TERMINAL or last_status == Status.AWAITING_HUMAN:
            break
    return {"status": last_status}


def hitl_decision(conn, delib_id: str, approve: bool, alternative: dict | None, reviewer: str, note: str) -> dict:
    delib = _load(conn, delib_id)
    if delib is None:
        raise ValueError("deliberation not found")
    if delib["status"] != Status.AWAITING_HUMAN:
        return {"events": [], "status": delib["status"]}

    ctx = _ctx(delib)
    pending = ctx.get("pending_hitl", {})
    emitted: list[dict] = []

    if not approve:
        emitted.append(
            emit(conn, delib_id, EventType.HITL_REJECTED, Actor.HUMAN,
                 {"reviewer": reviewer, "reason": note or "No compliant alternative; terminate negotiation."})
        )
        ctx.pop("pending_hitl", None)
        _save(conn, delib_id, status=Status.TERMINATED, ctx=ctx)
        return {"events": emitted, "status": Status.TERMINATED}

    chosen = alternative or pending.get("alternative", {})
    emitted.append(
        emit(conn, delib_id, EventType.HITL_APPROVED, Actor.HUMAN,
             {"reviewer": reviewer, "approved_alternative": chosen, "note": note or "Approved compliant alternative."})
    )

    # Inject the approved alternative as the live terms and skip past the blocked action.
    ctx["terms"] = chosen
    ctx.setdefault("history", []).append({"role": "human", "action": "APPROVE", "terms": chosen})
    ctx["cursor"] = pending.get("blocked_cursor", ctx.get("cursor", 0)) + 1
    ctx.pop("pending_hitl", None)
    next_turn = Actor.PROVIDER  # provider responds to the approved alternative first
    _save(conn, delib_id, status=Status.NEGOTIATING, current_turn=next_turn, ctx=ctx)

    # Resume the loop automatically so the demo flows on a single click.
    resumed = run(conn, delib_id, max_steps=6)
    return {"events": emitted, "status": resumed["status"]}


# ── commitment ───────────────────────────────────────────────────────────────
def _create_commitment(conn, delib_id: str, ctx: dict) -> dict:
    delib = _load(conn, delib_id)
    req_agent = _agent(conn, delib["requester_agent_id"])
    prov_agent = _agent(conn, delib["provider_agent_id"])
    terms = ctx.get("terms", {})

    canonical = json.dumps(terms, sort_keys=True, separators=(",", ":"))
    signature = "sha256:" + hashlib.sha256((canonical + SIGNING_KEY_ID).encode()).hexdigest()

    from .audit import head_hash
    event_hash = head_hash(conn, delib_id)

    cmt_id = db.new_id("cmt")
    s3_uri = aws.put_object(
        f"{delib_id}/commitments/{cmt_id}.json",
        {"commitment_id": cmt_id, "terms": terms, "signature": signature, "event_hash": event_hash},
    )
    created = db.now_iso()
    conn.execute(
        """INSERT INTO commitment_records
           (id, deliberation_id, terms_json, requester_org_id, provider_org_id, event_hash, signature, s3_uri, created_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (cmt_id, delib_id, json.dumps(terms), req_agent["org_id"], prov_agent["org_id"],
         event_hash, signature, s3_uri, created),
    )
    return emit(
        conn, delib_id, EventType.COMMITMENT_CREATED, Actor.SYSTEM,
        {"commitment_id": cmt_id, "final_terms": terms, "signature": signature, "s3_uri": s3_uri},
    )

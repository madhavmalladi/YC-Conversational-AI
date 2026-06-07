"""Single choke-point for emitting an event.

Every emit: (1) persists to SQLite, (2) anchors to the hash chain + S3 mirror,
(3) publishes to SSE. This uniformity is what keeps the UI/audit/SSE dumb and
reliable (plan §4).
"""
from __future__ import annotations

import json

from . import audit, db, sse


def emit(conn, deliberation_id: str, type_: str, actor: str, payload: dict) -> dict:
    seq_row = conn.execute(
        "SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM events WHERE deliberation_id=?",
        (deliberation_id,),
    ).fetchone()
    seq = seq_row["next"]

    event_id = db.new_id("evt")
    created = db.now_iso()
    envelope = {
        "id": event_id,
        "deliberation_id": deliberation_id,
        "seq": seq,
        "type": type_,
        "actor": actor,
        "created_at": created,
        "payload": payload,
    }

    conn.execute(
        """INSERT INTO events (id, deliberation_id, seq, type, actor, payload_json, created_at)
           VALUES (?,?,?,?,?,?,?)""",
        (event_id, deliberation_id, seq, type_, actor, json.dumps(payload), created),
    )
    audit.anchor(conn, deliberation_id, envelope)

    # Publish after the DB write so subscribers never see an event we failed to persist.
    sse.publish(deliberation_id, envelope)
    return envelope


def load_events(conn, deliberation_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM events WHERE deliberation_id=? ORDER BY seq ASC",
        (deliberation_id,),
    ).fetchall()
    return [
        {
            "id": r["id"],
            "deliberation_id": r["deliberation_id"],
            "seq": r["seq"],
            "type": r["type"],
            "actor": r["actor"],
            "created_at": r["created_at"],
            "payload": json.loads(r["payload_json"]),
        }
        for r in rows
    ]

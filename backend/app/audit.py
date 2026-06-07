"""Hash-chained, tamper-evident audit log.

Each event is anchored as {seq, prev_hash, hash=SHA256(prev_hash + canonical(event))}
and mirrored to S3 (real or local). Re-hashing on read powers the VERIFIED badge.
"""
from __future__ import annotations

import hashlib
import json

from . import db
from .integrations import aws

GENESIS = "0" * 64


def _canonical(obj: dict) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _hash(prev_hash: str, event: dict) -> str:
    return hashlib.sha256((prev_hash + _canonical(event)).encode()).hexdigest()


def anchor(conn, deliberation_id: str, event: dict) -> dict:
    """Append one event to the chain. Returns the new audit row."""
    row = conn.execute(
        "SELECT seq, hash FROM audit_chain WHERE deliberation_id=? ORDER BY seq DESC LIMIT 1",
        (deliberation_id,),
    ).fetchone()
    prev_hash = row["hash"] if row else GENESIS
    seq = (row["seq"] + 1) if row else 0

    h = _hash(prev_hash, event)
    key = f"{deliberation_id}/audit/{seq:04d}_{event['id']}.json"
    s3_uri = aws.put_object(key, {"prev_hash": prev_hash, "hash": h, "event": event})

    audit_id = db.new_id("aud")
    created = db.now_iso()
    conn.execute(
        """INSERT INTO audit_chain (id, deliberation_id, seq, event_id, prev_hash, hash, s3_uri, created_at)
           VALUES (?,?,?,?,?,?,?,?)""",
        (audit_id, deliberation_id, seq, event["id"], prev_hash, h, s3_uri, created),
    )
    return {
        "id": audit_id,
        "seq": seq,
        "event_id": event["id"],
        "prev_hash": prev_hash,
        "hash": h,
        "s3_uri": s3_uri,
        "created_at": created,
    }


def verify_chain(conn, deliberation_id: str) -> tuple[bool, list[dict]]:
    """Recompute the chain from stored events; return (verified, rows)."""
    chain = db.rows_to_dicts(
        conn.execute(
            "SELECT * FROM audit_chain WHERE deliberation_id=? ORDER BY seq ASC",
            (deliberation_id,),
        ).fetchall()
    )
    prev = GENESIS
    ok = True
    for link in chain:
        ev_row = conn.execute(
            "SELECT * FROM events WHERE id=?", (link["event_id"],)
        ).fetchone()
        if ev_row is None:
            ok = False
            break
        event = _event_to_envelope(ev_row)
        recomputed = _hash(prev, event)
        if recomputed != link["hash"] or link["prev_hash"] != prev:
            ok = False
            break
        prev = link["hash"]
    return ok, chain


def _event_to_envelope(row) -> dict:
    return {
        "id": row["id"],
        "deliberation_id": row["deliberation_id"],
        "seq": row["seq"],
        "type": row["type"],
        "actor": row["actor"],
        "created_at": row["created_at"],
        "payload": json.loads(row["payload_json"]),
    }


def head_hash(conn, deliberation_id: str) -> str:
    row = conn.execute(
        "SELECT hash FROM audit_chain WHERE deliberation_id=? ORDER BY seq DESC LIMIT 1",
        (deliberation_id,),
    ).fetchone()
    return row["hash"] if row else GENESIS

from __future__ import annotations

from fastapi import APIRouter

from .. import audit as audit_mod
from .. import db

router = APIRouter(prefix="/api/audit", tags=["audit"])


@router.get("/{delib_id}")
def get_audit(delib_id: str):
    """Return the hash chain and a freshly recomputed VERIFIED flag."""
    with db.get_conn() as conn:
        verified, chain = audit_mod.verify_chain(conn, delib_id)
        return {
            "deliberation_id": delib_id,
            "chain": [
                {
                    "seq": c["seq"],
                    "event_id": c["event_id"],
                    "prev_hash": c["prev_hash"],
                    "hash": c["hash"],
                    "s3_uri": c["s3_uri"],
                }
                for c in chain
            ],
            "verified": verified,
        }

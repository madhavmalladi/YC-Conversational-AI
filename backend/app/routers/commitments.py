from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException

from .. import audit, db

router = APIRouter(prefix="/api/commitments", tags=["commitments"])


@router.get("/{commitment_id}")
def get_commitment(commitment_id: str):
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM commitment_records WHERE id=?", (commitment_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "commitment not found")
        rec = dict(row)
        rec["terms"] = json.loads(rec.pop("terms_json"))
        verified, _ = audit.verify_chain(conn, rec["deliberation_id"])
        rec["verified"] = verified
        return rec

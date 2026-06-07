from __future__ import annotations

import json

from fastapi import APIRouter

from .. import db

router = APIRouter(prefix="/api/policies", tags=["policies"])


@router.get("")
def list_policies():
    with db.get_conn() as conn:
        rows = conn.execute("SELECT * FROM policies ORDER BY severity, code").fetchall()
        out = []
        for r in rows:
            d = dict(r)
            try:
                d["rule"] = json.loads(d.pop("rule_json"))
            except (json.JSONDecodeError, TypeError):
                d["rule"] = {}
            out.append(d)
        return out

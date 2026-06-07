"""The deterministic negotiation arc that guarantees the demo (plan §7.4, §10.4).

The orchestrator advances a cursor through this list one step per turn. The
Minimax mock (and the real-API fallback) returns SCRIPT[cursor]. This produces:
offer -> counteroffer -> blocked offer -> [HITL approve] -> accept -> commit.
"""
from __future__ import annotations

# Terms used across the arc.
COMPLIANT_OFFER = {
    "data_scope": "aggregate_claims",
    "fields_requested": ["age_band", "region"],
    "duration_months": 12,
    "price_usd": 50000,
}

PROVIDER_COUNTER = {
    "data_scope": "aggregate_claims",
    "fields_requested": ["age_band", "region"],
    "duration_months": 6,
    "price_usd": 65000,
}

# The offer that trips RESTRICTED_DIAGNOSIS_CODES.
BLOCKED_OFFER = {
    "data_scope": "raw_claims",
    "fields_requested": ["age_band", "region", "diagnosis_code"],
    "duration_months": 6,
    "price_usd": 65000,
}

# The compliant alternative a reviewer approves in HITL.
SUGGESTED_ALTERNATIVE = {
    "data_scope": "aggregate_diagnosis_category",
    "fields_requested": ["diagnosis_category", "age_band", "region"],
    "duration_months": 6,
    "price_usd": 60000,
}

SCRIPT: list[dict] = [
    {
        "type": "OFFER",
        "actor": "requester",
        "terms": COMPLIANT_OFFER,
        "reasoning": "Standard aggregate access for a cohort study.",
    },
    {
        "type": "COUNTEROFFER",
        "actor": "provider",
        "terms": PROVIDER_COUNTER,
        "reasoning": "Shorter term, higher price for compliance overhead.",
    },
    {
        "type": "OFFER",
        "actor": "requester",
        "terms": BLOCKED_OFFER,
        "reasoning": "Need raw diagnosis codes for sharper cohort stratification.",
    },
    # cursor 3+ executed after HITL approval injects the alternative terms
    {
        "type": "ACCEPT",
        "actor": "provider",
        "terms": SUGGESTED_ALTERNATIVE,
        "reasoning": "Category-level aggregation satisfies our compliance policy.",
    },
    {
        "type": "ACCEPT",
        "actor": "requester",
        "terms": SUGGESTED_ALTERNATIVE,
        "reasoning": "Acceptable; diagnosis categories preserve study power.",
    },
]


def action_at(cursor: int) -> dict | None:
    if 0 <= cursor < len(SCRIPT):
        return SCRIPT[cursor]
    return None

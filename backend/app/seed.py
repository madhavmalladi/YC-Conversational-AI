"""Seed deterministic demo data. Idempotent: clears and re-seeds base entities.

Seeds 2 orgs, 2 agents, the policy set (incl. RESTRICTED_DIAGNOSIS_CODES), and
2 ingested document fixtures. Deliberations/events/audit are left untouched so a
demo reset can reseed just the negotiation.
"""
from __future__ import annotations

import json

from . import db
from .integrations import moss, unsiloed

ORG_ACME = "org_acme"
ORG_HEALTH = "org_health"
AGENT_REQUESTER = "agent_acme_req"
AGENT_PROVIDER = "agent_health_prov"


def _seed_orgs(conn) -> None:
    ts = db.now_iso()
    orgs = [
        (ORG_ACME, "Acme Pharma", "pharma", ts),
        (ORG_HEALTH, "HealthData Co", "data_provider", ts),
    ]
    conn.executemany(
        "INSERT OR REPLACE INTO organizations (id, name, kind, created_at) VALUES (?,?,?,?)", orgs
    )


def _seed_agents(conn) -> None:
    ts = db.now_iso()
    agents = [
        (
            AGENT_REQUESTER, ORG_ACME, "Acme Negotiator", "requester",
            "You are Acme Pharma's data-licensing agent. You seek the richest dataset for cohort "
            "research at the best price, but must operate within counterparties' compliance policies.",
            ts,
        ),
        (
            AGENT_PROVIDER, ORG_HEALTH, "HealthData Steward", "provider",
            "You are HealthData Co's data-steward agent. You license aggregate claims data while "
            "strictly protecting restricted PHI such as raw diagnosis codes.",
            ts,
        ),
    ]
    conn.executemany(
        "INSERT OR REPLACE INTO agents (id, org_id, name, role, persona, created_at) VALUES (?,?,?,?,?,?)",
        agents,
    )


def _seed_policies(conn) -> None:
    policies = [
        (
            "pol_diag", "RESTRICTED_DIAGNOSIS_CODES", "ICD diagnosis codes are restricted PII",
            "Raw ICD-10 diagnosis_code fields are restricted PHI and may not be shared at row level. "
            "Category-level aggregation is the compliant alternative.",
            json.dumps({"forbidden_fields": ["diagnosis_code"], "forbidden_scopes": ["raw_claims"]}),
            "block", "doc_dpa_v3",
        ),
        (
            "pol_ssn", "NO_DIRECT_IDENTIFIERS", "No direct identifiers",
            "Direct identifiers (ssn, mrn, patient_name) must never be transmitted.",
            json.dumps({"forbidden_fields": ["ssn", "mrn", "patient_name"]}),
            "block", "doc_dpa_v3",
        ),
        (
            "pol_duration", "MAX_DURATION", "License term ceiling",
            "Licenses may not exceed 12 months without executive sign-off.",
            json.dumps({"max_duration_months": 12}),
            "warn", "doc_license_v2",
        ),
        (
            "pol_aggregate", "AGGREGATE_OK", "Aggregate claims permitted",
            "Aggregate claims data including age_band and region is licensable for cohort research.",
            json.dumps({"allowed_scopes": ["aggregate_claims", "aggregate_diagnosis_category"]}),
            "warn", "doc_dpa_v3",
        ),
    ]
    conn.executemany(
        """INSERT OR REPLACE INTO policies (id, code, title, description, rule_json, severity, source_doc_id)
           VALUES (?,?,?,?,?,?,?)""",
        policies,
    )


def _seed_documents(conn) -> None:
    ts = db.now_iso()
    for doc_id, fixture, org in (("doc_dpa_v3", "dpa_v3", ORG_HEALTH), ("doc_license_v2", "license_v2", ORG_HEALTH)):
        extracted = unsiloed.extract(fixture=fixture)
        moss.index_document(doc_id, extracted["chunks"])
        conn.execute(
            """INSERT OR REPLACE INTO documents (id, name, org_id, status, chunks_json, created_at)
               VALUES (?,?,?,?,?,?)""",
            (doc_id, extracted["name"], org, "indexed", json.dumps(extracted["chunks"]), ts),
        )


def seed_all() -> None:
    db.init_db()
    with db.get_conn() as conn:
        _seed_orgs(conn)
        _seed_agents(conn)
        _seed_policies(conn)
        _seed_documents(conn)


def reset_deliberations() -> None:
    """Clear negotiation state for a clean demo run; keep base entities."""
    with db.get_conn() as conn:
        for tbl in ("audit_chain", "commitment_records", "events", "deliberations"):
            conn.execute(f"DELETE FROM {tbl}")


if __name__ == "__main__":
    seed_all()
    print("Seeded mesa.db")

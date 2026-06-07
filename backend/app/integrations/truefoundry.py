"""TrueFoundry — policy enforcement.

Every action passes through. Returns PASS/FAIL + triggered policies + reason.
Mock = deterministic rule evaluator over `policies.rule_json`: FAIL when the
action's fields intersect a policy's forbidden_fields.
"""
from __future__ import annotations

import json
import logging

import httpx

from ..config import settings

log = logging.getLogger("mesa.truefoundry")


def _mock_enforce(action: dict, terms: dict, policies: list[dict]) -> dict:
    fields = set(terms.get("fields_requested", []))
    scope = terms.get("data_scope", "")
    duration = terms.get("duration_months", 0)
    triggered: list[dict] = []

    for pol in policies:
        try:
            rule = json.loads(pol["rule_json"]) if isinstance(pol.get("rule_json"), str) else pol.get("rule_json", {})
        except (json.JSONDecodeError, TypeError):
            rule = {}

        forbidden = set(rule.get("forbidden_fields", []))
        forbidden_scopes = set(rule.get("forbidden_scopes", []))
        max_duration = rule.get("max_duration_months")

        hit = False
        if forbidden & fields:
            hit = True
        if scope in forbidden_scopes:
            hit = True
        if max_duration is not None and duration and duration > max_duration:
            hit = True

        if hit and pol.get("severity") == "block":
            triggered.append(
                {
                    "code": pol["code"],
                    "title": pol["title"],
                    "severity": pol["severity"],
                    "source_doc_id": pol.get("source_doc_id"),
                }
            )

    if triggered:
        offending = sorted(set(forbidden_fields(policies)) & fields)
        reason = (
            f"Requested fields include restricted data: {', '.join(offending)}."
            if offending
            else "Action violates an enforced policy."
        )
        return {"decision": "FAIL", "triggered_policies": triggered, "reason": reason}
    return {"decision": "PASS", "triggered_policies": [], "reason": "All enforced policies satisfied."}


def forbidden_fields(policies: list[dict]) -> list[str]:
    out: list[str] = []
    for pol in policies:
        try:
            rule = json.loads(pol["rule_json"]) if isinstance(pol.get("rule_json"), str) else pol.get("rule_json", {})
        except (json.JSONDecodeError, TypeError):
            rule = {}
        out.extend(rule.get("forbidden_fields", []))
    return out


def _real_enforce(action: dict, terms: dict, policies: list[dict]) -> dict:
    headers = {"Authorization": f"Bearer {settings.truefoundry_api_key}"}
    resp = httpx.post(
        f"{settings.truefoundry_base_url}/enforce",
        headers=headers,
        json={"action": action, "terms": terms, "retrieved_policies": policies},
        timeout=10.0,
    )
    resp.raise_for_status()
    return resp.json()


def enforce(action: dict, terms: dict, policies: list[dict]) -> dict:
    if settings.use_real_truefoundry and settings.truefoundry_api_key and settings.truefoundry_base_url:
        try:
            return _real_enforce(action, terms, policies)
        except Exception as e:  # noqa: BLE001
            log.warning("TrueFoundry real call failed, using mock: %s", e)
    return _mock_enforce(action, terms, policies)

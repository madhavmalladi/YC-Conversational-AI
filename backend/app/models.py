"""Pydantic models + the frozen event/action contract (plan §4).

Do NOT change these names after hour 4 — everything (UI, audit chain, SSE)
builds against this contract.
"""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


# ── Event types ──────────────────────────────────────────────────────────────
class EventType:
    NEGOTIATION_STARTED = "NEGOTIATION_STARTED"
    CONTEXT_RETRIEVED = "CONTEXT_RETRIEVED"
    AGENT_THINKING = "AGENT_THINKING"
    OFFER_MADE = "OFFER_MADE"
    COUNTEROFFER_MADE = "COUNTEROFFER_MADE"
    OFFER_ACCEPTED = "OFFER_ACCEPTED"
    POLICY_BLOCKED = "POLICY_BLOCKED"
    HITL_TRIGGERED = "HITL_TRIGGERED"
    HITL_APPROVED = "HITL_APPROVED"
    HITL_REJECTED = "HITL_REJECTED"
    COMMITMENT_CREATED = "COMMITMENT_CREATED"
    AUDIT_ANCHORED = "AUDIT_ANCHORED"


# ── Actor types ──────────────────────────────────────────────────────────────
class Actor:
    REQUESTER = "requester"
    PROVIDER = "provider"
    POLICY_ENGINE = "policy_engine"
    HUMAN = "human"
    SYSTEM = "system"


# ── Deliberation status ──────────────────────────────────────────────────────
class Status:
    NEGOTIATING = "NEGOTIATING"
    BLOCKED = "BLOCKED"
    AWAITING_HUMAN = "AWAITING_HUMAN"
    COMMITTED = "COMMITTED"
    TERMINATED = "TERMINATED"


TERMINAL = {Status.COMMITTED, Status.TERMINATED}


# ── Typed agent actions ──────────────────────────────────────────────────────
ActionType = Literal["OFFER", "COUNTEROFFER", "ACCEPT", "REJECT", "ESCALATE"]


class AgentAction(BaseModel):
    """The strict schema Minimax must return (or the scripted mock produces)."""

    type: ActionType
    actor: Literal["requester", "provider"]
    terms: dict[str, Any] = Field(default_factory=dict)
    reasoning: str = ""


# ── Event envelope ───────────────────────────────────────────────────────────
class Event(BaseModel):
    id: str
    deliberation_id: str
    seq: int
    type: str
    actor: str
    created_at: str
    payload: dict[str, Any] = Field(default_factory=dict)


# ── API request/response bodies ──────────────────────────────────────────────
class CreateDeliberationRequest(BaseModel):
    title: Optional[str] = None
    requester_agent_id: Optional[str] = None
    provider_agent_id: Optional[str] = None
    initial_terms: Optional[dict[str, Any]] = None
    auto_first_step: bool = False


class RunRequest(BaseModel):
    max_steps: int = 8


class HitlDecisionRequest(BaseModel):
    approve: bool
    alternative: Optional[dict[str, Any]] = None
    reviewer: str = "Compliance Officer"
    note: str = ""


class UploadFixtureRequest(BaseModel):
    fixture: str  # e.g. "dpa_v3" | "license_v2"

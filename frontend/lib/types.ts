// Mirror of the backend event/action contract (plan §4). Do not drift.

export type Status =
  | "NEGOTIATING"
  | "BLOCKED"
  | "AWAITING_HUMAN"
  | "COMMITTED"
  | "TERMINATED";

export type EventType =
  | "NEGOTIATION_STARTED"
  | "CONTEXT_RETRIEVED"
  | "AGENT_THINKING"
  | "OFFER_MADE"
  | "COUNTEROFFER_MADE"
  | "OFFER_ACCEPTED"
  | "POLICY_BLOCKED"
  | "HITL_TRIGGERED"
  | "HITL_APPROVED"
  | "HITL_REJECTED"
  | "COMMITMENT_CREATED"
  | "AUDIT_ANCHORED";

export type Actor =
  | "requester"
  | "provider"
  | "policy_engine"
  | "human"
  | "system";

export interface MesaEvent {
  id: string;
  deliberation_id: string;
  seq: number;
  type: EventType;
  actor: Actor;
  created_at: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any>;
}

export interface DeliberationSummary {
  id: string;
  title: string;
  status: Status;
  updated_at: string;
}

export interface Terms {
  data_scope?: string;
  fields_requested?: string[];
  duration_months?: number;
  price_usd?: number;
  [k: string]: unknown;
}

export interface DeliberationDetail {
  deliberation: {
    id: string;
    title: string;
    status: Status;
    requester_agent_id: string;
    provider_agent_id: string;
    current_turn: Actor;
    context: { terms?: Terms; [k: string]: unknown };
    created_at: string;
    updated_at: string;
  };
  events: MesaEvent[];
  commitment: Commitment | null;
}

export interface Commitment {
  id: string;
  deliberation_id: string;
  terms: Terms;
  requester_org_id: string;
  provider_org_id: string;
  event_hash: string;
  signature: string;
  s3_uri: string;
  created_at: string;
  verified?: boolean;
}

export interface HitlItem {
  deliberation_id: string;
  title: string;
  summary: string;
  audio_url: string;
  alternative: Terms;
  blocked_terms: Terms;
  created_at: string;
}

export interface AuditLink {
  seq: number;
  event_id: string;
  prev_hash: string;
  hash: string;
  s3_uri: string;
}

export interface AuditChain {
  deliberation_id: string;
  chain: AuditLink[];
  verified: boolean;
}

export interface Stats {
  deliberations: number;
  events: number;
  commitments: number;
  blocks: number;
}

export interface Policy {
  id: string;
  code: string;
  title: string;
  description: string;
  severity: "block" | "warn";
  source_doc_id: string | null;
  rule: Record<string, unknown>;
}

export interface DocumentRecord {
  id: string;
  name: string;
  org_id: string | null;
  status: string;
  created_at: string;
}

-- Mesa SQLite schema. Single source of truth for all entities.
-- All ids are TEXT UUIDs; timestamps ISO-8601 TEXT; JSON blobs stored as TEXT.

CREATE TABLE IF NOT EXISTS organizations (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agents (
    id          TEXT PRIMARY KEY,
    org_id      TEXT NOT NULL REFERENCES organizations(id),
    name        TEXT NOT NULL,
    role        TEXT NOT NULL,            -- requester / provider
    persona     TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deliberations (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    status              TEXT NOT NULL,    -- NEGOTIATING/BLOCKED/AWAITING_HUMAN/COMMITTED/TERMINATED
    requester_agent_id  TEXT NOT NULL REFERENCES agents(id),
    provider_agent_id   TEXT NOT NULL REFERENCES agents(id),
    current_turn        TEXT NOT NULL,    -- which role acts next
    context_json        TEXT NOT NULL,    -- latest terms / scratchpad / script cursor
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    id              TEXT PRIMARY KEY,
    deliberation_id TEXT NOT NULL REFERENCES deliberations(id),
    seq             INTEGER NOT NULL,
    type            TEXT NOT NULL,
    actor           TEXT NOT NULL,
    payload_json    TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_delib ON events(deliberation_id, seq);

CREATE TABLE IF NOT EXISTS policies (
    id            TEXT PRIMARY KEY,
    code          TEXT NOT NULL,
    title         TEXT NOT NULL,
    description   TEXT NOT NULL,
    rule_json     TEXT NOT NULL,
    severity      TEXT NOT NULL,          -- block / warn
    source_doc_id TEXT
);

CREATE TABLE IF NOT EXISTS commitment_records (
    id               TEXT PRIMARY KEY,
    deliberation_id  TEXT NOT NULL REFERENCES deliberations(id),
    terms_json       TEXT NOT NULL,
    requester_org_id TEXT NOT NULL,
    provider_org_id  TEXT NOT NULL,
    event_hash       TEXT NOT NULL,
    signature        TEXT NOT NULL,
    s3_uri           TEXT NOT NULL,
    created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_chain (
    id              TEXT PRIMARY KEY,
    deliberation_id TEXT NOT NULL REFERENCES deliberations(id),
    seq             INTEGER NOT NULL,
    event_id        TEXT NOT NULL REFERENCES events(id),
    prev_hash       TEXT NOT NULL,
    hash            TEXT NOT NULL,
    s3_uri          TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_delib ON audit_chain(deliberation_id, seq);

CREATE TABLE IF NOT EXISTS documents (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    org_id      TEXT,
    status      TEXT NOT NULL,            -- uploaded / extracted / indexed
    chunks_json TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

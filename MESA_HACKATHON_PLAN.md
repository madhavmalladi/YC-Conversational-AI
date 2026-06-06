# Mesa — 24-Hour Hackathon Implementation Plan

> **Mesa** is a neutral deliberation layer for AI agents. When two organizations' agents negotiate, every interaction becomes a typed event that flows through real-time policy enforcement, human-in-the-loop escalation, voice briefings, signed audit logs, and verifiable commitment records.

> **North star for every decision below:** maximize the probability that a 3–5 person team has a *working, demoable* end-to-end flow at hour 24, with maximum sponsor logo visibility. When in doubt, fake it convincingly and move on.

---

## 0. TL;DR (read this first)

- **The single most important thing** is the end-to-end happy path: two agents negotiate → policy blocks → HITL voice briefing → human approves alternative → commitment + audit log. Build this as a hardcoded "rails" demo first, then make it real.
- **Every sponsor integration must have a mock that returns realistic data**, written *before* the real integration. The mock is the fallback you demo if the API dies at 3am. This is non-negotiable.
- **The deliberation engine is deterministic and scripted**, not free-form. Agents pick from a fixed set of typed actions. This makes the demo reliable and removes 80% of LLM-flakiness risk.
- **SQLite + FastAPI + SSE + Next.js, monolithic.** No Redis, no queues, no Docker. One backend process, one frontend process.
- **Cut ruthlessly:** real cryptographic signing, multi-deliberation concurrency, auth, and document chunking quality are all fakeable.

---

## 1. MVP Scope

### 1.1 Critical features (MUST exist by hour 24 — this is the demo)

| Feature | Why it's critical |
|---|---|
| Typed event system + event log | The spine of the entire product; everything emits/reads events |
| Two scripted agents producing typed actions (Minimax) | The "AI negotiation" the judges see |
| Policy enforcement gate returning PASS/FAIL (TrueFoundry) | The core differentiator: "neutral enforcement" |
| Moss retrieval before each action (policies/docs/history) | Lead sponsor — must be visible and real-ish |
| HITL escalation trigger + approval/reject | The human-in-the-loop story |
| Voice briefing generation (Qwen) | The "wow" moment in the demo |
| Commitment record generation | Proof of "verifiable agreement" |
| Hash-chained audit log (stored in S3 via AWS) | The "neutral, tamper-evident" story |
| SSE-driven live Deliberation View | Makes negotiation feel real-time and alive |
| HITL Approval Center UI with audio playback | The interactive judge moment |

### 1.2 Nice-to-have (build only if ahead of schedule)

- Real Unsiloed PDF ingestion (vs. pre-ingested fixtures)
- Multiple concurrent deliberations on the dashboard
- Commitment record export (signed JSON download)
- Real-time audit-chain verification UI (re-hash & show "VERIFIED" badge)
- Diff view between original offer and human-approved alternative
- Policy editor UI

### 1.3 Fake / mock if time runs out (acceptable cuts)

| Thing | How to fake it | Judging impact |
|---|---|---|
| Cryptographic signing | SHA-256 hash chain + a fixed "Mesa signing key" label; call it "signed" | Low — looks identical on screen |
| Unsiloed ingestion | Pre-extract 2 PDFs into JSON fixtures at build time; "upload" replays them | Low — upload still animates |
| Moss vector search | Keyword/tag match over a seeded JSON index behind the same interface | Medium — keep real if possible (lead sponsor) |
| Minimax reasoning | Constrained prompt returning typed JSON; fallback = scripted action table | Low — actions are typed anyway |
| Qwen TTS | Pre-rendered MP3 per escalation + live attempt; fallback to cached audio | Low — audio still plays |
| AWS S3 | Real bucket if creds work; fallback = local `./audit_store/` mirrored to UI | Low — UI shows "stored in S3" |
| Auth / multi-tenant | None. Hardcode two orgs. | None for demo |
| Concurrency | One active deliberation at a time | None for demo |

### 1.4 Explicitly OUT of scope

- User accounts, login, RBAC
- Real legal contract parsing accuracy
- Production error handling / retries / rate limiting
- Mobile responsiveness beyond "doesn't break"
- Websockets (SSE only)
- Any of: Redis, Temporal, K8s, Docker, Terraform, Helm, microservices

---

## 2. System Architecture

### 2.1 High-level diagram (ASCII)

```
                            ┌─────────────────────────────────────────────┐
                            │              Next.js Frontend                │
                            │  Dashboard │ Deliberation │ HITL │ Upload │   │
                            │            │  (SSE feed)  │      │ Commit │   │
                            └───────▲───────────────▲─────────────────▲────┘
                                    │ REST          │ SSE             │ REST
                                    │               │ (event stream)  │
                            ┌───────┴───────────────┴─────────────────┴────┐
                            │            FastAPI Monolith (Python)          │
                            │                                               │
                            │   ┌─────────────────────────────────────┐    │
                            │   │        Deliberation Orchestrator      │    │
                            │   │  (state machine over typed events)    │    │
                            │   └───┬───────┬───────┬───────┬──────┬────┘    │
                            │       │       │       │       │      │         │
                            │  ┌────▼──┐ ┌──▼───┐ ┌─▼────┐ ┌▼────┐ ┌▼──────┐ │
                            │  │ Moss  │ │True  │ │Minimax│ │Qwen │ │ Audit │ │
                            │  │Retrvl │ │Foundry│ │Agent │ │Voice│ │ Chain │ │
                            │  │client │ │Policy │ │engine│ │ TTS │ │ +S3   │ │
                            │  └───┬───┘ └──┬───┘ └──┬───┘ └─┬───┘ └──┬────┘ │
                            │      │        │        │       │        │      │
                            │  ┌───▼────────▼────────▼───────▼────────▼───┐  │
                            │  │            SQLite (mesa.db)               │  │
                            │  │  orgs/agents/deliberations/events/        │  │
                            │  │  policies/commitments/audit_chain         │  │
                            │  └───────────────────────────────────────────┘ │
                            └───────────────────────────────────────────────┘
                                    │            │           │          │
                              ┌─────▼───┐  ┌─────▼───┐ ┌─────▼──┐ ┌─────▼────┐
                              │  Moss   │  │TrueFndry│ │Minimax │ │ Qwen TTS │
                              │  API    │  │   API   │ │  API   │ │   API    │     (+ Unsiloed ingest, AWS S3)
                              └─────────┘  └─────────┘ └────────┘ └──────────┘
```

### 2.2 Component responsibilities

- **Deliberation Orchestrator** — the heart. A state machine that advances a deliberation one step at a time. For each agent turn it: (1) calls Moss for context, (2) asks Minimax for a typed action, (3) sends the action to TrueFoundry for PASS/FAIL, (4) emits typed events, (5) on FAIL triggers HITL, (6) on agreement creates a commitment record. Every state transition appends to the audit chain.
- **Moss Retrieval client** — given an action context, returns top-k policies, contract terms, and historical precedents from three indexes.
- **TrueFoundry Policy client** — receives a proposed action + retrieved policies, returns `{decision: PASS|FAIL, triggered_policies, reason}`.
- **Minimax Agent engine** — given role, history, and retrieved context, returns one typed action JSON (`ACCEPT|REJECT|COUNTEROFFER|ESCALATE`).
- **Qwen Voice client** — converts an escalation summary string into an MP3, returns a URL/bytes.
- **Audit Chain + S3** — appends each event as `{seq, prev_hash, event, hash}`; mirrors the chain and commitment records to S3.
- **SSE hub** — in-memory per-deliberation subscriber list; orchestrator publishes events, frontend consumes.
- **SQLite** — single source of truth for all entities.

### 2.3 Request flow (agent turn)

```
1. Client / timer triggers: POST /deliberations/{id}/step
2. Orchestrator loads deliberation state from SQLite
3. Moss.retrieve(context) -> policies + terms + precedents
4. Minimax.act(role, history, context) -> typed action
5. emit EVENT (OFFER_MADE / COUNTEROFFER_MADE / ...) -> SQLite + SSE + audit chain
6. TrueFoundry.enforce(action, policies) -> PASS | FAIL
7a. PASS -> apply action, maybe COMMITMENT_CREATED, advance turn
7b. FAIL -> emit POLICY_BLOCKED + HITL_TRIGGERED, pause loop, Qwen briefing
8. SSE pushes every emitted event to the live Deliberation View
```

### 2.4 Deliberation flow (state machine)

```mermaid
stateDiagram-v2
    [*] --> Negotiating: NEGOTIATION_STARTED
    Negotiating --> Negotiating: OFFER_MADE / COUNTEROFFER_MADE (PASS)
    Negotiating --> Blocked: POLICY_BLOCKED (FAIL)
    Blocked --> AwaitingHuman: HITL_TRIGGERED + voice briefing
    AwaitingHuman --> Negotiating: HITL_APPROVED (alternative)
    AwaitingHuman --> Terminated: HITL_REJECTED
    Negotiating --> Committed: COMMITMENT_CREATED (both ACCEPT)
    Committed --> [*]
    Terminated --> [*]
```

### 2.5 HITL flow

```
POLICY_BLOCKED
   -> Orchestrator builds escalation summary (action + triggered policy + suggested alternative)
   -> Qwen.tts(summary) -> audio asset
   -> emit HITL_TRIGGERED (carries summary + audio_url + alternative proposal)
   -> deliberation status = AWAITING_HUMAN ; step loop pauses
   -> Human opens HITL Approval Center, plays audio, reads summary
   -> Human clicks Approve(alternative) or Reject
        Approve -> POST /hitl/{id}/decision {approve, alternative}
                -> emit HITL_APPROVED -> inject alternative offer -> resume loop
        Reject  -> emit HITL_REJECTED -> deliberation TERMINATED
```

---

## 3. Data Model (SQLite)

> One file `mesa.db`. All ids are TEXT UUIDs. Timestamps are ISO-8601 TEXT. JSON blobs stored as TEXT.

### 3.1 `organizations`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | org identifier |
| name | TEXT | e.g. "Acme Pharma", "HealthData Co" |
| kind | TEXT | `pharma` / `data_provider` |
| created_at | TEXT | creation time |

### 3.2 `agents`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | agent identifier |
| org_id | TEXT FK | owning organization |
| name | TEXT | display name |
| role | TEXT | `requester` / `provider` |
| persona | TEXT | system-prompt persona for Minimax |
| created_at | TEXT | creation time |

### 3.3 `deliberations`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | deliberation identifier |
| title | TEXT | e.g. "Diagnosis-code data license" |
| status | TEXT | `NEGOTIATING` / `BLOCKED` / `AWAITING_HUMAN` / `COMMITTED` / `TERMINATED` |
| requester_agent_id | TEXT FK | initiating agent |
| provider_agent_id | TEXT FK | counterparty agent |
| current_turn | TEXT | which role acts next |
| context_json | TEXT | latest offer terms / shared scratchpad |
| created_at | TEXT | start time |
| updated_at | TEXT | last transition |

### 3.4 `events`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | event id |
| deliberation_id | TEXT FK | parent deliberation |
| seq | INTEGER | monotonic order within deliberation |
| type | TEXT | event type (see §4) |
| actor | TEXT | `requester` / `provider` / `policy_engine` / `human` / `system` |
| payload_json | TEXT | typed payload |
| created_at | TEXT | emit time |

### 3.5 `policies`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | policy id |
| code | TEXT | e.g. `RESTRICTED_DIAGNOSIS_CODES` |
| title | TEXT | human-readable name |
| description | TEXT | rationale shown in UI |
| rule_json | TEXT | matchable rule (tags, forbidden fields, thresholds) |
| severity | TEXT | `block` / `warn` |
| source_doc_id | TEXT | document this came from (for Moss provenance) |

### 3.6 `commitment_records`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | commitment id |
| deliberation_id | TEXT FK | parent deliberation |
| terms_json | TEXT | final agreed terms |
| requester_org_id | TEXT | party A |
| provider_org_id | TEXT | party B |
| event_hash | TEXT | hash of final audit head at commit time |
| signature | TEXT | "signed" value (SHA-256 over canonical terms + key id) |
| s3_uri | TEXT | where the record is stored in S3 |
| created_at | TEXT | commit time |

### 3.7 `audit_chain`
| column | type | purpose |
|---|---|---|
| id | TEXT PK | audit row id |
| deliberation_id | TEXT FK | parent deliberation |
| seq | INTEGER | chain position |
| event_id | TEXT FK | event being anchored |
| prev_hash | TEXT | hash of previous chain row |
| hash | TEXT | SHA-256(prev_hash + canonical(event)) |
| s3_uri | TEXT | mirrored object location |
| created_at | TEXT | anchor time |

### 3.8 `documents` (supports Unsiloed)
| column | type | purpose |
|---|---|---|
| id | TEXT PK | document id |
| name | TEXT | filename |
| org_id | TEXT | owning org |
| status | TEXT | `uploaded` / `extracted` / `indexed` |
| chunks_json | TEXT | extracted chunks (from Unsiloed) |
| created_at | TEXT | upload time |

---

## 4. Event Schema

> Envelope is identical for every event; only `type` and `payload` vary. This uniformity is what lets the UI, audit chain, and SSE all stay dumb and reliable.

**Envelope**
```json
{
  "id": "evt_01H...",
  "deliberation_id": "delib_abc",
  "seq": 7,
  "type": "POLICY_BLOCKED",
  "actor": "policy_engine",
  "created_at": "2026-06-06T23:14:02Z",
  "payload": { }
}
```

**NEGOTIATION_STARTED**
```json
{ "type": "NEGOTIATION_STARTED", "actor": "system",
  "payload": { "subject": "Diagnosis-code data license",
               "requester": "Acme Pharma", "provider": "HealthData Co" } }
```

**OFFER_MADE**
```json
{ "type": "OFFER_MADE", "actor": "requester",
  "payload": { "terms": { "data_scope": "aggregate_claims",
               "fields_requested": ["age_band","region"],
               "duration_months": 12, "price_usd": 50000 },
               "reasoning": "Standard aggregate access for cohort study" } }
```

**COUNTEROFFER_MADE**
```json
{ "type": "COUNTEROFFER_MADE", "actor": "provider",
  "payload": { "terms": { "data_scope": "aggregate_claims",
               "duration_months": 6, "price_usd": 65000 },
               "reasoning": "Shorter term, higher price for compliance overhead" } }
```

**POLICY_BLOCKED**
```json
{ "type": "POLICY_BLOCKED", "actor": "policy_engine",
  "payload": { "blocked_action": "OFFER_MADE",
               "triggered_policies": [
                 { "code": "RESTRICTED_DIAGNOSIS_CODES",
                   "title": "ICD diagnosis codes are restricted PII",
                   "severity": "block" }],
               "reason": "Requested fields include raw diagnosis_code (ICD-10).",
               "moss_provenance": ["doc_dpa_v3#clause_4.2"] } }
```

**HITL_TRIGGERED**
```json
{ "type": "HITL_TRIGGERED", "actor": "system",
  "payload": { "summary": "Acme requested raw diagnosis codes, which policy RESTRICTED_DIAGNOSIS_CODES blocks. Suggested alternative: aggregate diagnosis-category buckets.",
               "audio_url": "/media/briefing_delib_abc_7.mp3",
               "alternative": { "data_scope": "aggregate_diagnosis_category",
                                "fields_requested": ["diagnosis_category","age_band"] },
               "requires": "human_decision" } }
```

**HITL_APPROVED**
```json
{ "type": "HITL_APPROVED", "actor": "human",
  "payload": { "reviewer": "Compliance Officer",
               "approved_alternative": { "data_scope": "aggregate_diagnosis_category",
                                         "fields_requested": ["diagnosis_category","age_band"] },
               "note": "Approved with category-level aggregation only." } }
```

**HITL_REJECTED**
```json
{ "type": "HITL_REJECTED", "actor": "human",
  "payload": { "reviewer": "Compliance Officer",
               "reason": "No compliant alternative; terminate negotiation." } }
```

**COMMITMENT_CREATED**
```json
{ "type": "COMMITMENT_CREATED", "actor": "system",
  "payload": { "commitment_id": "cmt_xyz",
               "final_terms": { "data_scope": "aggregate_diagnosis_category",
                                "duration_months": 6, "price_usd": 60000 },
               "signature": "sha256:9f2c...", "s3_uri": "s3://mesa-audit/cmt_xyz.json" } }
```

> Optional helper events if time allows: `AGENT_THINKING` (for Moss/Minimax loading states), `CONTEXT_RETRIEVED` (shows Moss results in the UI), `AUDIT_ANCHORED`.

---

## 5. API Design (FastAPI)

> Base path `/api`. All responses JSON except SSE and media.

### POST endpoints

**`POST /api/deliberations`** — create + start a deliberation
- Request: `{ "title": str, "requester_agent_id": str, "provider_agent_id": str, "initial_terms": {...} }`
- Response: `{ "deliberation_id": str, "status": "NEGOTIATING" }`
- Purpose: seeds `NEGOTIATION_STARTED`, optionally auto-runs first step.

**`POST /api/deliberations/{id}/step`** — advance one agent turn
- Request: `{}` (server decides whose turn)
- Response: `{ "events": [Event], "status": str }`
- Purpose: runs Moss → Minimax → TrueFoundry for the current turn, emits events. (Demo can auto-loop these with a timer.)

**`POST /api/deliberations/{id}/run`** — auto-advance until terminal/blocked
- Request: `{ "max_steps": 6 }`
- Response: `{ "status": str }`
- Purpose: one-click demo driver; stops on `AWAITING_HUMAN` / `COMMITTED`.

**`POST /api/hitl/{deliberation_id}/decision`** — human approves/rejects
- Request: `{ "approve": bool, "alternative": {...}|null, "reviewer": str, "note": str }`
- Response: `{ "status": str, "events": [Event] }`
- Purpose: emits `HITL_APPROVED|HITL_REJECTED`, resumes or terminates loop.

**`POST /api/documents/upload`** — ingest an agreement PDF
- Request: multipart file (or `{ "fixture": "dpa_v3" }` to replay)
- Response: `{ "document_id": str, "status": "indexed", "chunk_count": int }`
- Purpose: Unsiloed extract → store chunks → index into Moss.

### GET endpoints

**`GET /api/deliberations`** — list (dashboard)
- Response: `[ { id, title, status, updated_at } ]`

**`GET /api/deliberations/{id}`** — full detail + ordered events
- Response: `{ deliberation, events: [Event], commitment?: {...} }`

**`GET /api/hitl/queue`** — pending escalations
- Response: `[ { deliberation_id, summary, audio_url, alternative, created_at } ]`

**`GET /api/commitments/{id}`** — commitment record viewer
- Response: full `commitment_records` row + verification status.

**`GET /api/audit/{deliberation_id}`** — audit chain
- Response: `{ chain: [ {seq, event_id, prev_hash, hash, s3_uri} ], verified: bool }`
- Purpose: powers the "VERIFIED" tamper-evidence badge (re-hash on read).

**`GET /api/policies`** — list policies (for context panel / future editor)

### SSE endpoint

**`GET /api/deliberations/{id}/stream`** — live event feed
- Content-Type: `text/event-stream`
- Each message: `data: <Event JSON>\n\n`
- Purpose: pushes every emitted event in real time to the Deliberation View and HITL center. Implemented with an in-memory `asyncio.Queue` per deliberation; orchestrator publishes, endpoint drains.

---

## 6. Frontend Screens (Next.js + TS + Tailwind)

### 6.1 Dashboard (`/`)
- **Purpose:** entry point; show active/past deliberations and a "Start Demo Negotiation" button.
- **Components:** deliberation list cards (title, status badge, parties), "New Deliberation" button, global stats (events count, commitments, blocks).
- **Actions:** create/start a deliberation; click into a deliberation; open HITL center; open upload.

### 6.2 Deliberation View (`/deliberations/[id]`)
- **Purpose:** the cinematic centerpiece — watch two agents negotiate live.
- **Components:**
  - Two-column "chat" of typed events (requester left, provider right), styled by event type.
  - Live status banner (`NEGOTIATING` / `BLOCKED` / `AWAITING_HUMAN` / `COMMITTED`).
  - **Moss context drawer** — shows retrieved policies/terms/precedents for the latest action (lead-sponsor visibility).
  - **TrueFoundry verdict chip** — green PASS / red FAIL on each action.
  - `POLICY_BLOCKED` renders as a prominent red interrupt card.
- **Actions:** "Run" / "Step" controls; jump to HITL when blocked; view commitment when committed. Subscribes to SSE.

### 6.3 HITL Approval Center (`/hitl`)
- **Purpose:** the interactive human moment with the voice briefing.
- **Components:** escalation queue list; detail panel with escalation summary, **audio player (Qwen briefing)**, original vs. suggested-alternative diff, Approve / Reject buttons + note field.
- **Actions:** play briefing audio; approve alternative (resumes negotiation) or reject (terminates).

### 6.4 Document Upload (`/documents`)
- **Purpose:** show the Unsiloed → Moss ingestion pipeline.
- **Components:** drag-drop uploader (or "Use sample DPA" buttons), processing stepper (Uploaded → Extracted → Indexed), extracted-chunk preview.
- **Actions:** upload/replay a PDF; watch it become searchable policy context.

### 6.5 Commitment Record Viewer (`/commitments/[id]`)
- **Purpose:** the verifiable agreement payoff.
- **Components:** final terms card, both org signatures, **signature/hash + "VERIFIED" badge**, S3 URI, link to full audit chain, "Download record" button.
- **Actions:** verify chain; download signed JSON; view audit trail.

### 6.6 (Optional) Audit Trail panel
- Embedded in commitment viewer: ordered hash-chain rows with `prev_hash → hash`, re-verified on load.

---

## 7. Sponsor Integration Strategy

> **Pattern for all six:** define a thin client interface, ship a deterministic **mock implementation first**, then swap in the real API behind the same interface via an env flag (`USE_REAL_MOSS=1`, etc.). Mocks live in `integrations/mocks/`. If any real API fails at demo time, flip the flag back.

### 7.1 Moss (Lead Sponsor — real-time retrieval)
- **Role:** before every agent action, retrieve relevant policies, contract terms, historical precedents from 3 indexes.
- **When:** start of every orchestrator step (and on document index after upload).
- **Data passed:** `{ query: action_context, indexes: ["policies","documents","history"], k: 3 }`.
- **Expected response:** `{ policies:[...], terms:[...], precedents:[...] }` with provenance ids.
- **Fallback mock:** keyword/tag match over `fixtures/moss_index.json` returning the same shape. Critically: emit a `CONTEXT_RETRIEVED` event so Moss is *visible on screen* either way. **Prioritize making this real** — it's the lead sponsor.

### 7.2 TrueFoundry (policy enforcement)
- **Role:** every action passes through; returns PASS/FAIL, generates policy-trigger events, triggers HITL.
- **When:** immediately after Minimax produces an action, before applying it.
- **Data passed:** `{ action, terms, retrieved_policies }`.
- **Expected response:** `{ decision: "PASS"|"FAIL", triggered_policies:[...], reason: str }`.
- **Fallback mock:** rule evaluator over `policies.rule_json` (e.g. FAIL if `fields_requested` intersects `forbidden_fields=["diagnosis_code"]`). The scripted demo deterministically hits the block on the "raw diagnosis codes" offer.

### 7.3 Unsiloed (document ingestion)
- **Role:** upload PDF agreements, extract structured text, store chunks in Moss.
- **When:** `POST /api/documents/upload`.
- **Data passed:** PDF bytes.
- **Expected response:** `{ chunks: [ {text, page, section} ] }`.
- **Fallback mock:** pre-extracted `fixtures/dpa_v3.json` + `fixtures/license_v2.json`; "upload" replays them through the same stepper. Lowest-priority real integration.

### 7.4 Minimax (agent reasoning engine)
- **Role:** generate typed negotiation actions (ACCEPT / REJECT / COUNTEROFFER / ESCALATE).
- **When:** each agent's turn in a step.
- **Data passed:** `{ role, persona, history, retrieved_context }` with a strict JSON-schema instruction.
- **Expected response:** one typed action JSON matching the schema.
- **Fallback mock:** scripted action table keyed by turn number guaranteeing the demo arc (offer → block → alternative → accept → commit). **Validate Minimax output against the schema; on parse failure, fall back to the scripted action** so the loop never breaks.

### 7.5 Qwen (voice briefing)
- **Role:** convert escalation summary into audio for the human reviewer.
- **When:** on `HITL_TRIGGERED`.
- **Data passed:** `{ text: escalation_summary, voice: <id> }`.
- **Expected response:** audio bytes / URL.
- **Fallback mock:** pre-render one MP3 per canned escalation into `/public/media/` at build time; serve that if the live call fails. Generate live first, cache as fallback.

### 7.6 AWS (S3 storage)
- **Role:** store audit logs, commitment records, hash-chained event history.
- **When:** on each audit anchor and on `COMMITMENT_CREATED`.
- **Data passed:** canonical JSON objects.
- **Expected response:** object URI.
- **Fallback mock:** write to local `./audit_store/` and synthesize an `s3://mesa-audit/...` URI string for display. UI still shows "Stored in S3". Use real `boto3` PUT if creds are present.

---

## 8. Build Order (hour-by-hour, team of 3–5)

> **Roles:** **B1/B2** = backend, **F1/F2** = frontend, **I** = integrations/floating (can be any teammate). Parallelize hard early; converge for the happy path; freeze and rehearse late.

### Hour 0–2 — Foundations & contracts
- Repo scaffold: FastAPI app + SQLite schema + Next.js app + Tailwind. One command to run each.
- **Lock the event envelope and the typed-action schema (§4)** — this is the contract everyone builds against. Write it down once; do not change it after hour 4.
- Seed DB: 2 orgs, 2 agents, 4–6 policies (incl. `RESTRICTED_DIAGNOSIS_CODES`), 2 document fixtures.
- Define all 6 integration client interfaces + empty mock stubs returning fixtures.
- *Output:* `GET /api/deliberations` returns seeded data; frontend renders dashboard skeleton.

### Hour 2–4 — Orchestrator skeleton + SSE (scripted rails)
- Implement orchestrator state machine using **mocks only** and the scripted action table.
- `POST /deliberations/{id}/step` and `/run` emit the full canned event arc into SQLite.
- Stand up SSE endpoint; frontend Deliberation View renders streamed events.
- *Milestone:* **End-to-end happy path works on fully-mocked rails** (no real APIs yet). This de-risks everything.

### Hour 4–8 — HITL + audit chain + commitment (still mostly mocked)
- HITL trigger on `POLICY_BLOCKED`; `/hitl/queue`, `/hitl/{id}/decision`; pause/resume loop.
- Hash-chain audit append on every event; `GET /api/audit` with re-verify.
- Commitment record creation + viewer.
- Frontend: HITL Approval Center (with placeholder audio), Commitment Viewer.
- *Milestone:* **Full demo clickable with mocks** — offer → block → HITL → approve → commit → audit.

### Hour 8–12 — Real Moss + real TrueFoundry
- Swap Moss mock for real retrieval (lead sponsor priority); show `CONTEXT_RETRIEVED` in UI drawer.
- Swap TrueFoundry mock for real enforcement; verify the diagnosis-code block fires.
- Keep mocks one flag away.
- *Milestone:* the two highest-visibility sponsors are real on the happy path.

### Hour 12–16 — Real Minimax + real Qwen
- Minimax constrained JSON action generation with schema validation + scripted fallback.
- Qwen live TTS for the escalation briefing; cache the MP3 as fallback.
- *Milestone:* agents "think" and the human hears a real voice briefing.

### Hour 16–20 — Real Unsiloed + real S3 + polish pass 1
- Unsiloed PDF extract → Moss index via Upload screen (fixtures as fallback).
- `boto3` S3 PUT for audit + commitments (local mirror fallback).
- Visual polish: status badges, PASS/FAIL chips, block interrupt card, audio player styling.
- *Milestone:* all six sponsors integrated; everything has a green/fallback path.

### Hour 20–24 — Freeze, harden, rehearse
- **Feature freeze at hour 20.** Only bug fixes after this.
- Add "demo reset" endpoint to reseed a clean deliberation between rehearsals.
- Run the full demo script 3+ times; fix the flakiest step; pre-warm/caches.
- Decide per-integration: real or mock for the actual demo (whichever is more reliable).
- Record a 90-second backup screen recording in case live fails.

---

## 9. Demo Script (5 minutes, live)

**Setup (before judges):** clean reseed via demo-reset; Dashboard open; HITL center in a second tab; speakers on.

**0:00 — Frame it (20s)**
- Say: *"Mesa is a neutral deliberation layer for AI agents. When two companies' agents negotiate, every action is a typed event that passes through real-time policy enforcement, human escalation, and a signed audit log."*

**0:20 — Start the negotiation (40s)**
- Click **Start Demo Negotiation** on the Dashboard → open Deliberation View.
- Click **Run.** Events stream live: `NEGOTIATION_STARTED`, `OFFER_MADE`, `COUNTEROFFER_MADE`.
- Point at the **Moss context drawer**: *"Before every action, Mesa retrieves relevant policies, contract terms, and precedents from Moss."* → **(Moss)**
- Point at the green **PASS** chips: *"Each action is enforced by TrueFoundry."* → **(TrueFoundry)**

**1:00 — The block (40s)**
- The pharma agent requests **raw diagnosis codes**. A red **POLICY_BLOCKED** interrupt card appears.
- *"TrueFoundry blocked this against the `RESTRICTED_DIAGNOSIS_CODES` policy — sourced from the DPA we ingested via Unsiloed."* → **(TrueFoundry + Unsiloed)**

**1:40 — Human-in-the-loop + voice (90s)**
- Switch to **HITL Approval Center.** A new escalation is queued.
- Click it, hit **Play** — the **Qwen voice briefing** speaks the escalation summary. *"The reviewer gets an audio briefing, not a wall of JSON."* → **(Qwen)**
- Show the **original vs. suggested alternative** (aggregate diagnosis categories).
- Click **Approve alternative.**

**3:10 — Resume & commit (60s)**
- Back to Deliberation View: `HITL_APPROVED` streams in, agents resume, both **ACCEPT**, `COMMITMENT_CREATED`.
- *"Negotiation resumes with the compliant alternative and produces a verifiable commitment record."* → **(Minimax driving the typed actions throughout)**

**4:10 — Proof (40s)**
- Open **Commitment Record Viewer:** final terms, both signatures, **VERIFIED** hash badge, **S3 URI**.
- *"The full decision chain is hash-chained and stored in S3 — tamper-evident and auditable."* → **(AWS)**
- Scroll the audit chain showing `prev_hash → hash`.

**4:50 — Close (10s)**
- *"Moss for retrieval, TrueFoundry for enforcement, Unsiloed for ingestion, Minimax for reasoning, Qwen for voice, AWS for the audit trail — Mesa makes agent-to-agent agreements safe, auditable, and human-governed."*

**What judges should notice:** real-time typed events; policy block is automatic; a human meaningfully intervenes via voice; the outcome is a verifiable, signed, stored record. All six sponsors appear naturally in the flow.

---

## 10. Risk Reduction

### 10.1 Biggest technical risks
| Risk | Mitigation |
|---|---|
| SSE flakiness / reconnect issues | Keep it dead simple (one queue per deliberation); also expose `GET /deliberations/{id}` so the UI can fall back to polling/refresh |
| LLM (Minimax) returns malformed/free-form output | Strict JSON schema + validation; **scripted action fallback** so the loop never stalls |
| Orchestrator state-machine bugs eat the demo | Build it on mocks first (hour 2–4) and freeze the event contract early |
| Integration time sink (6 APIs) | Mock-first behind interfaces; only the lead/high-visibility ones must be real |
| Last-minute API outage | Per-integration env flag to revert to mock + a recorded backup video |

### 10.2 Likely API integration failures & responses
- **Moss auth/schema mismatch** → keyword-match mock over seeded JSON, same response shape; keep `CONTEXT_RETRIEVED` visible.
- **TrueFoundry latency/format drift** → local rule evaluator over `rule_json`.
- **Minimax rate limits / bad JSON** → scripted action table.
- **Qwen TTS errors / slow** → pre-rendered cached MP3.
- **Unsiloed extraction quality poor** → pre-extracted fixtures.
- **AWS creds/region/CORS issues** → local `./audit_store/` mirror with synthetic `s3://` URI.

### 10.3 Where mocking is acceptable (and invisible to judges)
- Cryptographic signing (SHA-256 hash chain labeled "signed").
- Unsiloed extraction (pre-extracted chunks).
- S3 (local mirror + displayed URI).
- Any single API that's down at demo time — the UI is identical.

### 10.4 Simplifications that preserve judging impact
- **One scripted deliberation arc** instead of open-ended negotiation — guarantees the block and HITL moment land every time.
- **No auth / single tenant** — zero demo cost.
- **Deterministic policy block** on `diagnosis_code` — the "neutral enforcement" story is crisp and repeatable.
- **Hash chain instead of real PKI** — looks identical, removes crypto complexity.
- **Auto-`run` button** instead of manual stepping — keeps the demo on rails and within 5 minutes.

### 10.5 Golden rules
1. **Mock before real.** Every integration ships with a working fallback first.
2. **Freeze the event contract by hour 4** and the feature set by hour 20.
3. **Happy path over breadth** — a flawless single scenario beats five half-working ones.
4. **Record a backup video** — never let a live network kill the demo.

# Mesa — Backend

Neutral deliberation layer for AI agents. FastAPI monolith + SQLite + SSE.

Every sponsor integration ships **mock-first** behind a thin interface; flip
`USE_REAL_<X>=1` in `.env` to go live. Real calls fall back to the mock on
failure, so the demo never breaks.

## Quick start

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # add real keys + flip USE_REAL_* flags when ready
uvicorn app.main:app --reload --port 8000
```

The DB (`mesa.db`) is created and seeded automatically on startup
(2 orgs, 2 agents, 4 policies incl. `RESTRICTED_DIAGNOSIS_CODES`, 2 ingested docs).

## The end-to-end happy path (one-click demo)

```bash
# 1. clean slate
curl -X POST localhost:8000/api/deliberations/demo/reset

# 2. create a deliberation
DELIB=$(curl -s -X POST localhost:8000/api/deliberations -H 'content-type: application/json' \
  -d '{}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["deliberation_id"])')

# 3. auto-run until it blocks on raw diagnosis codes -> AWAITING_HUMAN
curl -s -X POST localhost:8000/api/deliberations/$DELIB/run \
  -H 'content-type: application/json' -d '{"max_steps":8}'

# 4. see the escalation (summary + Qwen audio_url + suggested alternative)
curl -s localhost:8000/api/hitl/queue

# 5. approve the compliant alternative -> agents resume -> COMMITTED
curl -s -X POST localhost:8000/api/hitl/$DELIB/decision \
  -H 'content-type: application/json' -d '{"approve":true}'

# 6. proof: verified hash chain + signed commitment
curl -s localhost:8000/api/audit/$DELIB
```

Live event feed (SSE): `GET /api/deliberations/{id}/stream`.

## API surface

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/deliberations` | create + start a deliberation |
| GET  | `/api/deliberations` | list (dashboard) |
| GET  | `/api/deliberations/{id}` | full detail + ordered events + commitment |
| POST | `/api/deliberations/{id}/step` | advance one agent turn |
| POST | `/api/deliberations/{id}/run` | auto-advance until terminal/blocked |
| GET  | `/api/deliberations/{id}/stream` | live SSE event feed |
| POST | `/api/deliberations/demo/reset` | reseed clean state |
| GET  | `/api/hitl/queue` | pending escalations |
| POST | `/api/hitl/{id}/decision` | approve/reject (resume/terminate) |
| POST | `/api/documents/upload` | Unsiloed ingest → Moss index (file or `fixture`) |
| GET  | `/api/commitments/{id}` | commitment record + VERIFIED flag |
| GET  | `/api/audit/{id}` | hash chain + re-verified VERIFIED flag |
| GET  | `/api/policies` | policy list |
| GET  | `/api/health` | status + which integrations are real |

## Architecture

`app/orchestrator.py` is the heart: a state machine that runs
Moss → Minimax → TrueFoundry per turn, pauses on `POLICY_BLOCKED` for a Qwen
voice briefing + human approval, then resumes to a signed, hash-chained,
S3-mirrored commitment record. Integrations live in `app/integrations/`.

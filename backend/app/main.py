"""Mesa FastAPI monolith. One process; SQLite + SSE; mocks behind env flags."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import db, seed
from .config import settings
from .routers import audit, commitments, deliberations, documents, hitl, policies

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    seed.seed_all()
    logging.getLogger("mesa").info("DB initialized and seeded at %s", settings.db_abspath)
    yield


app = FastAPI(title="Mesa", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["*"],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve Qwen briefing MP3s and other media assets.
app.mount("/media", StaticFiles(directory=str(settings.media_abspath)), name="media")

for r in (deliberations, hitl, documents, commitments, audit, policies):
    app.include_router(r.router)


@app.get("/api/health")
def health():
    flags = {
        "moss": settings.use_real_moss,
        "truefoundry": settings.use_real_truefoundry,
        "minimax": settings.use_real_minimax,
        "qwen": settings.use_real_qwen,
        "unsiloed": settings.use_real_unsiloed,
        "s3": settings.use_real_s3,
    }
    return {"status": "ok", "real_integrations": flags}


@app.get("/api/orgs")
def list_orgs():
    with db.get_conn() as conn:
        return db.rows_to_dicts(conn.execute("SELECT * FROM organizations").fetchall())


@app.get("/api/agents")
def list_agents():
    with db.get_conn() as conn:
        return db.rows_to_dicts(conn.execute("SELECT * FROM agents").fetchall())


@app.get("/api/stats")
def stats():
    with db.get_conn() as conn:
        def count(sql):
            return conn.execute(sql).fetchone()[0]

        return {
            "deliberations": count("SELECT COUNT(*) FROM deliberations"),
            "events": count("SELECT COUNT(*) FROM events"),
            "commitments": count("SELECT COUNT(*) FROM commitment_records"),
            "blocks": count("SELECT COUNT(*) FROM events WHERE type='POLICY_BLOCKED'"),
        }

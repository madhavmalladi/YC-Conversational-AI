from __future__ import annotations

import json

from fastapi import APIRouter, File, Form, UploadFile

from .. import db
from ..integrations import moss, unsiloed

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _store_document(name: str, org_id: str | None, chunks: list[dict]) -> dict:
    doc_id = db.new_id("doc")
    ts = db.now_iso()
    indexed = moss.index_document(doc_id, chunks)
    with db.get_conn() as conn:
        conn.execute(
            """INSERT INTO documents (id, name, org_id, status, chunks_json, created_at)
               VALUES (?,?,?,?,?,?)""",
            (doc_id, name, org_id, "indexed", json.dumps(chunks), ts),
        )
    return {"document_id": doc_id, "status": "indexed", "chunk_count": indexed, "chunks": chunks, "name": name}


@router.post("/upload")
async def upload_document(
    file: UploadFile | None = File(default=None),
    fixture: str | None = Form(default=None),
    org_id: str | None = Form(default=None),
):
    """Ingest a PDF via Unsiloed (or replay a fixture), then index into Moss."""
    if fixture:
        extracted = unsiloed.extract(fixture=fixture)
    elif file is not None:
        data = await file.read()
        extracted = unsiloed.extract(file_bytes=data, filename=file.filename or "upload.pdf")
    else:
        extracted = unsiloed.extract(fixture="dpa_v3")
    return _store_document(extracted["name"], org_id, extracted["chunks"])


@router.get("")
def list_documents():
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT id, name, org_id, status, created_at FROM documents ORDER BY created_at DESC"
        ).fetchall()
        return db.rows_to_dicts(rows)


@router.get("/{doc_id}")
def get_document(doc_id: str):
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
        if row is None:
            return {"error": "not found"}
        d = dict(row)
        d["chunks"] = json.loads(d.pop("chunks_json"))
        return d

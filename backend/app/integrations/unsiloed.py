"""Unsiloed — document ingestion.

Extracts structured chunks from an uploaded PDF. Mock replays pre-extracted
fixtures (dpa_v3, license_v2) through the same response shape.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import httpx

from ..config import settings

log = logging.getLogger("mesa.unsiloed")
_FIXTURE_DIR = Path(__file__).resolve().parent.parent / "fixtures"

_FIXTURE_MAP = {
    "dpa_v3": "dpa_v3.json",
    "license_v2": "license_v2.json",
}


def _mock_extract_fixture(fixture: str) -> dict:
    fname = _FIXTURE_MAP.get(fixture, "dpa_v3.json")
    data = json.loads((_FIXTURE_DIR / fname).read_text())
    return {"name": data["name"], "chunks": data["chunks"]}


def _guess_fixture_from_name(filename: str) -> str:
    low = filename.lower()
    if "license" in low or "master" in low:
        return "license_v2"
    return "dpa_v3"


def _real_extract(file_bytes: bytes, filename: str) -> dict:
    headers = {"Authorization": f"Bearer {settings.unsiloed_api_key}"}
    resp = httpx.post(
        f"{settings.unsiloed_base_url}/v1/extract",
        headers=headers,
        files={"file": (filename, file_bytes, "application/pdf")},
        timeout=60.0,
    )
    resp.raise_for_status()
    data = resp.json()
    return {"name": filename, "chunks": data.get("chunks", [])}


def extract(file_bytes: bytes | None = None, filename: str = "upload.pdf", fixture: str | None = None) -> dict:
    """Return {name, chunks}. If `fixture` is given, replay it directly."""
    if fixture:
        return _mock_extract_fixture(fixture)
    if settings.use_real_unsiloed and settings.unsiloed_api_key and file_bytes:
        try:
            return _real_extract(file_bytes, filename)
        except Exception as e:  # noqa: BLE001
            log.warning("Unsiloed real extract failed, using fixture: %s", e)
    return _mock_extract_fixture(_guess_fixture_from_name(filename))

"""Qwen — voice briefing TTS.

Converts an escalation summary into an MP3 served from MEDIA_DIR. Mock writes a
tiny placeholder MP3 (so the audio player has a real, playable asset) and
returns its URL. Real TTS is attempted first when enabled, then cached.
"""
from __future__ import annotations

import base64
import logging

import httpx

from ..config import settings

log = logging.getLogger("mesa.qwen")

# Minimal valid silent MP3 frame (base64) — playable placeholder for the demo.
_SILENT_MP3 = base64.b64decode(
    "//uQxAADwAABpAAAACAAADSAAAAETEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV"
    "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV"
)


def _write_asset(filename: str, data: bytes) -> str:
    path = settings.media_abspath / filename
    path.write_bytes(data)
    return f"/media/{filename}"


def _real_tts(text: str, filename: str) -> str:
    headers = {"Authorization": f"Bearer {settings.qwen_api_key}"}
    resp = httpx.post(
        f"{settings.qwen_base_url}/api/v1/services/aigc/multimodal-generation/generation",
        headers=headers,
        json={"model": settings.qwen_tts_model, "input": {"text": text}},
        timeout=30.0,
    )
    resp.raise_for_status()
    # Response shape varies; expect base64 audio or a URL to fetch.
    data = resp.json()
    audio_b64 = (
        data.get("output", {}).get("audio")
        or data.get("output", {}).get("audio_base64")
    )
    if audio_b64:
        return _write_asset(filename, base64.b64decode(audio_b64))
    audio_url = data.get("output", {}).get("audio_url")
    if audio_url:
        audio = httpx.get(audio_url, timeout=30.0).content
        return _write_asset(filename, audio)
    raise ValueError("Qwen response contained no audio")


def tts(text: str, filename: str) -> str:
    """Return a URL path (under /media) to a playable briefing MP3."""
    if settings.use_real_qwen and settings.qwen_api_key:
        try:
            return _real_tts(text, filename)
        except Exception as e:  # noqa: BLE001
            log.warning("Qwen real TTS failed, using cached placeholder: %s", e)
    return _write_asset(filename, _SILENT_MP3)

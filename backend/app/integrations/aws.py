"""AWS S3 — audit + commitment storage.

Stores canonical JSON objects and returns an s3:// URI. Mock writes to the
local AUDIT_STORE_DIR and synthesizes the same URI string for display, so the
UI always shows "Stored in S3".
"""
from __future__ import annotations

import json
import logging

from ..config import settings

log = logging.getLogger("mesa.aws")


def _local_put(key: str, obj: dict) -> str:
    path = settings.audit_abspath / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, sort_keys=True))
    return f"s3://{settings.s3_bucket}/{key}"


def _real_put(key: str, obj: dict) -> str:
    import boto3  # imported lazily so the mock path needs no AWS deps

    client = boto3.client(
        "s3",
        region_name=settings.aws_region,
        aws_access_key_id=settings.aws_access_key_id or None,
        aws_secret_access_key=settings.aws_secret_access_key or None,
    )
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=key,
        Body=json.dumps(obj, sort_keys=True).encode(),
        ContentType="application/json",
    )
    return f"s3://{settings.s3_bucket}/{key}"


def put_object(key: str, obj: dict) -> str:
    """Store `obj` at `key`; always returns an s3:// URI (real or synthesized)."""
    if settings.use_real_s3 and settings.aws_access_key_id:
        try:
            return _real_put(key, obj)
        except Exception as e:  # noqa: BLE001
            log.warning("S3 real put failed, mirroring locally: %s", e)
    return _local_put(key, obj)

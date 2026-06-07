"""Central configuration. Reads `.env`, exposes per-integration feature flags.

Every integration defaults to its mock. Set USE_REAL_<X>=1 (and provide the
matching keys) to go live. Real clients still fall back to the mock at runtime
if a call fails, per the plan's golden rule.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def _flag(name: str, default: str = "0") -> bool:
    return os.getenv(name, default).strip() in {"1", "true", "True", "yes"}


class Settings:
    # Core
    database_path: str = os.getenv("DATABASE_PATH", "mesa.db")
    audit_store_dir: str = os.getenv("AUDIT_STORE_DIR", "./audit_store")
    media_dir: str = os.getenv("MEDIA_DIR", "./media")
    cors_origins: list[str] = [
        o.strip()
        for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
        if o.strip()
    ]

    # Moss
    use_real_moss: bool = _flag("USE_REAL_MOSS")
    moss_api_key: str = os.getenv("MOSS_API_KEY", "")
    moss_base_url: str = os.getenv("MOSS_BASE_URL", "https://api.moss.ai")
    moss_project_id: str = os.getenv("MOSS_PROJECT_ID", "")

    # TrueFoundry
    use_real_truefoundry: bool = _flag("USE_REAL_TRUEFOUNDRY")
    truefoundry_api_key: str = os.getenv("TRUEFOUNDRY_API_KEY", "")
    truefoundry_base_url: str = os.getenv("TRUEFOUNDRY_BASE_URL", "")

    # Minimax
    use_real_minimax: bool = _flag("USE_REAL_MINIMAX")
    minimax_api_key: str = os.getenv("MINIMAX_API_KEY", "")
    minimax_group_id: str = os.getenv("MINIMAX_GROUP_ID", "")
    minimax_base_url: str = os.getenv("MINIMAX_BASE_URL", "https://api.minimax.io")
    minimax_model: str = os.getenv("MINIMAX_MODEL", "MiniMax-Text-01")

    # Qwen
    use_real_qwen: bool = _flag("USE_REAL_QWEN")
    qwen_api_key: str = os.getenv("QWEN_API_KEY", "")
    qwen_base_url: str = os.getenv("QWEN_BASE_URL", "https://dashscope.aliyuncs.com")
    qwen_tts_model: str = os.getenv("QWEN_TTS_MODEL", "qwen-tts")

    # Unsiloed
    use_real_unsiloed: bool = _flag("USE_REAL_UNSILOED")
    unsiloed_api_key: str = os.getenv("UNSILOED_API_KEY", "")
    unsiloed_base_url: str = os.getenv("UNSILOED_BASE_URL", "https://api.unsiloed.ai")

    # AWS
    use_real_s3: bool = _flag("USE_REAL_S3")
    aws_access_key_id: str = os.getenv("AWS_ACCESS_KEY_ID", "")
    aws_secret_access_key: str = os.getenv("AWS_SECRET_ACCESS_KEY", "")
    aws_region: str = os.getenv("AWS_REGION", "us-east-1")
    s3_bucket: str = os.getenv("S3_BUCKET", "mesa-audit")

    @property
    def db_abspath(self) -> str:
        p = Path(self.database_path)
        return str(p if p.is_absolute() else BACKEND_DIR / p)

    @property
    def audit_abspath(self) -> Path:
        p = Path(self.audit_store_dir)
        return p if p.is_absolute() else BACKEND_DIR / p

    @property
    def media_abspath(self) -> Path:
        p = Path(self.media_dir)
        return p if p.is_absolute() else BACKEND_DIR / p


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.audit_abspath.mkdir(parents=True, exist_ok=True)
    s.media_abspath.mkdir(parents=True, exist_ok=True)
    return s


settings = get_settings()

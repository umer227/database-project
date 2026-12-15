"""Settings read from environment variables (and the repo-root .env for local runs)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

# Local development: load ../.env (repo root). In Docker the variables come from env_file.
_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
if _ROOT_ENV.exists():
    load_dotenv(_ROOT_ENV, override=False)


def _env(name: str, default: str | None = None) -> str:
    value = os.getenv(name, default)
    if value is None:
        raise RuntimeError(f"Missing required environment variable {name}")
    return value


@dataclass(frozen=True)
class Settings:
    oracle_host: str = field(default_factory=lambda: _env("ORACLE_HOST", "127.0.0.1"))
    oracle_port: int = field(default_factory=lambda: int(_env("ORACLE_PORT", "1521")))
    oracle_service: str = field(default_factory=lambda: _env("ORACLE_SERVICE", "orclpdb"))
    oracle_user: str = field(default_factory=lambda: _env("ORACLE_USER", "RENTALCAR"))
    oracle_password: str = field(default_factory=lambda: _env("ORACLE_PASSWORD"))
    jwt_secret: str = field(default_factory=lambda: _env("JWT_SECRET"))
    jwt_expire_minutes: int = field(default_factory=lambda: int(_env("JWT_EXPIRE_MINUTES", "480")))
    pricing_url: str = field(default_factory=lambda: _env("PRICING_URL", "http://rc-pricing:8000"))
    cors_origins: list[str] = field(
        default_factory=lambda: [o.strip() for o in _env("CORS_ORIGINS", "").split(",") if o.strip()]
    )

    @property
    def dsn(self) -> str:
        return f"{self.oracle_host}:{self.oracle_port}/{self.oracle_service}"


settings = Settings()

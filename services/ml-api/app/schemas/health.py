"""Pydantic response schemas for service health endpoints."""

from typing import Literal
from pydantic import BaseModel


class DatabaseHealth(BaseModel):
    """PostgreSQL connectivity status reported by the health endpoint."""

    configured: bool
    status: Literal["connected", "disconnected", "not_configured"]
    detail: str


class HealthResponse(BaseModel):
    """Structured health-check payload."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    python_version: str
    timestamp_utc: str
    database: DatabaseHealth

"""Health-check router verifying service readiness and optional DB connectivity."""

from datetime import datetime, timezone
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends
import psycopg

from app.core.config import Settings, get_settings
from app.schemas.health import DatabaseHealth, HealthResponse

router = APIRouter(tags=["Health"])


def _strip_prisma_schema_param(database_url: str) -> str:
    """Remove Prisma's `?schema=` query parameter so psycopg accepts the URI."""
    parts = urlsplit(database_url)
    filtered_query = [
        (k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "schema"
    ]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered_query), parts.fragment))


def _check_database(database_url: str | None) -> DatabaseHealth:
    """Inspect whether PostgreSQL is configured and reachable."""
    if not database_url or "YOUR_LOCAL_PASSWORD" in database_url:
        return DatabaseHealth(
            configured=False,
            status="not_configured",
            detail="DATABASE_URL is not configured with local PostgreSQL credentials yet.",
        )

    clean_url = _strip_prisma_schema_param(database_url)
    try:
        with psycopg.connect(clean_url, connect_timeout=2) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
                cur.fetchone()
        return DatabaseHealth(
            configured=True,
            status="connected",
            detail="PostgreSQL connection succeeded.",
        )
    except Exception as exc:  # noqa: BLE001
        return DatabaseHealth(
            configured=True,
            status="disconnected",
            detail=f"PostgreSQL unreachable: {type(exc).__name__}",
        )


@router.get("/health", response_model=HealthResponse, summary="Service Health Check")
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service status, runtime info, and live PostgreSQL connectivity state."""
    db_health = _check_database(settings.database_url)
    overall_status = "degraded" if db_health.status == "disconnected" else "ok"
    python_version = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"

    return HealthResponse(
        status=overall_status,
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        python_version=python_version,
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
        database=db_health,
    )

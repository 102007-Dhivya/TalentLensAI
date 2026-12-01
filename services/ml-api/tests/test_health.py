"""Tests for FastAPI health-check and CORS configuration."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root_health_check() -> None:
    """Verify /health returns 200 OK with expected schema."""
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] in ("ok", "degraded")
    assert payload["service"] == "AI Recruitment & Skill Gap ML API"
    assert "database" in payload
    assert payload["database"]["status"] in ("connected", "disconnected", "not_configured")


def test_v1_health_check() -> None:
    """Verify /api/v1/health returns 200 OK."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["version"] == "0.1.0"


def test_cors_allows_local_frontend() -> None:
    """Verify CORS preflight allows Next.js local development origin."""
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"

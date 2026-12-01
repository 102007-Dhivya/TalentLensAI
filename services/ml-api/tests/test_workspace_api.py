"""Tests for authenticated workspace endpoints and resume profile extraction."""

from types import SimpleNamespace
from uuid import uuid4

import numpy as np
from fastapi.testclient import TestClient

from app.api.routes import matching
from app.api.routes import resources
from app.api.routes.jobs import find_skill_matches, identify_skill_importance
from app.api.routes.resumes import extract_candidate_profile, extract_skills
from app.core import security
from app.main import app

client = TestClient(app)
TEST_SECRET = "test-internal-service-secret-32-bytes"


def configure_test_secret(monkeypatch) -> None:
    monkeypatch.setattr(
        security,
        "get_settings",
        lambda: SimpleNamespace(internal_service_secret=TEST_SECRET),
    )


def test_workspace_api_rejects_requests_without_internal_secret(monkeypatch) -> None:
    configure_test_secret(monkeypatch)
    response = client.get(
        "/api/v1/candidates",
        headers={"X-Recruiter-ID": str(uuid4())},
    )
    assert response.status_code == 401


def test_skill_gap_endpoint_uses_catalog_and_priority(monkeypatch) -> None:
    configure_test_secret(monkeypatch)
    recruiter_id = uuid4()
    response = client.post(
        "/api/v1/skill-gap/analyze",
        headers={
            "X-Internal-Service-Secret": TEST_SECRET,
            "X-Recruiter-ID": str(recruiter_id),
        },
        json={
            "candidate_skills": ["Python"],
            "required_skills": ["Python", "SQL"],
            "critical_skills": ["SQL"],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["matched_skills"] == ["Python"]
    assert result["missing_skill_count"] == 1
    assert result["skill_gaps"] == [
        {
            "skill": "SQL",
            "severity": "high",
            "recommended_resource": "SQLBolt interactive SQL lessons",
        }
    ]


def test_matching_endpoint_keeps_exact_match_and_response_contract(monkeypatch) -> None:
    configure_test_secret(monkeypatch)
    monkeypatch.setattr(
        matching,
        "generate_embeddings",
        lambda texts: np.zeros((len(texts), 384), dtype=np.float32),
    )
    response = client.post(
        "/api/v1/matching/compare",
        headers={
            "X-Internal-Service-Secret": TEST_SECRET,
            "X-Recruiter-ID": str(uuid4()),
        },
        json={"candidate_skills": ["Python"], "required_skills": ["Python"]},
    )

    assert response.status_code == 200
    result = response.json()
    assert result["match_percentage"] == 100
    assert result["matched_skills"] == ["Python"]
    assert result["missing_skills"] == []
    assert result["similarity_details"][0]["match_type"] == "EXACT"


def test_resume_profile_extraction_returns_only_detected_fields() -> None:
    profile = extract_candidate_profile(
        "Avery Smith\n"
        "avery@example.com\n"
        "+1 (555) 321-4567\n"
        "5 years of experience\n"
        "Bachelor of Science in Computer Science"
    )

    assert profile["full_name"] == "Avery Smith"
    assert profile["email"] == "avery@example.com"
    assert profile["total_experience_years"] == 5
    assert profile["highest_education"] == "Bachelor of Science in Computer Science"


def test_resume_profile_extraction_supports_tenure_and_labeled_education() -> None:
    profile = extract_candidate_profile(
        "Alex Morgan\n"
        "Experience: Data Engineer at Example Corp for 4 years.\n"
        "Education: Bachelor of Science in Computer Science"
    )

    assert profile["total_experience_years"] == 4
    assert profile["highest_education"] == "Bachelor of Science in Computer Science"


def test_skill_extraction_distinguishes_c_from_cpp_and_handles_aliases() -> None:
    job_text = "C++ and Amazon Web Services are nice to have."
    matches = find_skill_matches(job_text)
    skills = {match["skill"] for match in matches}

    assert "C++" in skills
    assert "C" not in skills
    assert "AWS" in skills
    assert identify_skill_importance(job_text, "AWS") == "PREFERRED"
    assert "C++" in extract_skills("Experience with C++ development.")
    assert "C" not in extract_skills("Experience with C++ development.")


def test_job_update_uses_tuple_cursor_for_skill_persistence(monkeypatch) -> None:
    job_id = uuid4()
    recruiter_id = uuid4()
    saved_cursors = []

    class FakeCursor:
        def __init__(self, row_factory=None):
            self.row_factory = row_factory
            self.query = ""

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def execute(self, query, _params=None):
            self.query = query

        def fetchone(self):
            if self.query.startswith("UPDATE jobs"):
                return {"id": job_id}
            return {
                "id": job_id,
                "title": "Updated role",
                "raw_description": "Required skills: Python, SQL, and PostgreSQL.",
                "status": "OPEN",
                "skills": [],
            }

    class FakeConnection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def cursor(self, row_factory=None):
            return FakeCursor(row_factory)

        def commit(self):
            pass

    monkeypatch.setattr(resources, "get_db_connection", FakeConnection)
    monkeypatch.setattr(
        resources,
        "find_skill_matches",
        lambda _description: [{"skill": "Python", "category": "Programming"}],
    )
    monkeypatch.setattr(
        resources, "identify_skill_importance", lambda _description, _skill: "REQUIRED"
    )

    def save_skills(cursor, _job_id, _detected):
        saved_cursors.append(cursor)

    monkeypatch.setattr(resources, "save_job_skills", save_skills)
    result = resources.update_job(
        job_id,
        resources.JobUpdate(
            title="Updated role",
            description="Required skills: Python, SQL, and PostgreSQL.",
            status="OPEN",
        ),
        recruiter_id,
    )

    assert result["title"] == "Updated role"
    assert len(saved_cursors) == 1
    assert saved_cursors[0].row_factory is None

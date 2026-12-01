"""Recruiter-scoped candidate, job, history, and analytics endpoints."""

import logging
import re
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from psycopg.rows import dict_row

from app.api.routes.jobs import (
    find_skill_matches,
    identify_skill_importance,
    save_job_skills,
)
from app.core.security import require_recruiter
from app.db.database import get_db_connection

router = APIRouter(tags=["Recruiter Workspace"])
logger = logging.getLogger(__name__)
UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"

RecruiterId = Annotated[UUID, Depends(require_recruiter)]

_CANDIDATE_SELECT = """
    SELECT c.id, c.full_name, c.email, c.phone, c.file_name, c.file_type,
           c.parsed_sections, c.total_experience_years, c.highest_education,
           c.parse_status, c.parse_error, c.created_at, c.updated_at,
           COALESCE(
               jsonb_agg(
                   jsonb_build_object(
                       'name', s.canonical_name,
                       'category', s.category,
                       'confidence', cs.confidence,
                       'estimated_years', cs.estimated_years
                   )
               ) FILTER (WHERE s.id IS NOT NULL),
               '[]'::jsonb
           ) AS skills
    FROM candidates c
    LEFT JOIN candidate_skills cs ON cs.candidate_id = c.id
    LEFT JOIN skills s ON s.id = cs.skill_id
"""

_JOB_SELECT = """
    SELECT j.id, j.title, j.department, j.location, j.employment_type,
           j.min_experience_years, j.education_level, j.raw_description,
           j.status, j.created_at, j.updated_at,
           COALESCE(
               jsonb_agg(
                   jsonb_build_object(
                       'name', s.canonical_name,
                       'category', s.category,
                       'importance', js.importance,
                       'weight', js.weight,
                       'min_years', js.min_years
                   )
               ) FILTER (WHERE s.id IS NOT NULL),
               '[]'::jsonb
           ) AS skills
    FROM jobs j
    LEFT JOIN job_skills js ON js.job_id = j.id
    LEFT JOIN skills s ON s.id = js.skill_id
"""


class CandidateUpdate(BaseModel):
    full_name: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=50)
    total_experience_years: float | None = Field(default=None, ge=0, le=80)
    highest_education: str | None = Field(default=None, max_length=200)


class JobUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, min_length=20, max_length=20000)
    status: Literal["OPEN", "PAUSED", "CLOSED"] | None = None


def _validate_search(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    if len(normalized) > 200:
        raise HTTPException(status_code=422, detail="Search text is too long.")
    return normalized or None


def _get_candidate(cur, candidate_id: UUID, recruiter_id: UUID):
    cur.execute(
        _CANDIDATE_SELECT
        + """
        WHERE c.id = %s AND c.user_id = %s
        GROUP BY c.id
        """,
        (candidate_id, recruiter_id),
    )
    return cur.fetchone()


def _get_job(cur, job_id: UUID, recruiter_id: UUID):
    cur.execute(
        _JOB_SELECT
        + """
        WHERE j.id = %s AND j.user_id = %s
        GROUP BY j.id
        """,
        (job_id, recruiter_id),
    )
    return cur.fetchone()


@router.get("/candidates")
def list_candidates(
    recruiter_id: RecruiterId,
    search: str | None = None,
    parse_status: Literal["PENDING", "PROCESSING", "COMPLETED", "FAILED"] | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Return a paginated, searchable list of the current recruiter's candidates."""
    search = _validate_search(search)
    filters = ["c.user_id = %s"]
    params: list[object] = [recruiter_id]
    if search:
        filters.append(
            "(c.full_name ILIKE %s OR c.email ILIKE %s OR c.file_name ILIKE %s)"
        )
        wildcard = f"%{search}%"
        params.extend([wildcard, wildcard, wildcard])
    if parse_status:
        filters.append("c.parse_status = %s::\"ParseStatus\"")
        params.append(parse_status)
    where_clause = " AND ".join(filters)

    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"SELECT COUNT(*) AS total FROM candidates c WHERE {where_clause}",
                params,
            )
            total = cur.fetchone()["total"]
            cur.execute(
                _CANDIDATE_SELECT
                + f"""
                WHERE {where_clause}
                GROUP BY c.id
                ORDER BY c.created_at DESC
                LIMIT %s OFFSET %s
                """,
                [*params, page_size, (page - 1) * page_size],
            )
            items = cur.fetchall()

    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": (total + page_size - 1) // page_size,
    }


@router.get("/candidates/{candidate_id}")
def get_candidate(candidate_id: UUID, recruiter_id: RecruiterId):
    """Return candidate profile details without exposing the stored file path."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            candidate = _get_candidate(cur, candidate_id, recruiter_id)
    if candidate is None:
        raise HTTPException(status_code=404, detail="Candidate not found.")
    return candidate


@router.get("/candidates/{candidate_id}/resume")
def get_candidate_resume(candidate_id: UUID, recruiter_id: RecruiterId):
    """Return a resume only after verifying recruiter ownership and storage path."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT file_path, file_name, file_type
                FROM candidates
                WHERE id = %s AND user_id = %s
                """,
                (candidate_id, recruiter_id),
            )
            candidate = cur.fetchone()
    if candidate is None:
        raise HTTPException(status_code=404, detail="Candidate not found.")

    root = UPLOAD_DIR.resolve()
    path = Path(candidate["file_path"]).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        logger.error("Resume path is outside the configured upload directory.")
        raise HTTPException(status_code=404, detail="Resume file not found.") from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Resume file not found.")

    from fastapi.responses import FileResponse

    media_type = (
        "application/pdf"
        if candidate["file_type"] == "PDF"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    return FileResponse(
        path,
        media_type=media_type,
        filename=Path(candidate["file_name"]).name,
        content_disposition_type="attachment",
    )


@router.patch("/candidates/{candidate_id}")
def update_candidate(
    candidate_id: UUID,
    update: CandidateUpdate,
    recruiter_id: RecruiterId,
):
    """Update explicitly supplied candidate profile fields."""
    values = update.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=422, detail="No candidate fields supplied.")
    if "email" in values and values["email"] is not None:
        email = values["email"].strip()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise HTTPException(status_code=422, detail="Email address is invalid.")
        values["email"] = email
    if "full_name" in values and values["full_name"] is not None:
        values["full_name"] = values["full_name"].strip() or None
    if "phone" in values and values["phone"] is not None:
        values["phone"] = values["phone"].strip() or None

    allowed_columns = {
        "full_name",
        "email",
        "phone",
        "total_experience_years",
        "highest_education",
    }
    assignments = [f"{column} = %s" for column in values if column in allowed_columns]
    assignments.append("updated_at = NOW()")
    params = [*values.values(), candidate_id, recruiter_id]
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                UPDATE candidates
                SET {", ".join(assignments)}
                WHERE id = %s AND user_id = %s
                RETURNING id
                """,
                params,
            )
            updated = cur.fetchone()
            if updated is None:
                raise HTTPException(status_code=404, detail="Candidate not found.")
            candidate = _get_candidate(cur, candidate_id, recruiter_id)
        conn.commit()
    return candidate


@router.delete("/candidates/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_candidate(candidate_id: UUID, recruiter_id: RecruiterId):
    """Delete an owned candidate and remove their private resume from storage."""
    quarantined_path: Path | None = None
    original_path: Path | None = None
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT file_path FROM candidates
                WHERE id = %s AND user_id = %s
                """,
                (candidate_id, recruiter_id),
            )
            candidate = cur.fetchone()
            if candidate is None:
                raise HTTPException(status_code=404, detail="Candidate not found.")

            if candidate["file_path"]:
                root = UPLOAD_DIR.resolve()
                original_path = Path(candidate["file_path"]).resolve()
                try:
                    original_path.relative_to(root)
                except ValueError as exc:
                    logger.error("Refusing to delete a resume outside the upload directory.")
                    raise HTTPException(
                        status_code=500,
                        detail="Stored resume path is invalid.",
                    ) from exc
                if original_path.exists():
                    if not original_path.is_file():
                        raise HTTPException(
                            status_code=500,
                            detail="Stored resume path is invalid.",
                        )
                    quarantined_path = original_path.with_name(
                        f".{original_path.name}.{candidate_id.hex}.deleting"
                    )
                    original_path.replace(quarantined_path)

            try:
                cur.execute(
                    "DELETE FROM candidates WHERE id = %s AND user_id = %s",
                    (candidate_id, recruiter_id),
                )
                conn.commit()
            except Exception:
                if quarantined_path and quarantined_path.exists() and original_path:
                    quarantined_path.replace(original_path)
                raise

    if quarantined_path and quarantined_path.exists():
        try:
            quarantined_path.unlink()
        except OSError:
            logger.exception("Could not remove quarantined resume after candidate deletion.")
            raise HTTPException(
                status_code=500,
                detail="Candidate was deleted but resume cleanup failed.",
            )
    return None


@router.get("/jobs")
def list_jobs(
    recruiter_id: RecruiterId,
    search: str | None = None,
    job_status: Literal["OPEN", "PAUSED", "CLOSED"] | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Return a paginated, searchable list of jobs and their skill requirements."""
    search = _validate_search(search)
    filters = ["j.user_id = %s"]
    params: list[object] = [recruiter_id]
    if search:
        filters.append("(j.title ILIKE %s OR j.raw_description ILIKE %s)")
        wildcard = f"%{search}%"
        params.extend([wildcard, wildcard])
    if job_status:
        filters.append('j.status = %s::"JobStatus"')
        params.append(job_status)
    where_clause = " AND ".join(filters)

    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"SELECT COUNT(*) AS total FROM jobs j WHERE {where_clause}",
                params,
            )
            total = cur.fetchone()["total"]
            cur.execute(
                _JOB_SELECT
                + f"""
                WHERE {where_clause}
                GROUP BY j.id
                ORDER BY j.created_at DESC
                LIMIT %s OFFSET %s
                """,
                [*params, page_size, (page - 1) * page_size],
            )
            items = cur.fetchall()

    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": (total + page_size - 1) // page_size,
    }


@router.get("/jobs/{job_id}")
def get_job(job_id: UUID, recruiter_id: RecruiterId):
    """Return one job and its extracted requirements for an owning recruiter."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            job = _get_job(cur, job_id, recruiter_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


@router.patch("/jobs/{job_id}")
def update_job(job_id: UUID, update: JobUpdate, recruiter_id: RecruiterId):
    """Update job details and re-extract skills when the description changes."""
    values = update.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=422, detail="No job fields supplied.")
    if any(values.get(field) is None for field in ("title", "description", "status")):
        raise HTTPException(
            status_code=422,
            detail="Job title, description, and status cannot be null.",
        )
    if "title" in values:
        values["title"] = values["title"].strip()
        if len(values["title"]) < 2:
            raise HTTPException(status_code=422, detail="Job title is too short.")
    if "description" in values:
        values["description"] = values.pop("description").strip()
        if len(values["description"]) < 20:
            raise HTTPException(status_code=422, detail="Job description is too short.")

    column_names = {"title": "title", "description": "raw_description", "status": "status"}
    assignments = [
        (
            f'{column_names[name]} = %s::"JobStatus"'
            if name == "status"
            else f"{column_names[name]} = %s"
        )
        for name in values
    ]
    assignments.append("updated_at = NOW()")
    params = [*values.values(), job_id, recruiter_id]

    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                f"""
                UPDATE jobs SET {", ".join(assignments)}
                WHERE id = %s AND user_id = %s
                RETURNING id
                """,
                params,
            )
            if cur.fetchone() is None:
                raise HTTPException(status_code=404, detail="Job not found.")

            if "description" in values:
                cur.execute("DELETE FROM job_skills WHERE job_id = %s", (job_id,))
                description = values["description"]
                detected = []
                for match in find_skill_matches(description):
                    detected.append(
                        {
                            "name": match["skill"],
                            "category": match["category"],
                            "importance": identify_skill_importance(
                                description, match["skill"]
                            ),
                        }
                    )
                with conn.cursor() as skill_cur:
                    save_job_skills(skill_cur, job_id, detected)
            job = _get_job(cur, job_id, recruiter_id)
        conn.commit()
    return job


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: UUID, recruiter_id: RecruiterId):
    """Delete an owned job; dependent requirements are removed by database cascade."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM jobs WHERE id = %s AND user_id = %s RETURNING id",
                (job_id, recruiter_id),
            )
            if cur.fetchone() is None:
                raise HTTPException(status_code=404, detail="Job not found.")
        conn.commit()
    return None


@router.get("/matching/history")
def list_matching_history(
    recruiter_id: RecruiterId,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Return stored matching runs with associated candidate and job titles."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT COUNT(*) AS total
                FROM matching_history
                WHERE user_id = %s
                """,
                (recruiter_id,),
            )
            total = cur.fetchone()["total"]
            cur.execute(
                """
                SELECT h.id, h.candidate_id, c.full_name, h.job_id, j.title AS job_title,
                       h.match_percentage, h.result, h.created_at
                FROM matching_history h
                JOIN candidates c ON c.id = h.candidate_id
                JOIN jobs j ON j.id = h.job_id
                WHERE h.user_id = %s
                ORDER BY h.created_at DESC
                LIMIT %s OFFSET %s
                """,
                (recruiter_id, page_size, (page - 1) * page_size),
            )
            items = cur.fetchall()
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": (total + page_size - 1) // page_size,
    }


@router.get("/skill-gap/history")
def list_skill_gap_history(
    recruiter_id: RecruiterId,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Return stored skill-gap analyses with associated candidate and job titles."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                """
                SELECT COUNT(*) AS total
                FROM skill_gap_history
                WHERE user_id = %s
                """,
                (recruiter_id,),
            )
            total = cur.fetchone()["total"]
            cur.execute(
                """
                SELECT h.id, h.candidate_id, c.full_name, h.job_id, j.title AS job_title,
                       h.result, h.created_at
                FROM skill_gap_history h
                JOIN candidates c ON c.id = h.candidate_id
                JOIN jobs j ON j.id = h.job_id
                WHERE h.user_id = %s
                ORDER BY h.created_at DESC
                LIMIT %s OFFSET %s
                """,
                (recruiter_id, page_size, (page - 1) * page_size),
            )
            items = cur.fetchall()
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": (total + page_size - 1) // page_size,
    }


@router.get("/analytics")
def get_analytics(recruiter_id: RecruiterId):
    """Aggregate recruiter-owned candidate, job, match, and skill-gap data."""
    with get_db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "SELECT COUNT(*) AS count FROM candidates WHERE user_id = %s",
                (recruiter_id,),
            )
            candidate_count = cur.fetchone()["count"]
            cur.execute(
                "SELECT COUNT(*) AS count FROM jobs WHERE user_id = %s",
                (recruiter_id,),
            )
            job_count = cur.fetchone()["count"]
            cur.execute(
                """
                SELECT COUNT(*) AS count, COALESCE(AVG(match_percentage), 0) AS average
                FROM matching_history WHERE user_id = %s
                """,
                (recruiter_id,),
            )
            matching = cur.fetchone()
            cur.execute(
                """
                SELECT COUNT(*) AS count
                FROM skill_gap_history WHERE user_id = %s
                """,
                (recruiter_id,),
            )
            gap_count = cur.fetchone()["count"]
            cur.execute(
                """
                SELECT s.canonical_name AS skill, COUNT(*) AS demand
                FROM job_skills js
                JOIN jobs j ON j.id = js.job_id
                JOIN skills s ON s.id = js.skill_id
                WHERE j.user_id = %s AND j.status = 'OPEN'
                GROUP BY s.canonical_name
                ORDER BY demand DESC, skill
                LIMIT 10
                """,
                (recruiter_id,),
            )
            skill_demand = cur.fetchall()
            cur.execute(
                """
                SELECT match_percentage
                FROM matching_history
                WHERE user_id = %s
                ORDER BY created_at DESC
                LIMIT 200
                """,
                (recruiter_id,),
            )
            scores = [row["match_percentage"] for row in cur.fetchall()]
            cur.execute(
                """
                SELECT c.created_at, 'candidate' AS kind,
                       COALESCE(c.full_name, c.file_name) AS label
                FROM candidates c
                WHERE c.user_id = %s
                UNION ALL
                SELECT j.created_at, 'job' AS kind, j.title AS label
                FROM jobs j WHERE j.user_id = %s
                UNION ALL
                SELECT h.created_at, 'match' AS kind,
                       CONCAT(c.full_name, ' · ', j.title) AS label
                FROM matching_history h
                JOIN candidates c ON c.id = h.candidate_id
                JOIN jobs j ON j.id = h.job_id
                WHERE h.user_id = %s
                UNION ALL
                SELECT h.created_at, 'skill_gap' AS kind,
                       CONCAT(c.full_name, ' · ', j.title) AS label
                FROM skill_gap_history h
                JOIN candidates c ON c.id = h.candidate_id
                JOIN jobs j ON j.id = h.job_id
                WHERE h.user_id = %s
                ORDER BY created_at DESC
                LIMIT 10
                """,
                (recruiter_id, recruiter_id, recruiter_id, recruiter_id),
            )
            recent_activity = cur.fetchall()

    distribution = [
        {"range": "0–39%", "count": sum(score < 40 for score in scores)},
        {"range": "40–59%", "count": sum(40 <= score < 60 for score in scores)},
        {"range": "60–79%", "count": sum(60 <= score < 80 for score in scores)},
        {"range": "80–100%", "count": sum(score >= 80 for score in scores)},
    ]
    return {
        "candidates": candidate_count,
        "jobs": job_count,
        "matches": matching["count"],
        "average_match_percentage": round(float(matching["average"]), 2),
        "skill_gap_analyses": gap_count,
        "matching_distribution": distribution,
        "skill_demand": skill_demand,
        "recent_activity": recent_activity,
    }

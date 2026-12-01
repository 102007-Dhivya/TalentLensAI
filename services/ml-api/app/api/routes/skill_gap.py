
"""Candidate skill gap analysis API."""

import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from psycopg.rows import dict_row

from app.core.security import require_recruiter
from app.db.database import get_db_connection
from app.ml.skill_catalog import SKILL_CATALOG

router = APIRouter()


class SkillGapRequest(BaseModel):
    candidate_skills: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    critical_skills: list[str] = Field(default_factory=list)
    candidate_id: UUID | None = None
    job_id: UUID | None = None


# Learning recommendations for common skills.
LEARNING_RESOURCES = {
    "python": "Python official tutorial",
    "sql": "SQLBolt interactive SQL lessons",
    "docker": "Docker getting started guide",
    "aws": "AWS Skill Builder",
    "react": "React official documentation",
    "mongodb": "MongoDB University",
    "java": "Oracle Java tutorials",
    "machine learning": "Google Machine Learning Crash Course",
    "deep learning": "DeepLearning.AI courses",
    "fastapi": "FastAPI official documentation",
    "javascript": "MDN JavaScript Guide",
    "pytorch": "PyTorch tutorials",
    "tensorflow": "TensorFlow tutorials",
}


def normalize_skill(skill: str) -> str:
    """Normalize skill text."""
    return " ".join(skill.casefold().split())


def build_skill_lookup() -> dict[str, str]:
    """Build a lookup from skill names and aliases to canonical names."""

    lookup = {}

    for canonical_name, details in SKILL_CATALOG.items():
        lookup[normalize_skill(canonical_name)] = canonical_name

        for alias in details["aliases"]:
            lookup[normalize_skill(alias)] = canonical_name

    return lookup


SKILL_LOOKUP = build_skill_lookup()


def canonicalize_skill(skill: str) -> str:
    """Convert a skill or alias into its canonical name."""

    normalized = normalize_skill(skill)
    return SKILL_LOOKUP.get(normalized, skill.strip())


def clean_skills(skills: list[str]) -> set[str]:
    """Normalize skills and remove duplicates."""

    return {
        canonicalize_skill(skill)
        for skill in skills
        if isinstance(skill, str) and skill.strip()
    }


@router.post("/analyze")
async def analyze_skill_gap(
    request: SkillGapRequest,
    recruiter_id: UUID = Depends(require_recruiter),
):
    """Analyze saved candidate/job skills or explicit lists for this recruiter."""

    if bool(request.candidate_id) != bool(request.job_id):
        raise HTTPException(
            status_code=422,
            detail="Candidate and job IDs must be supplied together.",
        )

    candidate_id = request.candidate_id
    job_id = request.job_id
    if candidate_id and job_id:
        with get_db_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                cur.execute(
                    "SELECT id FROM candidates WHERE id = %s AND user_id = %s",
                    (candidate_id, recruiter_id),
                )
                if cur.fetchone() is None:
                    raise HTTPException(status_code=404, detail="Candidate not found.")
                cur.execute(
                    "SELECT id FROM jobs WHERE id = %s AND user_id = %s",
                    (job_id, recruiter_id),
                )
                if cur.fetchone() is None:
                    raise HTTPException(status_code=404, detail="Job not found.")
                cur.execute(
                    """
                    SELECT s.canonical_name
                    FROM candidate_skills cs
                    JOIN skills s ON s.id = cs.skill_id
                    WHERE cs.candidate_id = %s
                    """,
                    (candidate_id,),
                )
                candidate_skills = clean_skills(
                    [row["canonical_name"] for row in cur.fetchall()]
                )
                cur.execute(
                    """
                    SELECT s.canonical_name, js.importance
                    FROM job_skills js
                    JOIN skills s ON s.id = js.skill_id
                    WHERE js.job_id = %s
                    """,
                    (job_id,),
                )
                job_skills = cur.fetchall()
                required_skills = clean_skills(
                    [row["canonical_name"] for row in job_skills]
                )
                critical_skills = clean_skills(
                    [
                        row["canonical_name"]
                        for row in job_skills
                        if row["importance"] == "REQUIRED"
                    ]
                )
    else:
        candidate_skills = clean_skills(request.candidate_skills)
        required_skills = clean_skills(request.required_skills)
        critical_skills = clean_skills(request.critical_skills)
        if not required_skills:
            raise HTTPException(
                status_code=422,
                detail="Provide saved candidate/job IDs or non-empty skill lists.",
            )

    matched_skills = candidate_skills.intersection(required_skills)
    missing_skills = required_skills - candidate_skills

    gap_details = []

    for skill in sorted(missing_skills, key=str.casefold):

        severity = (
            "high"
            if skill in critical_skills
            else "medium"
        )

        recommendation = LEARNING_RESOURCES.get(
            normalize_skill(skill),
            f"Find a beginner course and practical projects for {skill}",
        )

        gap_details.append({
            "skill": skill,
            "severity": severity,
            "recommended_resource": recommendation,
        })

    result = {
        "total_required_skills": len(required_skills),
        "matched_skills": sorted(
            matched_skills,
            key=str.casefold,
        ),
        "missing_skill_count": len(missing_skills),
        "skill_gaps": gap_details,
    }
    if candidate_id and job_id:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO skill_gap_history (
                        id, user_id, candidate_id, job_id, result
                    )
                    VALUES (%s, %s, %s, %s, %s::jsonb)
                    RETURNING id
                    """,
                    (
                        uuid4(),
                        recruiter_id,
                        candidate_id,
                        job_id,
                        json.dumps(result),
                    ),
                )
                result["analysis_id"] = str(cur.fetchone()[0])
            conn.commit()
    return result

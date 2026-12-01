
"""Hybrid resume-job skill matching API."""

import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from psycopg.rows import dict_row

from app.core.security import require_recruiter
from app.db.database import get_db_connection
from app.ml.embeddings import generate_embeddings
from app.ml.skill_catalog import SKILL_CATALOG

router = APIRouter()

# Minimum cosine similarity for semantic matching.
SIMILARITY_THRESHOLD = 0.65


class MatchingRequest(BaseModel):
    candidate_skills: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    candidate_id: UUID | None = None
    job_id: UUID | None = None


def normalize_skill(skill: str) -> str:
    """Normalize skill text for comparison."""
    return " ".join(skill.casefold().split())


def build_skill_lookup() -> dict[str, str]:
    """Map canonical skill names and aliases to canonical names."""

    lookup = {}

    for canonical_name, details in SKILL_CATALOG.items():
        lookup[normalize_skill(canonical_name)] = canonical_name

        for alias in details["aliases"]:
            lookup[normalize_skill(alias)] = canonical_name

    return lookup


SKILL_LOOKUP = build_skill_lookup()


def canonicalize_skill(skill: str) -> str:
    """Convert a known skill or alias to its canonical name."""

    normalized = normalize_skill(skill)
    return SKILL_LOOKUP.get(normalized, normalized)


def clean_skills(skills: list[str]) -> list[str]:
    """Remove empty and duplicate skills."""

    cleaned = []
    seen = set()

    for skill in skills:
        if not isinstance(skill, str) or not skill.strip():
            continue

        original = skill.strip()
        canonical = canonicalize_skill(original)

        if canonical not in seen:
            cleaned.append(original)
            seen.add(canonical)

    return cleaned


@router.post("/compare")
async def compare_skills(
    request: MatchingRequest,
    recruiter_id: UUID = Depends(require_recruiter),
):
    """Compare saved candidate/job skills, or explicit lists, for this recruiter."""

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
                    ORDER BY s.canonical_name
                    """,
                    (candidate_id,),
                )
                candidate_skills = [row["canonical_name"] for row in cur.fetchall()]
                cur.execute(
                    """
                    SELECT s.canonical_name
                    FROM job_skills js
                    JOIN skills s ON s.id = js.skill_id
                    WHERE js.job_id = %s AND js.importance = 'REQUIRED'
                    ORDER BY s.canonical_name
                    """,
                    (job_id,),
                )
                required_skills = [row["canonical_name"] for row in cur.fetchall()]
                if not required_skills:
                    cur.execute(
                        """
                        SELECT s.canonical_name
                        FROM job_skills js
                        JOIN skills s ON s.id = js.skill_id
                        WHERE js.job_id = %s
                        ORDER BY s.canonical_name
                        """,
                        (job_id,),
                    )
                    required_skills = [
                        row["canonical_name"] for row in cur.fetchall()
                    ]
    else:
        candidate_skills = clean_skills(request.candidate_skills)
        required_skills = clean_skills(request.required_skills)
        if not candidate_skills or not required_skills:
            raise HTTPException(
                status_code=422,
                detail="Provide saved candidate/job IDs or non-empty skill lists.",
            )

    if not required_skills:
        result = {
            "match_percentage": 0,
            "total_required_skills": 0,
            "matched_count": 0,
            "matched_skills": [],
            "missing_skills": [],
            "similarity_details": [],
        }
    elif not candidate_skills:
        result = {
            "match_percentage": 0,
            "total_required_skills": len(required_skills),
            "matched_count": 0,
            "matched_skills": [],
            "missing_skills": required_skills,
            "similarity_details": [
                {
                    "required_skill": skill,
                    "candidate_skill": None,
                    "similarity_score": 0,
                    "matched": False,
                    "match_type": None,
                }
                for skill in required_skills
            ],
        }
    else:
        all_skills = candidate_skills + required_skills
        embeddings = generate_embeddings(all_skills)
        candidate_count = len(candidate_skills)
        candidate_embeddings = embeddings[:candidate_count]
        required_embeddings = embeddings[candidate_count:]
        similarity_matrix = candidate_embeddings @ required_embeddings.T
        possible_matches = []

        for candidate_index, candidate_skill in enumerate(candidate_skills):
            for required_index, required_skill in enumerate(required_skills):
                candidate_canonical = canonicalize_skill(candidate_skill)
                required_canonical = canonicalize_skill(required_skill)
                similarity = float(similarity_matrix[candidate_index, required_index])

                if candidate_canonical == required_canonical:
                    is_exact = (
                        normalize_skill(candidate_skill)
                        == normalize_skill(required_skill)
                    )
                    possible_matches.append(
                        {
                            "candidate_index": candidate_index,
                            "required_index": required_index,
                            "score": 1.0,
                            "match_type": "EXACT" if is_exact else "ALIAS",
                            "priority": 2,
                        }
                    )
                elif similarity >= SIMILARITY_THRESHOLD:
                    possible_matches.append(
                        {
                            "candidate_index": candidate_index,
                            "required_index": required_index,
                            "score": similarity,
                            "match_type": "SEMANTIC",
                            "priority": 1,
                        }
                    )

        possible_matches.sort(
            key=lambda item: (item["priority"], item["score"]),
            reverse=True,
        )
        assigned_candidates = set()
        assigned_requirements = set()
        matched_pairs = {}
        for match in possible_matches:
            candidate_index = match["candidate_index"]
            required_index = match["required_index"]
            if (
                candidate_index in assigned_candidates
                or required_index in assigned_requirements
            ):
                continue
            assigned_candidates.add(candidate_index)
            assigned_requirements.add(required_index)
            matched_pairs[required_index] = match

        matched_skills = []
        missing_skills = []
        similarity_details = []
        for required_index, required_skill in enumerate(required_skills):
            match = matched_pairs.get(required_index)
            if match:
                candidate_skill = candidate_skills[match["candidate_index"]]
                matched_skills.append(required_skill)
                similarity_details.append(
                    {
                        "required_skill": required_skill,
                        "candidate_skill": candidate_skill,
                        "similarity_score": round(match["score"], 4),
                        "matched": True,
                        "match_type": match["match_type"],
                    }
                )
            else:
                missing_skills.append(required_skill)
                best_similarity = float(similarity_matrix[:, required_index].max())
                similarity_details.append(
                    {
                        "required_skill": required_skill,
                        "candidate_skill": None,
                        "similarity_score": round(best_similarity, 4),
                        "matched": False,
                        "match_type": None,
                    }
                )

        result = {
            "match_percentage": round(
                (len(matched_skills) / len(required_skills)) * 100,
                2,
            ),
            "total_required_skills": len(required_skills),
            "matched_count": len(matched_skills),
            "matched_skills": matched_skills,
            "missing_skills": missing_skills,
            "similarity_details": similarity_details,
        }

    if candidate_id and job_id:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO matching_history (
                        id, user_id, candidate_id, job_id, match_percentage, result
                    )
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb)
                    """,
                    (
                        uuid4(),
                        recruiter_id,
                        candidate_id,
                        job_id,
                        result["match_percentage"],
                        json.dumps(result),
                    ),
                )
            conn.commit()
    return result


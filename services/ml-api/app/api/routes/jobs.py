
"""Job description parsing, skill extraction, and PostgreSQL persistence."""

import logging
import re
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.security import require_recruiter
from app.db.database import get_db_connection
from app.ml.skill_catalog import SKILL_CATALOG

router = APIRouter()
logger = logging.getLogger(__name__)


class JobDescriptionRequest(BaseModel):
    """Request containing a job title and description."""

    title: str = Field(
        ...,
        min_length=2,
        max_length=200,
    )

    description: str = Field(
        ...,
        min_length=20,
        max_length=20000,
    )


def find_skill_matches(text: str) -> list[dict]:
    """Find canonical skills and their matching evidence."""

    matches = []
    normalized_text = text.lower()

    for skill, details in SKILL_CATALOG.items():
        right_boundary = r"(?![a-z0-9+#])" if skill in {"C", "C++"} else r"(?![a-z0-9])"

        for alias in details["aliases"]:

            pattern = (
                rf"(?<![a-z0-9])"
                rf"{re.escape(alias)}"
                f"{right_boundary}"
            )

            match = re.search(
                pattern,
                normalized_text,
                re.IGNORECASE,
            )

            if match:
                start = match.start()
                end = match.end()

                matches.append({
                    "skill": skill,
                    "category": details["category"],
                    "matched_text": text[start:end],
                })

                break

    return matches


def identify_skill_importance(
    text: str,
    skill: str,
) -> str:
    """Identify importance using the sentence containing the skill."""

    sentences = re.split(r"(?<=[.!?])\s+", text)

    aliases = SKILL_CATALOG.get(skill, {}).get("aliases", [])
    skill_patterns = [
        re.compile(
            rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9+#])",
            re.IGNORECASE,
        )
        for term in [skill, *aliases]
    ]

    preferred_terms = [
        "preferred",
        "nice to have",
        "good to have",
        "bonus",
        "optional",
        "desirable",
    ]

    for sentence in sentences:

        if any(pattern.search(sentence) for pattern in skill_patterns):

            sentence_lower = sentence.lower()

            if any(
                term in sentence_lower
                for term in preferred_terms
            ):
                return "PREFERRED"

    return "REQUIRED"


def get_skill_slug(skill: str) -> str:
    """Generate a readable and unique-compatible skill slug."""

    slug = re.sub(
        r"[^a-z0-9]+",
        "-",
        skill.lower(),
    ).strip("-")

    # Keep C and C++ distinct.
    if skill == "C++":
        return "cpp"

    return slug


def save_job_skills(cur, job_id, detected_skills):
    """Create missing skills and connect them to a job."""

    saved_count = 0

    for skill_result in detected_skills:

        skill = skill_result["name"]
        category = skill_result["category"]
        importance = skill_result["importance"]

        details = SKILL_CATALOG[skill]

        aliases = details["aliases"]
        slug = get_skill_slug(skill)

        # Find an existing skill or create it.
        cur.execute(
            """
            INSERT INTO skills (
                id,
                canonical_name,
                slug,
                category,
                aliases,
                is_verified,
                created_at
            )
            VALUES (%s, %s, %s, %s, %s, TRUE, %s)

            ON CONFLICT (canonical_name)
            DO UPDATE SET
                canonical_name = EXCLUDED.canonical_name

            RETURNING id
            """,
            (
                uuid4(),
                skill,
                slug,
                category,
                aliases,
                datetime.now(timezone.utc),
            ),
        )

        skill_id = cur.fetchone()[0]

        # Connect the skill to the job.
        cur.execute(
            """
            INSERT INTO job_skills (
                id,
                job_id,
                skill_id,
                importance,
                weight
            )
            VALUES (
                %s,
                %s,
                %s,
                %s::"SkillImportance",
                1.0
            )
            ON CONFLICT (job_id, skill_id)
            DO NOTHING
            RETURNING id
            """,
            (
                uuid4(),
                job_id,
                skill_id,
                importance,
            ),
        )

        if cur.fetchone() is not None:
            saved_count += 1

    return saved_count


@router.post("/parse")
async def parse_job_description(
    request: JobDescriptionRequest,
    recruiter_id: UUID = Depends(require_recruiter),
):
    """
    Extract skills from a job description
    and save the job and skills to PostgreSQL.
    """

    title = request.title.strip()
    description = request.description.strip()

    if not title:
        raise HTTPException(
            status_code=400,
            detail="Job title cannot be empty.",
        )

    if not description:
        raise HTTPException(
            status_code=400,
            detail="Job description cannot be empty.",
        )

    # Extract skills using the existing skill catalog.
    matches = find_skill_matches(description)

    required_skills = []
    preferred_skills = []

    for match in matches:

        importance = identify_skill_importance(
            description,
            match["skill"],
        )

        skill_result = {
            "name": match["skill"],
            "category": match["category"],
            "matched_text": match["matched_text"],
            "importance": importance,
        }

        if importance == "PREFERRED":
            preferred_skills.append(skill_result)
        else:
            required_skills.append(skill_result)

    detected_skills = (
        required_skills + preferred_skills
    )

    job_id = uuid4()
    now = datetime.now(timezone.utc)

    try:

        with get_db_connection() as conn:

            with conn.cursor() as cur:

                # Verify that the recruiter exists.
                cur.execute(
                    """
                    SELECT id
                    FROM users
                    WHERE id = %s
                    """,
                    (recruiter_id,),
                )

                if cur.fetchone() is None:
                    raise HTTPException(
                        status_code=500,
                        detail="Recruiter account was not found.",
                    )

                # Insert the job.
                cur.execute(
                    """
                    INSERT INTO jobs (
                        id,
                        user_id,
                        title,
                        raw_description,
                        created_at,
                        updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        job_id,
                        recruiter_id,
                        title,
                        description,
                        now,
                        now,
                    ),
                )

                saved_job = cur.fetchone()

                # Insert skills and job-skill relationships.
                saved_skill_count = save_job_skills(
                    cur,
                    job_id,
                    detected_skills,
                )

            # Commit job and skills together.
            conn.commit()

    except HTTPException:
        raise

    except Exception as exc:

        logger.exception(
            "Failed to save job description and skills"
        )

        raise HTTPException(
            status_code=500,
            detail="Could not save the job and its skills to PostgreSQL.",
        ) from exc

    return {
        "message": "Job parsed and saved successfully.",
        "job_id": str(saved_job[0]),
        "title": title,
        "character_count": len(description),
        "total_detected_skills": len(detected_skills),
        "required_skills": required_skills,
        "preferred_skills": preferred_skills,
        "saved_skill_count": saved_skill_count,
        "database_status": "saved",
    }

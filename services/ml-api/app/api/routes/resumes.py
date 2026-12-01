
"""Resume upload, parsing, and PostgreSQL persistence."""

import logging
import json
import re
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from uuid import UUID, uuid4

import pymupdf
from docx import Document
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.core.security import require_recruiter
from app.db.database import get_db_connection

router = APIRouter()
logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 10 * 1024 * 1024

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"

SKILL_CATEGORIES = {
    "Programming": [
        "Python", "Java", "C++", "C", "JavaScript", "TypeScript"
    ],
    "Web Development": [
        "React", "Next.js", "Node.js", "Express.js",
        "FastAPI", "Django", "HTML", "CSS", "REST API"
    ],
    "Database": [
        "MongoDB", "MySQL", "PostgreSQL", "SQL"
    ],
    "AI/ML": [
        "TensorFlow", "PyTorch", "Scikit-Learn", "Pandas",
        "NumPy", "OpenCV", "Machine Learning", "Deep Learning",
        "NLP", "LangChain", "RAG"
    ],
    "Tools": [
        "Git", "GitHub", "AWS", "Docker"
    ],
}

SKILL_KEYWORDS = [
    skill
    for skills in SKILL_CATEGORIES.values()
    for skill in skills
]


def extract_skills(text: str) -> list[str]:
    """Identify skills mentioned in resume text."""

    detected_skills = []

    for skill in SKILL_KEYWORDS:
        right_boundary = r"(?![A-Za-z0-9+#])" if skill in {"C", "C++"} else r"(?!\w)"
        pattern = rf"(?<!\w){re.escape(skill)}{right_boundary}"

        if re.search(pattern, text, re.IGNORECASE):
            detected_skills.append(skill)

    return detected_skills


def get_skill_category(skill: str) -> str:
    """Return the category assigned to a skill."""

    for category, skills in SKILL_CATEGORIES.items():
        if skill in skills:
            return category

    return "Other"


def get_skill_slug(skill: str) -> str:
    """Generate a unique-readable slug for a skill."""

    slug = re.sub(
        r"[^a-z0-9]+",
        "-",
        skill.lower()
    ).strip("-")

    # Keep different skills such as C and C++ distinct.
    if skill == "C++":
        return "cpp"

    return slug


def extract_candidate_profile(text: str) -> dict:
    """Extract basic contact, experience, and education details when present."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    email_match = re.search(
        r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",
        text,
        re.IGNORECASE,
    )
    phone_match = re.search(
        r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)",
        text,
    )
    excluded_headings = {
        "resume",
        "curriculum vitae",
        "professional summary",
        "summary",
        "experience",
        "education",
        "skills",
    }
    full_name = next(
        (
            line
            for line in lines[:12]
            if 2 <= len(line) <= 80
            and not any(char.isdigit() for char in line)
            and line.casefold().strip(":") not in excluded_headings
            and len(line.split()) <= 6
        ),
        None,
    )
    experience_match = re.search(
        r"\b(\d{1,2}(?:\.\d+)?)\+?\s*(?:years?|yrs?)"
        r"(?:\s+of\s+(?:(?:professional\s+)?(?:work\s+)?experience))?\b",
        text,
        re.IGNORECASE,
    )
    education_terms = (
        "Ph.D.",
        "PhD",
        "Doctorate",
        "Master's",
        "Master of",
        "M.S.",
        "M.Sc.",
        "MBA",
        "Bachelor's",
        "Bachelor of",
        "B.S.",
        "B.Sc.",
        "Associate's",
        "Diploma",
    )
    education = next(
        (
            re.sub(r"^\s*education\s*:\s*", "", line, flags=re.IGNORECASE)[:200]
            for line in lines
            if any(term.casefold() in line.casefold() for term in education_terms)
        ),
        None,
    )
    return {
        "full_name": full_name,
        "email": email_match.group(0) if email_match else None,
        "phone": phone_match.group(0).strip() if phone_match else None,
        "total_experience_years": (
            float(experience_match.group(1)) if experience_match else None
        ),
        "highest_education": education,
        "parsed_sections": {
            "contact": {
                "email": email_match.group(0) if email_match else None,
                "phone": phone_match.group(0).strip() if phone_match else None,
            },
            "experience": experience_match.group(0) if experience_match else None,
            "education": education,
        },
    }


def save_candidate_skills(cur, candidate_id, detected_skills):
    """Create missing skills and link them to a candidate."""

    saved_count = 0

    for skill in detected_skills:

        category = get_skill_category(skill)
        slug = get_skill_slug(skill)

        # Find an existing skill by its canonical name.
        cur.execute(
            """
            SELECT id
            FROM skills
            WHERE canonical_name = %s
            """,
            (skill,),
        )

        existing_skill = cur.fetchone()

        if existing_skill:
            skill_id = existing_skill[0]

        else:
            skill_id = uuid4()

            cur.execute(
                """
                INSERT INTO skills (
                    id,
                    canonical_name,
                    slug,
                    category,
                    is_verified,
                    created_at
                )
                VALUES (%s, %s, %s, %s, TRUE, %s)
                RETURNING id
                """,
                (
                    skill_id,
                    skill,
                    slug,
                    category,
                    datetime.now(timezone.utc),
                ),
            )

            skill_id = cur.fetchone()[0]

        # Connect skill to candidate.
        cur.execute(
            """
            INSERT INTO candidate_skills (
                id,
                candidate_id,
                skill_id,
                extraction_source,
                confidence
            )
            VALUES (
                %s,
                %s,
                %s,
                'EXACT_LEXICON'::"ExtractionSource",
                1.0
            )
            ON CONFLICT (candidate_id, skill_id)
            DO NOTHING
            RETURNING id
            """,
            (
                uuid4(),
                candidate_id,
                skill_id,
            ),
        )

        if cur.fetchone() is not None:
            saved_count += 1

    return saved_count


@router.post("/parse")
async def parse_resume(
    file: UploadFile = File(...),
    recruiter_id: UUID = Depends(require_recruiter),
):
    """Parse a resume, store its file, and save candidate skills."""

    filename = Path(file.filename or "resume").name
    extension = Path(filename).suffix.lower()

    # Validate file extension.
    if extension not in {".pdf", ".docx"}:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are allowed.",
        )

    # Read uploaded file.
    content = await file.read(MAX_FILE_SIZE + 1)

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="File is too large. Maximum size is 10 MB.",
        )

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty.",
        )

    # Extract resume text.
    try:
        if extension == ".pdf":

            with pymupdf.open(
                stream=content,
                filetype="pdf"
            ) as pdf:

                extracted_text = "\n".join(
                    page.get_text()
                    for page in pdf
                )

                page_count = len(pdf)

        else:

            document = Document(BytesIO(content))

            extracted_text = "\n".join(
                paragraph.text
                for paragraph in document.paragraphs
            )

            page_count = None

    except Exception as exc:
        logger.exception("Resume document parsing failed")

        raise HTTPException(
            status_code=400,
            detail="Could not read the uploaded document.",
        ) from exc

    if not extracted_text.strip():
        raise HTTPException(
            status_code=422,
            detail="No readable text found in the resume.",
        )

    # Extract skills and calculate file hash.
    detected_skills = extract_skills(extracted_text)
    profile = extract_candidate_profile(extracted_text)
    profile["parsed_sections"]["skills"] = detected_skills

    file_hash = sha256(content).hexdigest()

    candidate_id = uuid4()

    stored_filename = f"{candidate_id}{extension}"

    UPLOAD_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    storage_path = UPLOAD_DIR / stored_filename

    file_saved = False

    try:

        with get_db_connection() as conn:

            with conn.cursor() as cur:

                # Verify recruiter exists.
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
                        detail=                        "Recruiter account was not found.",
                    )

                # Check duplicate resume.
                cur.execute(
                    """
                    SELECT id
                    FROM candidates
                    WHERE user_id = %s
                    AND file_hash = %s
                    """,
                    (
                        recruiter_id,
                        file_hash,
                    ),
                )

                if cur.fetchone() is not None:
                    raise HTTPException(
                        status_code=409,
                        detail="This resume has already been uploaded.",
                    )

                # Store original file.
                storage_path.write_bytes(content)
                file_saved = True

                now = datetime.now(timezone.utc)

                # Insert candidate.
                cur.execute(
                    """
                    INSERT INTO candidates (
                        id,
                        user_id,
                        full_name,
                        email,
                        phone,
                        file_name,
                        file_type,
                        file_path,
                        file_hash,
                        raw_text,
                        parsed_sections,
                        total_experience_years,
                        highest_education,
                        parse_status,
                        created_at,
                        updated_at
                    )
                    VALUES (
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s::"ResumeFileType",
                        %s,
                        %s,
                        %s,
                        %s::jsonb,
                        %s,
                        %s,
                        %s::"ParseStatus",
                        %s,
                        %s
                    )
                    RETURNING id
                    """,
                    (
                        candidate_id,
                        recruiter_id,
                        profile["full_name"],
                        profile["email"],
                        profile["phone"],
                        filename,
                        extension.lstrip(".").upper(),
                        str(storage_path.resolve()),
                        file_hash,
                        extracted_text,
                        json.dumps(profile["parsed_sections"]),
                        profile["total_experience_years"],
                        profile["highest_education"],
                        "COMPLETED",
                        now,
                        now,
                    ),
                )

                saved_candidate = cur.fetchone()

                # Insert skills and candidate-skill relationships.
                saved_skill_count = save_candidate_skills(
                    cur,
                    candidate_id,
                    detected_skills,
                )

            # Commit candidate and skills together.
            conn.commit()

    except HTTPException:
        if file_saved and storage_path.exists():
            storage_path.unlink()

        raise

    except Exception as exc:

        logger.exception(
            "Failed to save candidate resume and skills"
        )

        if file_saved and storage_path.exists():
            storage_path.unlink()

        raise HTTPException(
            status_code=500,
            detail="Could not save the resume and its skills to PostgreSQL.",
        ) from exc

    return {
        "message": "Resume parsed and saved successfully.",
        "candidate_id": str(saved_candidate[0]),
        "filename": filename,
        "file_type": extension,
        "full_name": profile["full_name"],
        "email": profile["email"],
        "phone": profile["phone"],
        "total_experience_years": profile["total_experience_years"],
        "highest_education": profile["highest_education"],
        "page_count": page_count,
        "character_count": len(extracted_text),
        "extracted_text": extracted_text,
        "detected_skills": detected_skills,
        "saved_skill_count": saved_skill_count,
        "database_status": "saved",
    }


"""FastAPI application entrypoint for the AI Recruitment & Skill Gap ML service."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.health import router as health_router
from app.api.routes.resumes import router as resumes_router
from app.api.routes.jobs import router as jobs_router
from app.api.routes.matching import router as matching_router
from app.api.routes.skill_gap import router as skill_gap_router
from app.api.routes.resources import router as resources_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="AI/ML microservice for resume parsing, skill extraction, semantic matching, and skill gap analysis.",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Request-Id",
            "X-Internal-Service-Secret",
            "X-Recruiter-ID",
        ],
    )

    # Health endpoints
    application.include_router(health_router)
    application.include_router(health_router, prefix="/api/v1")

    # Resume upload and parsing endpoint
    application.include_router(
        resumes_router,
        prefix="/api/v1/resumes",
        tags=["Resumes"],
    )

    # Job description parsing endpoint
    application.include_router(
        jobs_router,
        prefix="/api/v1/jobs",
        tags=["Jobs"],
    )

    # Candidate-job skill matching endpoint
    application.include_router(
        matching_router,
        prefix="/api/v1/matching",
        tags=["Matching"],
    )

    # Skill gap analysis endpoint
    application.include_router(
        skill_gap_router,
        prefix="/api/v1/skill-gap",
        tags=["Skill Gap Analysis"],
    )

    application.include_router(
        resources_router,
        prefix="/api/v1",
    )

    return application


app = create_app()

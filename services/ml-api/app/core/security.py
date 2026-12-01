"""Authentication for requests forwarded by the trusted Next.js backend."""

import secrets
from typing import Annotated
from uuid import UUID

from fastapi import Header, HTTPException, status

from app.core.config import get_settings


async def require_recruiter(
    internal_secret: Annotated[str | None, Header(alias="X-Internal-Service-Secret")] = None,
    recruiter_id: Annotated[str | None, Header(alias="X-Recruiter-ID")] = None,
) -> UUID:
    """Validate the BFF secret and recruiter identity before data access."""
    expected_secret = get_settings().internal_service_secret
    if not expected_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal API authentication is not configured.",
        )

    if not internal_secret or not secrets.compare_digest(
        internal_secret, expected_secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    try:
        return UUID(recruiter_id or "")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A valid recruiter identity is required.",
        ) from exc


"""PostgreSQL database connection for the FastAPI service."""

from contextlib import contextmanager
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import psycopg

from app.core.config import get_settings


def get_database_url() -> str:
    """Return the PostgreSQL URL without Prisma-specific parameters."""
    database_url = get_settings().database_url

    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured.")

    parts = urlsplit(database_url)

    filtered_query = [
        (key, value)
        for key, value in parse_qsl(parts.query, keep_blank_values=True)
        if key != "schema"
    ]

    return urlunsplit(
        (
            parts.scheme,
            parts.netloc,
            parts.path,
            urlencode(filtered_query),
            parts.fragment,
        )
    )


@contextmanager
def get_db_connection():
    """Provide a PostgreSQL connection and close it automatically."""
    connection = psycopg.connect(
        get_database_url(),
        connect_timeout=5,
    )

    try:
        yield connection
    finally:
        connection.close()

"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for the FastAPI ML service."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = Field(default="AI Recruitment & Skill Gap ML API")
    app_version: str = Field(default="0.1.0")
    app_env: str = Field(default="development")
    cors_origins: str = Field(default="http://localhost:3000,http://127.0.0.1:3000")
    database_url: str | None = Field(default=None)
    internal_service_secret: str | None = Field(default=None)
    default_recruiter_user_id: str | None = Field(default=None)

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()

"""Konfigurasi aplikasi dari variabel lingkungan / file .env."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./sipantau.db"
    # Wajib diisi; tanpa default agar tidak ada rahasia bawaan yang terbawa ke produksi.
    jwt_secret: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    cors_origins: list[str] = ["http://localhost:5173"]
    first_admin_username: str = "admin"
    first_admin_password: str | None = None
    first_analis_username: str = "analis"
    first_analis_password: str | None = None
    first_viewer_username: str = "viewer"
    first_viewer_password: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]

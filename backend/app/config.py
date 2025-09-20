from functools import lru_cache
from pydantic import BaseSettings


class Settings(BaseSettings):
    app_name: str = "WritersBlock API"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/writersblock"
    auth_token_ttl_hours: int = 24
    prompt_data_path: str = "backend/app/data/prompts"
    supabase_jwks_url: str | None = None
    supabase_jwt_audience: str | None = None
    supabase_jwt_issuer: str | None = None
    supabase_default_language: str = "en"
    ai_service_url: str | None = None
    ai_service_api_key: str | None = None
    ai_service_timeout_seconds: float = 10.0


@lru_cache()
def get_settings() -> Settings:
    return Settings()

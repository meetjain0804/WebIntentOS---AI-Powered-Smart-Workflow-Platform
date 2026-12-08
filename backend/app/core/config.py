from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / '.env', extra='ignore')
    database_url: str
    jwt_secret_key: SecretStr = Field(min_length=32)
    jwt_algorithm: Literal['HS256', 'HS384', 'HS512'] = 'HS256'
    access_token_expire_minutes: int = Field(default=30, ge=1, le=1440)
    cors_origins: list[str] = []
    storage_dir: Path = BACKEND_DIR / 'storage'
    seed_admin_email: str | None = None
    seed_admin_password: SecretStr | None = None
    seed_manager_name: str | None = None
    seed_manager_email: str | None = None
    seed_manager_password: SecretStr | None = None
    llm_provider: str = 'openai'
    llm_api_key: SecretStr | None = None
    llm_model: str = 'gpt-4.1-mini'
    llm_base_url: str = 'https://api.openai.com/v1'
    llm_timeout_seconds: float = Field(default=30, ge=1, le=120)
    llm_max_retries: int = Field(default=2, ge=0, le=5)

    @field_validator('llm_base_url')
    @classmethod
    def valid_llm_url(cls, value):
        parsed = urlsplit(value)
        if (parsed.scheme not in {'http', 'https'} or not parsed.hostname
                or parsed.username or parsed.password or parsed.query or parsed.fragment):
            raise ValueError('LLM_BASE_URL must be an HTTP(S) URL without credentials, query, or fragment')
        return value

    @field_validator('jwt_secret_key')
    @classmethod
    def secret_not_blank(cls, value):
        if len(value.get_secret_value().strip()) < 32:
            raise ValueError('JWT_SECRET_KEY must contain at least 32 non-blank characters')
        return value

    @field_validator('storage_dir')
    @classmethod
    def resolve_storage(cls, value):
        return value if value.is_absolute() else BACKEND_DIR / value


@lru_cache
def get_settings() -> Settings:
    return Settings()

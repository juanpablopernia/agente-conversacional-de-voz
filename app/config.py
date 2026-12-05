from __future__ import annotations

from functools import lru_cache
from typing import List, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Voz Open"
    app_env: str = "local"
    app_debug: bool = True
    openai_api_key: Optional[str] = None
    openai_realtime_model: str = "gpt-realtime-mini-2025-12-15"
    openai_realtime_voice: str = "alloy"
    allowed_widget_origins: str = ""
    session_rate_limit_per_minute: int = 20
    
    # SMTP Email
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: str = "Luna Open24 <leads@open24.business>"
    lead_notify_email: Optional[str] = None

    @property
    def widget_origin_list(self) -> List[str]:
        import re
        return [origin.strip().rstrip("/") for origin in re.split(r'[,;]', self.allowed_widget_origins) if origin.strip()]

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()

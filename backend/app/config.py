from __future__ import annotations

from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Server-side configuration for ML-MCP HUB.

    Google Gemini is the primary AI provider via GEMINI_API_KEY.
    OpenAI and Ollama remain strictly optional.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "ML-MCP HUB"
    app_version: str = "1.0.0"

    # Primary AI Provider
    gemini_api_key: str | None = Field(default=None, alias="GEMINI_API_KEY")
    gemini_model: str = "gemini-4-hydrogen"
    gemini_fast_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-2"

    # Optional AI Providers
    openai_api_key: str | None = Field(default=None, alias="OPENAI_API_KEY")
    openai_model: str = "gpt-4.1-mini"
    ollama_base_url: str = Field(default="http://127.0.0.1:11434", alias="OLLAMA_BASE_URL")
    ollama_model: str = "llama3.1:8b"

    # Storage & Sandbox Boundaries
    mcp_sandbox_root: str = Field(default="./sandbox_workspace", alias="MCP_SANDBOX_ROOT")
    chroma_db_dir: str = Field(default="./knowledge_base/chroma_db", alias="CHROMA_DB_DIR")
    logs_dir: str = Field(default="./logs", alias="LOGS_DIR")
    sqlite_db_path: str = Field(default="./logs/ml_mcp_hub.sqlite3", alias="SQLITE_DB_PATH")

    # Security Defaults
    automation_kill_switch: bool = True

    @property
    def sandbox_path(self) -> Path:
        return Path(self.mcp_sandbox_root).expanduser().resolve()

    @property
    def sandbox_root(self) -> Path:
        return self.sandbox_path

    @property
    def chroma_path(self) -> Path:
        return Path(self.chroma_db_dir).expanduser().resolve()

    @property
    def logs_path(self) -> Path:
        return Path(self.logs_dir).expanduser().resolve()

    @property
    def models_dir(self) -> Path:
        return Path("./storage/models").expanduser().resolve()

    @property
    def gemini_configured(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        return bool(key and key != "MY_GEMINI_API_KEY")

    @property
    def openai_configured(self) -> bool:
        key = (self.openai_api_key or "").strip()
        return bool(key and len(key) > 10 and not key.startswith("MY_"))

    def ensure_directories(self) -> Path:
        """Automatically initialize MCP_SANDBOX_ROOT and internal storage folders."""
        sandbox = self.sandbox_path
        sandbox.mkdir(parents=True, exist_ok=True)
        self.chroma_path.mkdir(parents=True, exist_ok=True)
        self.logs_path.mkdir(parents=True, exist_ok=True)
        self.models_dir.mkdir(parents=True, exist_ok=True)

        welcome_file = sandbox / "welcome.md"
        if not welcome_file.exists():
            welcome_file.write_text(
                "# ML-MCP HUB Sandbox Workspace\n\n"
                "All file_read, file_write, directory_listing, and file_search MCP tools\n"
                "are strictly confined to this initialized MCP_SANDBOX_ROOT directory.\n",
                encoding="utf-8",
            )
        return sandbox


settings = Settings()

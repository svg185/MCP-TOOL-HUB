from __future__ import annotations

import re
import time
from typing import Any
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel

from app.config import settings

ALLOWED_GEMINI_MODELS = {"gemini-4-hydrogen", "gemini-3.5-flash-lite"}
_LOOPBACK_HOSTS = {"localhost", "127.0.0.1"}


class ProviderStatus(BaseModel):
    primary_provider: str = "gemini"
    gemini_configured: bool
    gemini_connected: bool
    gemini_model: str
    embedding_model: str
    embedding_dimensions: int | None = None
    openai_optional: bool = True
    openai_configured: bool
    ollama_optional: bool = True
    ollama_reachable: bool = False
    ollama_base_url: str
    latency_ms: float
    message: str


def is_safe_local_ollama_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
        return parsed.scheme in {"http", "https"} and (parsed.hostname or "").lower() in _LOOPBACK_HOSTS
    except Exception:
        return False


class AIProviderManager:
    """Server-side LLM and embedding manager.

    - Primary: Google Gemini via google-genai SDK and GEMINI_API_KEY.
    - Optional: OpenAI (loaded lazily only if OPENAI_API_KEY is present and selected).
    - Optional: Local Ollama (loopback HTTP check; never required at startup).
    """

    def __init__(self) -> None:
        self._gemini_client: Any = None
        self.active_provider: str = "gemini"
        self.active_model: str = settings.gemini_model
        self.thinking_level: str = "low"
        self.ollama_base_url: str = settings.ollama_base_url.rstrip("/")
        self.ollama_model: str = settings.ollama_model
        self.openai_model: str = settings.openai_model

    def _get_gemini_client(self) -> Any:
        if not settings.gemini_configured:
            raise RuntimeError(
                "GEMINI_API_KEY is not configured in the server environment."
            )
        if self._gemini_client is None:
            from google import genai  # Lazy import keeps startup resilient

            self._gemini_client = genai.Client(api_key=settings.gemini_api_key)
        return self._gemini_client

    async def generate_text(
        self,
        prompt: str,
        system_instruction: str | None = None,
        provider: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        selected_provider = provider or self.active_provider

        if selected_provider == "openai":
            return await self._generate_openai(prompt, system_instruction, model)
        if selected_provider == "ollama":
            return await self._generate_ollama(prompt, system_instruction, model)
        return await self._generate_gemini(prompt, system_instruction, model)

    async def _generate_gemini(
        self,
        prompt: str,
        system_instruction: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        target_model = model if model in ALLOWED_GEMINI_MODELS else settings.gemini_model
        client = self._get_gemini_client()

        config: dict[str, Any] = {}
        if system_instruction:
            config["system_instruction"] = system_instruction

        response = client.models.generate_content(
            model=target_model,
            contents=prompt,
            config=config or None,
        )
        text = (getattr(response, "text", None) or "").strip()
        if not text:
            raise RuntimeError("Google Gemini returned an empty response.")
        return {"text": text, "model_used": target_model, "provider_used": "gemini"}

    async def _generate_openai(
        self,
        prompt: str,
        system_instruction: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        if not settings.openai_configured:
            raise RuntimeError(
                "OpenAI is optional and OPENAI_API_KEY is not configured. Use Google Gemini instead."
            )
        target_model = model or self.openai_model
        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json={"model": target_model, "messages": messages},
            )
            payload = res.json()
            if res.status_code >= 400:
                msg = payload.get("error", {}).get("message", f"HTTP {res.status_code}")
                raise RuntimeError(f"OpenAI error: {msg}")
            text = payload["choices"][0]["message"]["content"].strip()
            return {"text": text, "model_used": target_model, "provider_used": "openai"}

    async def _generate_ollama(
        self,
        prompt: str,
        system_instruction: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        if not is_safe_local_ollama_url(self.ollama_base_url):
            raise RuntimeError("Ollama URL must point to localhost or 127.0.0.1.")
        target_model = model or self.ollama_model
        full_prompt = f"{system_instruction}\n\n{prompt}" if system_instruction else prompt

        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                f"{self.ollama_base_url}/api/generate",
                json={"model": target_model, "prompt": full_prompt, "stream": False},
            )
            res.raise_for_status()
            text = (res.json().get("response") or "").strip()
            if not text:
                raise RuntimeError("Local Ollama returned an empty response.")
            return {"text": text, "model_used": target_model, "provider_used": "ollama"}

    async def probe_ollama(self) -> dict[str, Any]:
        if not is_safe_local_ollama_url(self.ollama_base_url):
            return {
                "reachable": False,
                "models": [],
                "message": "Ollama URL must point to localhost or 127.0.0.1.",
            }
        try:
            async with httpx.AsyncClient(timeout=1.2) as client:
                res = await client.get(f"{self.ollama_base_url}/api/tags")
                res.raise_for_status()
                models = [m.get("name") for m in res.json().get("models", []) if m.get("name")]
                return {
                    "reachable": True,
                    "models": models,
                    "message": f"Local Ollama reachable ({len(models)} models).",
                }
        except Exception:
            return {
                "reachable": False,
                "models": [],
                "message": "Local Ollama is offline (optional — Gemini remains primary).",
            }

    async def verify_gemini_connection(self) -> ProviderStatus:
        started = time.perf_counter()
        ollama_probe = await self.probe_ollama()

        if not settings.gemini_configured:
            return ProviderStatus(
                gemini_configured=False,
                gemini_connected=False,
                gemini_model=settings.gemini_model,
                embedding_model=settings.gemini_embedding_model,
                openai_configured=settings.openai_configured,
                ollama_reachable=bool(ollama_probe["reachable"]),
                ollama_base_url=self.ollama_base_url,
                latency_ms=round((time.perf_counter() - started) * 1000, 1),
                message="GEMINI_API_KEY is not set in the server environment.",
            )

        try:
            client = self._get_gemini_client()
            emb_res = client.models.embed_content(
                model=settings.gemini_embedding_model,
                contents=["ML-MCP HUB Gemini backend probe"],
            )
            dims = len(emb_res.embeddings[0].values)
            return ProviderStatus(
                gemini_configured=True,
                gemini_connected=True,
                gemini_model=settings.gemini_model,
                embedding_model=settings.gemini_embedding_model,
                embedding_dimensions=dims,
                openai_configured=settings.openai_configured,
                ollama_reachable=bool(ollama_probe["reachable"]),
                ollama_base_url=self.ollama_base_url,
                latency_ms=round((time.perf_counter() - started) * 1000, 1),
                message=f"Connected to Google Gemini ({settings.gemini_embedding_model}: {dims} dims).",
            )
        except Exception as exc:
            safe_err = re.sub(r"AIza[0-9A-Za-z_-]+", "[REDACTED]", str(exc))
            return ProviderStatus(
                gemini_configured=True,
                gemini_connected=False,
                gemini_model=settings.gemini_model,
                embedding_model=settings.gemini_embedding_model,
                openai_configured=settings.openai_configured,
                ollama_reachable=bool(ollama_probe["reachable"]),
                ollama_base_url=self.ollama_base_url,
                latency_ms=round((time.perf_counter() - started) * 1000, 1),
                message=f"Gemini probe failed: {safe_err}",
            )


provider_manager = AIProviderManager()

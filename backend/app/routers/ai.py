from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.ai_providers.provider_manager import is_safe_local_ollama_url, provider_manager
from app.config import settings

router = APIRouter(prefix="/api/ai", tags=["AI Providers"])


class AiConfigUpdate(BaseModel):
    active_provider: str | None = None
    active_model: str | None = None
    thinking_level: str | None = None
    ollama_base_url: str | None = None
    ollama_model: str | None = None
    openai_model: str | None = None


class GenerateRequest(BaseModel):
    prompt: str
    system_instruction: str | None = None
    provider: str | None = None
    model: str | None = None


@router.get("/config")
async def get_ai_config():
    return {
        "active_provider": provider_manager.active_provider,
        "active_model": provider_manager.active_model,
        "thinking_level": provider_manager.thinking_level,
        "ollama_base_url": provider_manager.ollama_base_url,
        "ollama_model": provider_manager.ollama_model,
        "openai_model": provider_manager.openai_model,
        "gemini_configured": settings.gemini_configured,
        "openai_configured": settings.openai_configured,
        "ollama_optional": True,
        "sandbox_root": str(settings.sandbox_path),
    }


@router.post("/config")
async def update_ai_config(payload: AiConfigUpdate):
    if payload.active_provider in {"gemini", "ollama", "openai"}:
        provider_manager.active_provider = payload.active_provider
    if payload.active_model:
        provider_manager.active_model = payload.active_model.strip()
    if payload.thinking_level in {"low", "medium", "high"}:
        provider_manager.thinking_level = payload.thinking_level
    if payload.ollama_base_url and is_safe_local_ollama_url(payload.ollama_base_url):
        provider_manager.ollama_base_url = payload.ollama_base_url.rstrip("/")
    if payload.ollama_model:
        provider_manager.ollama_model = payload.ollama_model.strip()
    if payload.openai_model:
        provider_manager.openai_model = payload.openai_model.strip()
    return await get_ai_config()


@router.get("/verify")
async def verify_providers():
    return await provider_manager.verify_gemini_connection()


@router.post("/ollama/status")
async def check_ollama():
    return await provider_manager.probe_ollama()


@router.post("/generate")
async def generate_text(req: GenerateRequest):
    if not req.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")
    try:
        return await provider_manager.generate_text(
            prompt=req.prompt.strip(),
            system_instruction=req.system_instruction,
            provider=req.provider,
            model=req.model,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

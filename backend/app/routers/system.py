from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from app.config import settings
from app.mcp_server.executor import tool_executor
from app.mcp_server.tools.system.system_tools import (
    handle_cpu_usage,
    handle_disk_usage,
    handle_memory_usage,
    handle_system_info,
)

router = APIRouter(prefix="/api", tags=["System & Security"])


class KillSwitchRequest(BaseModel):
    enabled: bool


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "primary_ai_provider": "gemini",
        "gemini_configured": settings.gemini_configured,
        "openai_optional": True,
        "openai_configured": settings.openai_configured,
        "ollama_optional": True,
        "sandbox_root": str(settings.sandbox_path),
    }


@router.get("/system/metrics")
async def system_metrics():
    info = await handle_system_info({"include_network": True})
    cpu = await handle_cpu_usage({"per_core": True})
    mem = await handle_memory_usage({})
    disk = await handle_disk_usage({})
    return {"system": info, "cpu": cpu, "memory": mem, "disk": disk}


@router.post("/security/kill-switch")
async def set_kill_switch(req: KillSwitchRequest):
    tool_executor.automation_kill_switch = req.enabled
    return {"automation_kill_switch": tool_executor.automation_kill_switch}

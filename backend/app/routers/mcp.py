from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from app.mcp_server.executor import tool_executor
from app.mcp_server.registry import tool_registry

router = APIRouter(prefix="/api", tags=["MCP Server"])


class JsonRpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: int | str = 1
    method: str
    params: dict[str, Any] = {}


@router.get("/tools")
async def list_tools():
    return {
        "tools": [
            {
                "name": t.name,
                "category": t.category,
                "description": t.description,
                "permission": t.permission.value,
                "input_schema": t.input_schema,
            }
            for t in tool_registry.list_tools()
        ],
        "automation_kill_switch": tool_executor.automation_kill_switch,
    }


@router.post("/mcp")
async def mcp_jsonrpc(req: JsonRpcRequest):
    if req.method == "tools/list":
        tools = [
            {"name": t.name, "description": t.description, "inputSchema": t.input_schema}
            for t in tool_registry.list_tools()
        ]
        return {"jsonrpc": "2.0", "id": req.id, "result": {"tools": tools}}

    if req.method == "tools/call":
        name = str(req.params.get("name") or "")
        arguments = req.params.get("arguments") or {}
        explicit = bool(req.params.get("explicitApproval", False))
        res = await tool_executor.execute(name, arguments, explicit_approval=explicit)
        return {"jsonrpc": "2.0", "id": req.id, "result": res}

    return {
        "jsonrpc": "2.0",
        "id": req.id,
        "error": {"code": -32601, "message": f"Unsupported MCP method: {req.method}"},
    }

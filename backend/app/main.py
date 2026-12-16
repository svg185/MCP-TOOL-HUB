from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.mcp_server.registry import tool_registry
from app.mcp_server.tools import register_all_tools
from app.routers import ai, mcp, ml, rag, system


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure MCP_SANDBOX_ROOT, ChromaDB directory, models directory, and logs directory exist automatically
    settings.ensure_directories()
    register_all_tools(tool_registry)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Modular AI-Powered MCP Server with Google Gemini Primary, ChromaDB RAG, and ML Engine.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(ai.router)
app.include_router(rag.router)
app.include_router(mcp.router)
app.include_router(ml.router)


@app.websocket("/ws/status")
async def websocket_status(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.send_json(
                {
                    "type": "status",
                    "tools_registered": len(tool_registry.list_tools()),
                    "sandbox_root": str(settings.sandbox_root),
                }
            )
            await asyncio.sleep(3)
    except WebSocketDisconnect:
        return


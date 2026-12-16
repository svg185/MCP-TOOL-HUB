from __future__ import annotations

from app.mcp_server.registry import ToolRegistry, tool_registry
from app.mcp_server.tools.advanced.advanced_tools import register_advanced_tools
from app.mcp_server.tools.ai.ai_tools import register_ai_and_advanced_tools
from app.mcp_server.tools.files.file_tools import register_file_tools
from app.mcp_server.tools.ml_tools import register_ml_tools
from app.mcp_server.tools.rag.rag_tools import register_rag_tools
from app.mcp_server.tools.system.system_tools import register_system_tools


def register_all_tools(registry: ToolRegistry = tool_registry) -> ToolRegistry:
    register_system_tools(registry)
    register_file_tools(registry)
    register_rag_tools(registry)
    register_ai_and_advanced_tools(registry)
    register_advanced_tools(registry)
    register_ml_tools(registry)
    return registry

from __future__ import annotations

import asyncio
import json

from app.config import settings
from app.mcp_server.executor import tool_executor
from app.mcp_server.registry import tool_registry
from app.mcp_server.tools import register_all_tools


async def run_stdio_mcp_server() -> None:
    """Official Python MCP SDK stdio server entrypoint."""
    from mcp.server import Server
    from mcp.server.stdio import stdio_server
    import mcp.types as types

    settings.ensure_directories()
    register_all_tools(tool_registry)
    server = Server("ml-mcp-hub")

    @server.list_tools()
    async def list_tools() -> list[types.Tool]:
        return [
            types.Tool(
                name=t.name,
                description=t.description,
                inputSchema=t.input_schema,
            )
            for t in tool_registry.list_tools()
        ]

    @server.call_tool()
    async def call_tool(name: str, arguments: dict | None) -> list[types.TextContent]:
        res = await tool_executor.execute(tool_name=name, arguments=arguments or {})
        return [types.TextContent(type="text", text=json.dumps(res, indent=2))]

    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(run_stdio_mcp_server())

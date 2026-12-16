from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from app.security.permissions import PermissionLevel

ToolHandler = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


@dataclass
class RegisteredTool:
    name: str
    category: str
    description: str
    permission: PermissionLevel
    input_schema: dict[str, Any]
    handler: ToolHandler
    timeout_seconds: float = 15.0


class ToolRegistry:
    """Modular MCP tool registry enabling independent plugin registration."""

    def __init__(self) -> None:
        self._tools: dict[str, RegisteredTool] = {}

    def register(self, tool: RegisteredTool) -> None:
        self._tools[tool.name] = tool

    def get(self, name: str) -> RegisteredTool | None:
        return self._tools.get(name)

    def list_tools(self) -> list[RegisteredTool]:
        return list(self._tools.values())


tool_registry = ToolRegistry()

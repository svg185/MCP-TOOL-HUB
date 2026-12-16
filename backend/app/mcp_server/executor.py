from __future__ import annotations

import asyncio
import json
import sqlite3
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from app.config import settings
from app.mcp_server.registry import ToolRegistry, tool_registry
from app.security.permissions import evaluate_tool_permission


class ToolExecutor:
    """Executes registered MCP tools with permission checks, timeouts, and SQLite logging."""

    def __init__(self, registry: ToolRegistry = tool_registry) -> None:
        self.registry = registry
        self.automation_kill_switch: bool = settings.automation_kill_switch
        self._init_db()

    def _init_db(self) -> None:
        settings.logs_path.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(settings.sqlite_db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS execution_logs (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    tool_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    status TEXT NOT NULL,
                    duration_ms REAL NOT NULL,
                    summary TEXT
                )
                """
            )
            conn.commit()

    def _log(
        self,
        tool_name: str,
        category: str,
        permission: str,
        status: str,
        duration_ms: float,
        summary: str,
    ) -> None:
        try:
            with sqlite3.connect(settings.sqlite_db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO execution_logs (id, timestamp, tool_name, category, permission, status, duration_ms, summary)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"log_{uuid.uuid4().hex[:8]}",
                        datetime.now(timezone.utc).isoformat(),
                        tool_name,
                        category,
                        permission,
                        status,
                        duration_ms,
                        summary[:240],
                    ),
                )
                conn.commit()
        except Exception:
            pass

    async def execute(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
        explicit_approval: bool = False,
    ) -> dict[str, Any]:
        started = time.perf_counter()
        args = arguments or {}
        tool = self.registry.get(tool_name)
        if tool is None:
            return {
                "ok": False,
                "tool": tool_name,
                "error": f'Unknown MCP tool: "{tool_name}"',
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            }

        decision = evaluate_tool_permission(
            tool_name=tool.name,
            permission=tool.permission,
            automation_kill_switch=self.automation_kill_switch,
            explicit_approval=explicit_approval,
        )
        if not decision.allowed:
            dur = round((time.perf_counter() - started) * 1000, 1)
            self._log(
                tool.name,
                tool.category,
                tool.permission.value,
                "blocked",
                dur,
                decision.reason or "Blocked by permission policy",
            )
            return {"ok": False, "tool": tool.name, "error": decision.reason, "duration_ms": dur}

        try:
            data = await asyncio.wait_for(tool.handler(args), timeout=tool.timeout_seconds)
            dur = round((time.perf_counter() - started) * 1000, 1)
            self._log(
                tool.name,
                tool.category,
                tool.permission.value,
                "success",
                dur,
                json.dumps(data, default=str)[:180],
            )
            return {"ok": True, "tool": tool.name, "data": data, "duration_ms": dur}
        except Exception as exc:
            dur = round((time.perf_counter() - started) * 1000, 1)
            self._log(tool.name, tool.category, tool.permission.value, "error", dur, str(exc))
            return {"ok": False, "tool": tool.name, "error": str(exc), "duration_ms": dur}


tool_executor = ToolExecutor()

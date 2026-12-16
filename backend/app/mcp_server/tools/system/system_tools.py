from __future__ import annotations

import os
import platform
import socket
from typing import Any

from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.security.permissions import PermissionLevel


def _get_psutil():
    try:
        import psutil

        return psutil
    except ImportError:
        return None


async def handle_system_info(args: dict[str, Any]) -> dict[str, Any]:
    psutil = _get_psutil()
    info: dict[str, Any] = {
        "hostname": socket.gethostname(),
        "platform": platform.system(),
        "release": platform.release(),
        "architecture": platform.machine(),
        "python_version": platform.python_version(),
        "logical_cores": os.cpu_count() or 1,
    }
    if psutil and args.get("include_network"):
        info["network_interfaces"] = list(psutil.net_if_addrs().keys())
    return info


async def handle_cpu_usage(args: dict[str, Any]) -> dict[str, Any]:
    psutil = _get_psutil()
    if psutil:
        overall = psutil.cpu_percent(interval=0.1)
        res: dict[str, Any] = {
            "overall_percent": overall,
            "logical_cores": psutil.cpu_count(logical=True),
        }
        if args.get("per_core", True):
            res["per_core_percent"] = psutil.cpu_percent(interval=None, percpu=True)
        return res
    load_avg = os.getloadavg()[0] if hasattr(os, "getloadavg") else 0.0
    return {"overall_percent": round(min(100.0, load_avg * 25.0), 1), "logical_cores": os.cpu_count() or 1}


async def handle_memory_usage(_args: dict[str, Any]) -> dict[str, Any]:
    psutil = _get_psutil()
    if psutil:
        vm = psutil.virtual_memory()
        gb = 1024 ** 3
        return {
            "total_gb": round(vm.total / gb, 2),
            "used_gb": round(vm.used / gb, 2),
            "free_gb": round(vm.available / gb, 2),
            "usage_percent": vm.percent,
        }
    return {"total_gb": 0.0, "used_gb": 0.0, "free_gb": 0.0, "usage_percent": 0.0}


async def handle_disk_usage(args: dict[str, Any]) -> dict[str, Any]:
    psutil = _get_psutil()
    target = str(args.get("mount_point") or ".")
    if psutil:
        du = psutil.disk_usage(target)
        gb = 1024 ** 3
        return {
            "mount_point": target,
            "total_gb": round(du.total / gb, 2),
            "used_gb": round(du.used / gb, 2),
            "usage_percent": du.percent,
        }
    return {"mount_point": target, "total_gb": 0.0, "used_gb": 0.0, "usage_percent": 0.0}


def register_system_tools(registry: ToolRegistry) -> None:
    registry.register(
        RegisteredTool(
            name="system_info",
            category="system",
            description="Return OS, Python runtime, CPU core count, and optional network interface summary.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"include_network": {"type": "boolean"}},
                "required": [],
            },
            handler=handle_system_info,
        )
    )
    registry.register(
        RegisteredTool(
            name="cpu_usage",
            category="system",
            description="Sample live CPU utilization overall and per logical core.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"per_core": {"type": "boolean"}},
                "required": [],
            },
            handler=handle_cpu_usage,
        )
    )
    registry.register(
        RegisteredTool(
            name="memory_usage",
            category="system",
            description="Inspect physical memory allocation and available RAM.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={"type": "object", "properties": {}, "required": []},
            handler=handle_memory_usage,
        )
    )
    registry.register(
        RegisteredTool(
            name="disk_usage",
            category="system",
            description="Inspect disk capacity and utilization on the local host.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"mount_point": {"type": "string"}},
                "required": [],
            },
            handler=handle_disk_usage,
        )
    )

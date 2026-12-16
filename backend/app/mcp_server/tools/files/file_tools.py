from __future__ import annotations

from typing import Any

from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.security.path_guard import ensure_sandbox_root, resolve_confined_path
from app.security.permissions import PermissionLevel


async def handle_directory_listing(args: dict[str, Any]) -> dict[str, Any]:
    root = ensure_sandbox_root()
    subpath = str(args.get("subpath") or "")
    target = resolve_confined_path(subpath, root)
    entries = []
    for item in sorted(target.iterdir(), key=lambda p: p.name.lower()):
        stat = item.stat()
        entries.append(
            {
                "name": item.name,
                "type": "directory" if item.is_dir() else "file",
                "size_bytes": stat.st_size,
            }
        )
    return {"sandbox_root": str(root), "subpath": subpath, "entries": entries}


async def handle_file_read(args: dict[str, Any]) -> dict[str, Any]:
    rel_path = str(args.get("path") or "").strip()
    if not rel_path:
        raise ValueError('Parameter "path" is required.')
    safe_path = resolve_confined_path(rel_path)
    if not safe_path.is_file():
        raise FileNotFoundError(f'File "{rel_path}" not found inside MCP_SANDBOX_ROOT.')
    content = safe_path.read_text(encoding="utf-8", errors="replace")
    return {"path": rel_path, "bytes": len(content.encode("utf-8")), "content": content}


async def handle_file_write(args: dict[str, Any]) -> dict[str, Any]:
    rel_path = str(args.get("path") or "").strip()
    content = str(args.get("content") or "")
    if not rel_path:
        raise ValueError('Parameter "path" is required.')
    if len(content) > 50_000:
        raise ValueError("Content exceeds 50KB sandbox write limit.")
    safe_path = resolve_confined_path(rel_path)
    safe_path.parent.mkdir(parents=True, exist_ok=True)
    safe_path.write_text(content, encoding="utf-8")
    return {
        "path": rel_path,
        "bytes_written": len(content.encode("utf-8")),
        "status": "written_inside_sandbox",
    }


async def handle_file_search(args: dict[str, Any]) -> dict[str, Any]:
    query = str(args.get("query") or "").strip().lower()
    if not query:
        raise ValueError('Parameter "query" is required.')
    root = ensure_sandbox_root()
    matches = []
    for path in root.rglob("*"):
        if path.is_file():
            rel = str(path.relative_to(root))
            text = path.read_text(encoding="utf-8", errors="replace")
            if query in rel.lower() or query in text.lower():
                matches.append({"path": rel, "preview": text[:160].replace("\n", " ")})
    return {"query": query, "count": len(matches), "matches": matches}


def register_file_tools(registry: ToolRegistry) -> None:
    registry.register(
        RegisteredTool(
            name="directory_listing",
            category="files",
            description="List files and folders inside the confined MCP_SANDBOX_ROOT directory.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"subpath": {"type": "string"}},
                "required": [],
            },
            handler=handle_directory_listing,
        )
    )
    registry.register(
        RegisteredTool(
            name="file_read",
            category="files",
            description="Read UTF-8 file content strictly inside MCP_SANDBOX_ROOT.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"],
            },
            handler=handle_file_read,
        )
    )
    registry.register(
        RegisteredTool(
            name="file_write",
            category="files",
            description="Write UTF-8 text content strictly inside MCP_SANDBOX_ROOT.",
            permission=PermissionLevel.WORKSPACE_WRITE,
            input_schema={
                "type": "object",
                "properties": {"path": {"type": "string"}, "content": {"type": "string"}},
                "required": ["path", "content"],
            },
            handler=handle_file_write,
        )
    )
    registry.register(
        RegisteredTool(
            name="file_search",
            category="files",
            description="Search filenames and text content inside MCP_SANDBOX_ROOT.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
            handler=handle_file_search,
        )
    )

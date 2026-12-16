from __future__ import annotations

from pathlib import Path
from app.config import settings


def ensure_sandbox_root(sandbox_root: Path | None = None) -> Path:
    """Initialize MCP_SANDBOX_ROOT automatically if missing."""
    root = (sandbox_root or settings.sandbox_path).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def resolve_confined_path(relative_path: str = "", sandbox_root: Path | None = None) -> Path:
    """Strictly confine all file system tool access inside MCP_SANDBOX_ROOT."""
    root = ensure_sandbox_root(sandbox_root)
    cleaned = (relative_path or "").strip().lstrip("/\\")
    candidate = (root / cleaned).resolve()
    if candidate != root and not candidate.is_relative_to(root):
        raise PermissionError(
            f'Security violation: path "{relative_path}" escapes MCP_SANDBOX_ROOT ({root}).'
        )
    return candidate

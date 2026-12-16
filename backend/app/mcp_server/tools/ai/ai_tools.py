from __future__ import annotations

import ast
from typing import Any

from app.ai_providers.provider_manager import provider_manager
from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.security.permissions import PermissionLevel


async def handle_llm_generate(args: dict[str, Any]) -> dict[str, Any]:
    prompt = str(args.get("prompt") or "").strip()
    if not prompt:
        raise ValueError('"prompt" is required.')
    return await provider_manager.generate_text(
        prompt=prompt,
        system_instruction=args.get("system_instruction"),
        provider=args.get("provider"),
        model=args.get("model"),
    )


async def handle_llm_summarize(args: dict[str, Any]) -> dict[str, Any]:
    text = str(args.get("text") or "").strip()
    if not text:
        raise ValueError('"text" is required.')
    return await provider_manager.generate_text(
        prompt=f"Summarize the following technical content concisely:\n\n{text}",
        system_instruction="Produce accurate, concise technical summaries.",
    )


async def handle_python_code_validation(args: dict[str, Any]) -> dict[str, Any]:
    code = str(args.get("code") or "")
    issues: list[str] = []
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return {"safe": False, "syntax_valid": False, "issues": [f"SyntaxError: {exc.msg}"]}

    blocked_calls = {"eval", "exec", "system", "popen"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in blocked_calls:
                issues.append(f"Blocked call: {node.func.id}()")
            elif isinstance(node.func, ast.Attribute) and node.func.attr in blocked_calls:
                issues.append(f"Blocked attribute call: .{node.func.attr}()")

    return {"safe": len(issues) == 0, "syntax_valid": True, "issues": issues}


def register_ai_and_advanced_tools(registry: ToolRegistry) -> None:
    registry.register(
        RegisteredTool(
            name="llm_generate",
            category="ai",
            description="Generate text via the configured server-side AI provider (Google Gemini primary).",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {
                    "prompt": {"type": "string"},
                    "system_instruction": {"type": "string"},
                    "provider": {"type": "string"},
                },
                "required": ["prompt"],
            },
            handler=handle_llm_generate,
        )
    )
    registry.register(
        RegisteredTool(
            name="llm_summarize",
            category="ai",
            description="Summarize text using the primary server-side LLM provider.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"text": {"type": "string"}},
                "required": ["text"],
            },
            handler=handle_llm_summarize,
        )
    )
    registry.register(
        RegisteredTool(
            name="python_code_validation",
            category="python",
            description="Validate Python syntax and block unsafe shell/eval calls using AST inspection.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {"code": {"type": "string"}},
                "required": ["code"],
            },
            handler=handle_python_code_validation,
        )
    )

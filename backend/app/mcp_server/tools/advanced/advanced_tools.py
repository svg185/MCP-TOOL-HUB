from __future__ import annotations

import ast
import base64
import datetime as dt
import json
import math
import operator
from typing import Any

from app.config import settings
from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.ml.engine import profile_dataframe
from app.rag.embeddings import embedding_service
from app.rag.pipeline import rag_pipeline
from app.security.permissions import PermissionLevel


_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
    ast.Mod: operator.mod,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def _eval_math_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_math_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_OPS:
        return float(_SAFE_OPS[type(node.op)](_eval_math_node(node.left), _eval_math_node(node.right)))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_OPS:
        return float(_SAFE_OPS[type(node.op)](_eval_math_node(node.operand)))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        fn_map = {"sqrt": math.sqrt, "abs": abs, "sin": math.sin, "cos": math.cos, "round": round}
        if node.func.id in fn_map:
            args = [_eval_math_node(a) for a in node.args]
            return float(fn_map[node.func.id](*args))
    raise ValueError("Unsupported mathematical expression syntax.")


async def handle_calculator(args: dict[str, Any]) -> dict[str, Any]:
    expr = str(args.get("expression") or "").strip()
    if not expr:
        raise ValueError('"expression" is required.')
    tree = ast.parse(expr.replace("^", "**"), mode="eval")
    return {"expression": expr, "result": round(_eval_math_node(tree), 8)}


async def handle_date_and_time(_args: dict[str, Any]) -> dict[str, Any]:
    now_utc = dt.datetime.now(dt.timezone.utc)
    return {
        "utc_iso": now_utc.isoformat(),
        "unix_epoch": int(now_utc.timestamp()),
        "date": now_utc.strftime("%Y-%m-%d"),
        "time": now_utc.strftime("%H:%M:%S UTC"),
    }


async def handle_text_converter(args: dict[str, Any]) -> dict[str, Any]:
    text = str(args.get("text") or "")
    op = str(args.get("operation") or "lowercase").lower()
    if op == "uppercase":
        out = text.upper()
    elif op == "lowercase":
        out = text.lower()
    elif op == "title_case":
        out = text.title()
    elif op == "base64_encode":
        out = base64.b64encode(text.encode("utf-8")).decode("ascii")
    elif op == "base64_decode":
        out = base64.b64decode(text.encode("ascii")).decode("utf-8")
    else:
        out = text.lower().replace(" ", "_")
    return {"operation": op, "result": out}


async def handle_json_parser(args: dict[str, Any]) -> dict[str, Any]:
    raw = str(args.get("json_text") or "").strip()
    parsed = json.loads(raw)
    return {"valid": True, "root_type": type(parsed).__name__, "parsed": parsed}


async def handle_dataset_profiler(args: dict[str, Any]) -> dict[str, Any]:
    rows = args.get("rows")
    if not isinstance(rows, list):
        rows = [
            {"sqft": 1200, "bedrooms": 2, "price": 215000},
            {"sqft": 1800, "bedrooms": 3, "price": 345000},
            {"sqft": 2400, "bedrooms": 4, "price": 485000},
        ]
    return profile_dataframe(rows)


async def handle_embedding_generation(args: dict[str, Any]) -> dict[str, Any]:
    text = str(args.get("text") or "").strip()
    if not text:
        raise ValueError('"text" is required.')
    vec = await embedding_service.embed_query(text)
    return {"dimensions": len(vec), "preview": [round(x, 5) for x in vec[:8]]}


async def handle_report_generation(args: dict[str, Any]) -> dict[str, Any]:
    title = str(args.get("title") or "ML-MCP HUB Operational Snapshot")
    rag_stats = rag_pipeline.collection_statistics()
    md = f"# {title}\n\n- Documents indexed: {rag_stats.get('total_documents', 0)}\n- Total chunks: {rag_stats.get('total_chunks', 0)}\n"
    out_path = settings.sandbox_root / "reports" / "hub_report.md"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(md, encoding="utf-8")
    return {"title": title, "markdown": md, "saved_path": str(out_path)}


async def handle_ai_agent_execution(args: dict[str, Any]) -> dict[str, Any]:
    goal = str(args.get("goal") or args.get("objective") or "").strip()
    if not goal:
        raise ValueError('"goal" or "objective" is required.')
    rag_res = await rag_pipeline.query(query=goal, top_k=3, mode="hybrid")
    return {
        "goal": goal,
        "status": "completed_grounded_plan",
        "model_used": rag_res["model_used"],
        "answer": rag_res["answer"],
        "citations": rag_res["citations"],
    }


def register_advanced_tools(registry: ToolRegistry) -> None:
    specs = [
        ("calculator", "python", "Safe AST arithmetic evaluator.", PermissionLevel.READ_ONLY, {"expression": {"type": "string"}}, ["expression"], handle_calculator),
        ("date_and_time", "system", "Current UTC timestamps and UNIX epoch.", PermissionLevel.READ_ONLY, {}, [], handle_date_and_time),
        ("text_converter", "files", "Text case & Base64 transformations.", PermissionLevel.READ_ONLY, {"text": {"type": "string"}, "operation": {"type": "string"}}, ["text"], handle_text_converter),
        ("json_parser", "files", "Parse and validate JSON documents.", PermissionLevel.READ_ONLY, {"json_text": {"type": "string"}}, ["json_text"], handle_json_parser),
        ("dataset_profiler", "data_science", "Profile dataset schema, duplicates, and IQR outliers.", PermissionLevel.READ_ONLY, {}, [], handle_dataset_profiler),
        ("embedding_generation", "rag", "Generate dense embedding vectors.", PermissionLevel.READ_ONLY, {"text": {"type": "string"}}, ["text"], handle_embedding_generation),
        ("report_generation", "advanced", "Generate structured Markdown report inside sandbox.", PermissionLevel.WORKSPACE_WRITE, {"title": {"type": "string"}}, [], handle_report_generation),
        ("ai_agent_execution", "advanced", "Execute a grounded multi-step RAG + Gemini reasoning workflow for a goal.", PermissionLevel.AUTOMATION_RESTRICTED, {"goal": {"type": "string"}}, ["goal"], handle_ai_agent_execution),
    ]
    for name, cat, desc, perm, props, req, handler in specs:
        registry.register(
            RegisteredTool(
                name=name,
                category=cat,
                description=desc,
                permission=perm,
                input_schema={"type": "object", "properties": props, "required": req},
                handler=handler,
            )
        )

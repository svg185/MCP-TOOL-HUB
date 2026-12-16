from __future__ import annotations

from typing import Any

from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.rag.pipeline import rag_pipeline
from app.security.permissions import PermissionLevel


async def handle_rag_add_document(args: dict[str, Any]) -> dict[str, Any]:
    title = str(args.get("title") or "").strip()
    content = str(args.get("content") or "").strip()
    collection = str(args.get("collection") or "default").strip()
    if not title or not content:
        raise ValueError('"title" and "content" are required.')
    record = rag_pipeline.ingest_text(
        title=title,
        filename=f"{title.lower().replace(' ', '_')}.md",
        content=content,
        collection=collection,
        chunk_size=int(args.get("chunk_size") or 520),
        chunk_overlap=int(args.get("chunk_overlap") or 80),
    )
    return {
        "document_id": record.id,
        "title": record.title,
        "chunks_added": record.chunk_count,
        "injection_warnings": record.injection_warnings,
    }


async def handle_rag_search(args: dict[str, Any]) -> dict[str, Any]:
    query = str(args.get("query") or "").strip()
    if not query:
        raise ValueError('"query" is required.')
    hits, emb_model = rag_pipeline.search(
        query=query,
        collection=str(args.get("collection") or "all"),
        top_k=int(args.get("top_k") or 4),
        mode=str(args.get("mode") or "hybrid"),
    )
    return {
        "embedding_model": emb_model,
        "results": [
            {
                "document_title": h.chunk.document_title,
                "chunk_index": h.chunk.chunk_index,
                "rerank_score": h.rerank_score,
                "excerpt": h.chunk.text[:240],
            }
            for h in hits
        ],
    }


async def handle_rag_query(args: dict[str, Any]) -> dict[str, Any]:
    query = str(args.get("query") or "").strip()
    if not query:
        raise ValueError('"query" is required.')
    return await rag_pipeline.query(
        query=query,
        collection=str(args.get("collection") or "all"),
        top_k=int(args.get("top_k") or 4),
        mode=str(args.get("mode") or "hybrid"),
    )


def register_rag_tools(registry: ToolRegistry) -> None:
    registry.register(
        RegisteredTool(
            name="rag_add_document",
            category="rag",
            description="Ingest, sanitize, chunk, embed, and store a document in ChromaDB.",
            permission=PermissionLevel.WORKSPACE_WRITE,
            input_schema={
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "content": {"type": "string"},
                    "collection": {"type": "string"},
                },
                "required": ["title", "content"],
            },
            handler=handle_rag_add_document,
        )
    )
    registry.register(
        RegisteredTool(
            name="rag_search",
            category="rag",
            description="Execute hybrid semantic + BM25 search across indexed RAG chunks.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "collection": {"type": "string"},
                    "top_k": {"type": "number"},
                },
                "required": ["query"],
            },
            handler=handle_rag_search,
        )
    )
    registry.register(
        RegisteredTool(
            name="rag_query",
            category="rag",
            description="Run full RAG retrieval and context-aware answer generation with citations.",
            permission=PermissionLevel.READ_ONLY,
            input_schema={
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "collection": {"type": "string"},
                    "top_k": {"type": "number"},
                    "mode": {"type": "string"},
                },
                "required": ["query"],
            },
            handler=handle_rag_query,
        )
    )

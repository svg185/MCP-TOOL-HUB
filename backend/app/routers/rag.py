from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.rag.pipeline import rag_pipeline

router = APIRouter(prefix="/api/rag", tags=["RAG Engine"])


class RagTextIngestRequest(BaseModel):
    title: str
    filename: str | None = None
    collection: str = "default"
    content: str
    chunk_size: int = 520
    chunk_overlap: int = 80


class RagQueryRequest(BaseModel):
    query: str
    collection: str = "all"
    top_k: int = 4
    mode: str = "hybrid"


def _build_rag_analytics():
    docs = list(rag_pipeline.documents.values())
    chunks = rag_pipeline.store.list_chunks("all")
    by_col: dict[str, dict] = {}
    for d in docs:
        entry = by_col.setdefault(
            d.collection,
            {
                "collection": d.collection,
                "document_count": 0,
                "chunk_count": 0,
                "total_chars": 0,
                "injection_warnings": 0,
            },
        )
        entry["document_count"] += 1
        entry["total_chars"] += d.char_count
        entry["injection_warnings"] += d.injection_warnings

    for c in chunks:
        entry = by_col.setdefault(
            c.collection,
            {
                "collection": c.collection,
                "document_count": 0,
                "chunk_count": 0,
                "total_chars": 0,
                "injection_warnings": 0,
            },
        )
        entry["chunk_count"] += 1

    dims = len(chunks[0].embedding) if chunks and chunks[0].embedding else 0
    return {
        "collection_stats": list(by_col.values()),
        "embedding_stats": {
            "total_chunks": len(chunks),
            "embedding_dimensions": dims,
            "vector_store": rag_pipeline.store.backend_name,
        },
    }


@router.get("/documents")
async def list_documents():
    docs = list(rag_pipeline.documents.values())
    analytics = _build_rag_analytics()
    return {
        "documents": [d.__dict__ for d in docs],
        "total_chunks": len(rag_pipeline.store.list_chunks("all")),
        "vector_store": rag_pipeline.store.backend_name,
        **analytics,
    }


@router.get("/stats")
async def get_rag_stats():
    return _build_rag_analytics()


@router.post("/documents", status_code=201)
async def add_document(req: RagTextIngestRequest):
    if not req.title.strip() or not req.content.strip():
        raise HTTPException(status_code=400, detail="Title and content are required.")
    record = rag_pipeline.ingest_text(
        title=req.title.strip(),
        filename=req.filename or f"{req.title.strip().lower().replace(' ', '_')}.md",
        content=req.content,
        collection=req.collection.strip() or "default",
        chunk_size=req.chunk_size,
        chunk_overlap=req.chunk_overlap,
    )
    return {"document": record.__dict__, "chunks_added": record.chunk_count}


@router.post("/documents/upload", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    collection: str = Form(default="default"),
    chunk_size: int = Form(default=520),
    chunk_overlap: int = Form(default=80),
):
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    record = rag_pipeline.ingest_bytes(
        filename=file.filename or "document.txt",
        raw_bytes=raw_bytes,
        title=title,
        collection=collection,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
    )
    return {"document": record.__dict__, "chunks_added": record.chunk_count}


@router.delete("/documents/{document_id}")
async def delete_document(document_id: str):
    deleted = rag_pipeline.remove_document(document_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"deleted": True, "id": document_id}


@router.post("/query")
async def query_rag(req: RagQueryRequest):
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
    return await rag_pipeline.query(
        query=req.query.strip(),
        collection=req.collection,
        top_k=req.top_k,
        mode=req.mode,
    )

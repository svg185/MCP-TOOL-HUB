from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from app.rag.chunking import chunk_document_text, sanitize_rag_text
from app.rag.embeddings import embedding_service
from app.rag.generator import generate_grounded_answer
from app.rag.ingestion import extract_text_from_bytes
from app.rag.retriever import RetrievedHit, hybrid_retrieve_and_rerank, rewrite_query
from app.rag.vector_store import ChromaVectorStore, StoredChunk


@dataclass
class DocumentRecord:
    id: str
    title: str
    filename: str
    fmt: str
    collection: str
    uploaded_at: str
    char_count: int
    chunk_count: int
    injection_warnings: int


@dataclass
class RAGPipeline:
    store: ChromaVectorStore = field(default_factory=ChromaVectorStore)
    documents: dict[str, DocumentRecord] = field(default_factory=dict)

    def ingest_text(
        self,
        title: str,
        filename: str,
        content: str,
        collection: str = "default",
        chunk_size: int = 520,
        chunk_overlap: int = 80,
        doc_id: str | None = None,
    ) -> DocumentRecord:
        sanitized = sanitize_rag_text(content)
        pieces = chunk_document_text(
            sanitized.sanitized_text,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )
        vectors, _ = embedding_service.embed_texts(pieces)

        resolved_id = doc_id or f"doc_{uuid.uuid4().hex[:10]}"
        stored_chunks: list[StoredChunk] = []
        for idx, (text, vec) in enumerate(zip(pieces, vectors)):
            stored_chunks.append(
                StoredChunk(
                    chunk_id=f"{resolved_id}_c{idx}",
                    document_id=resolved_id,
                    document_title=title,
                    collection=collection or "default",
                    chunk_index=idx,
                    page_number=1,
                    text=text,
                    embedding=vec,
                    injection_flagged=sanitized.flagged,
                )
            )

        self.store.upsert_chunks(stored_chunks)
        record = DocumentRecord(
            id=resolved_id,
            title=title,
            filename=filename,
            fmt=filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt",
            collection=collection or "default",
            uploaded_at=datetime.now(timezone.utc).isoformat(),
            char_count=len(sanitized.sanitized_text),
            chunk_count=len(stored_chunks),
            injection_warnings=sanitized.matched_count,
        )
        self.documents[resolved_id] = record
        return record

    def ingest_bytes(
        self,
        filename: str,
        raw_bytes: bytes,
        title: str | None = None,
        collection: str = "default",
        chunk_size: int = 520,
        chunk_overlap: int = 80,
    ) -> DocumentRecord:
        extracted = extract_text_from_bytes(filename=filename, raw_bytes=raw_bytes, title=title)
        return self.ingest_text(
            title=extracted.title,
            filename=extracted.filename,
            content=extracted.text,
            collection=collection,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )

    def remove_document(self, document_id: str) -> bool:
        removed = self.store.delete_by_document(document_id)
        existed = self.documents.pop(document_id, None) is not None
        return existed or removed > 0

    def search(
        self,
        query: str,
        collection: str = "all",
        top_k: int = 4,
        mode: str = "hybrid",
    ) -> tuple[list[RetrievedHit], str]:
        rewritten = rewrite_query(query)
        vectors, emb_model = embedding_service.embed_texts([rewritten])
        query_vec = vectors[0] if vectors else []
        hits = hybrid_retrieve_and_rerank(
            store=self.store,
            query=query,
            query_embedding=query_vec,
            collection_filter=collection,
            top_k=top_k,
            mode=mode,
        )
        return hits, emb_model

    async def query(
        self,
        query: str,
        collection: str = "all",
        top_k: int = 4,
        mode: str = "hybrid",
    ) -> dict:
        started = time.perf_counter()
        hits, emb_model = self.search(
            query=query,
            collection=collection,
            top_k=top_k,
            mode=mode,
        )
        answer, model_used = await generate_grounded_answer(query=query, hits=hits)
        citations = [
            {
                "citation_index": idx + 1,
                "document_id": h.chunk.document_id,
                "document_title": h.chunk.document_title,
                "chunk_index": h.chunk.chunk_index,
                "page_number": h.chunk.page_number,
                "rerank_score": h.rerank_score,
                "excerpt": h.chunk.text[:200],
            }
            for idx, h in enumerate(hits)
        ]
        return {
            "query": query,
            "answer": answer,
            "model_used": model_used,
            "embedding_model_used": emb_model,
            "vector_store": self.store.backend_name,
            "retrieval_mode": mode,
            "citations": citations,
            "latency_ms": round((time.perf_counter() - started) * 1000, 1),
        }


rag_pipeline = RAGPipeline()

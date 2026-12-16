from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from app.config import settings


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return max(0.0, dot / (na * nb))


@dataclass
class StoredChunk:
    chunk_id: str
    document_id: str
    document_title: str
    collection: str
    chunk_index: int
    page_number: int
    text: str
    embedding: list[float]
    injection_flagged: bool = False


class ChromaVectorStore:
    """ChromaDB persistent vector store with automatic directory init and fallback."""

    def __init__(self, collection_name: str = "ml_mcp_hub_docs") -> None:
        self.collection_name = collection_name
        self._collection = None
        self._chroma_available = False
        self._memory_chunks: dict[str, StoredChunk] = {}

        try:
            import chromadb

            settings.chroma_path.mkdir(parents=True, exist_ok=True)
            client = chromadb.PersistentClient(path=str(settings.chroma_path))
            self._collection = client.get_or_create_collection(
                name=self.collection_name,
                metadata={"hnsw:space": "cosine"},
            )
            self._chroma_available = True
        except Exception:
            self._chroma_available = False

    @property
    def backend_name(self) -> str:
        return "chromadb-persistent" if self._chroma_available else "in-memory-fallback"

    def upsert_chunks(self, chunks: list[StoredChunk]) -> None:
        if not chunks:
            return

        for chunk in chunks:
            self._memory_chunks[chunk.chunk_id] = chunk

        if self._chroma_available and self._collection is not None:
            self._collection.upsert(
                ids=[c.chunk_id for c in chunks],
                documents=[c.text for c in chunks],
                embeddings=[c.embedding for c in chunks],
                metadatas=[
                    {
                        "document_id": c.document_id,
                        "document_title": c.document_title,
                        "collection": c.collection,
                        "chunk_index": c.chunk_index,
                        "page_number": c.page_number,
                        "injection_flagged": c.injection_flagged,
                    }
                    for c in chunks
                ],
            )

    def delete_by_document(self, document_id: str) -> int:
        to_remove = [
            cid for cid, c in self._memory_chunks.items() if c.document_id == document_id
        ]
        for cid in to_remove:
            del self._memory_chunks[cid]

        if self._chroma_available and self._collection is not None:
            try:
                self._collection.delete(where={"document_id": document_id})
            except Exception:
                pass
        return len(to_remove)

    def list_chunks(self, collection_filter: str = "all") -> list[StoredChunk]:
        items = list(self._memory_chunks.values())
        if collection_filter and collection_filter != "all":
            items = [c for c in items if c.collection == collection_filter]
        return items

    def semantic_search(
        self,
        query_embedding: list[float],
        top_k: int = 10,
        collection_filter: str = "all",
    ) -> list[tuple[StoredChunk, float]]:
        if self._chroma_available and self._collection is not None:
            try:
                where: dict[str, Any] | None = (
                    {"collection": collection_filter}
                    if collection_filter and collection_filter != "all"
                    else None
                )
                res = self._collection.query(
                    query_embeddings=[query_embedding],
                    n_results=max(1, top_k),
                    where=where,
                )
                ids = res.get("ids", [[]])[0]
                distances = res.get("distances", [[]])[0]
                hits: list[tuple[StoredChunk, float]] = []
                for cid, dist in zip(ids, distances):
                    chunk = self._memory_chunks.get(cid)
                    if chunk:
                        sim = max(0.0, 1.0 - float(dist))
                        hits.append((chunk, sim))
                if hits:
                    return hits
            except Exception:
                pass

        # In-memory cosine fallback
        candidates = self.list_chunks(collection_filter)
        scored = [
            (c, _cosine_similarity(query_embedding, c.embedding))
            for c in candidates
            if len(c.embedding) == len(query_embedding)
        ]
        scored.sort(key=lambda pair: pair[1], reverse=True)
        return scored[:top_k]

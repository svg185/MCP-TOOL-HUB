from __future__ import annotations

import math
import re
from dataclasses import dataclass

from app.rag.vector_store import ChromaVectorStore, StoredChunk

_SYNONYMS = {
    "ml": ["machine", "learning"],
    "rag": ["retrieval", "augmented", "generation", "chromadb"],
    "mcp": ["model", "context", "protocol", "tool"],
}


def rewrite_query(query: str) -> str:
    expanded = [query.strip()]
    lower = query.lower()
    for abbr, terms in _SYNONYMS.items():
        if re.search(rf"(?<![-\w]){abbr}(?![-\w])", lower):
            expanded.extend(terms)
    return " ".join(expanded)


def _tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9_]{2,}", text.lower()) if len(t) > 1]


def _bm25_scores(query: str, chunks: list[StoredChunk]) -> dict[str, float]:
    if not chunks:
        return {}
    q_terms = _tokenize(query)
    docs_tokens = [_tokenize(f"{c.document_title} {c.text}") for c in chunks]
    avg_len = sum(len(d) for d in docs_tokens) / max(1, len(docs_tokens))
    n_docs = len(chunks)

    df: dict[str, int] = {}
    for d in docs_tokens:
        for t in set(d):
            df[t] = df.get(t, 0) + 1

    scores: dict[str, float] = {}
    k1 = 1.5
    b = 0.75
    for chunk, d_toks in zip(chunks, docs_tokens):
        freq: dict[str, int] = {}
        for t in d_toks:
            freq[t] = freq.get(t, 0) + 1
        score = 0.0
        for qt in q_terms:
            tf = freq.get(qt, 0)
            if tf == 0:
                continue
            idf = math.log(1 + (n_docs - df.get(qt, 0) + 0.5) / (df.get(qt, 0) + 0.5))
            denom = tf + k1 * (1 - b + b * (len(d_toks) / max(1.0, avg_len)))
            score += idf * ((tf * (k1 + 1)) / denom)
        scores[chunk.chunk_id] = score

    max_s = max(scores.values(), default=0.0)
    if max_s > 0:
        scores = {cid: val / max_s for cid, val in scores.items()}
    return scores


@dataclass
class RetrievedHit:
    chunk: StoredChunk
    semantic_score: float
    bm25_score: float
    hybrid_score: float
    rerank_score: float


def hybrid_retrieve_and_rerank(
    store: ChromaVectorStore,
    query: str,
    query_embedding: list[float],
    collection_filter: str = "all",
    top_k: int = 4,
    mode: str = "hybrid",
) -> list[RetrievedHit]:
    chunks = store.list_chunks(collection_filter)
    if not chunks:
        return []

    rewritten = rewrite_query(query)
    semantic_hits = dict(
        (c.chunk_id, score)
        for c, score in store.semantic_search(
            query_embedding=query_embedding,
            top_k=max(10, top_k * 3),
            collection_filter=collection_filter,
        )
    )
    bm25_map = _bm25_scores(rewritten, chunks)

    sem_rank = {
        cid: idx
        for idx, (cid, _) in enumerate(
            sorted(semantic_hits.items(), key=lambda x: x[1], reverse=True)
        )
    }
    bm25_rank = {
        cid: idx
        for idx, (cid, _) in enumerate(sorted(bm25_map.items(), key=lambda x: x[1], reverse=True))
    }

    q_orig_tokens = list(dict.fromkeys(_tokenize(query)))
    hits: list[RetrievedHit] = []
    for chunk in chunks:
        sem = semantic_hits.get(chunk.chunk_id, 0.0)
        bm25 = bm25_map.get(chunk.chunk_id, 0.0)

        if mode == "semantic":
            hybrid = sem
        elif mode == "bm25":
            hybrid = bm25
        else:
            rrf_sem = 1.0 / (40 + sem_rank.get(chunk.chunk_id, len(chunks)))
            rrf_bm25 = 1.0 / (40 + bm25_rank.get(chunk.chunk_id, len(chunks)))
            hybrid = min(1.0, (rrf_sem + rrf_bm25) * 20.0 * 0.5 + (sem * 0.25 + bm25 * 0.25))

        haystack = f"{chunk.document_title} {chunk.text}".lower()
        coverage = (
            sum(1 for t in q_orig_tokens if t in haystack) / max(1, len(q_orig_tokens))
            if q_orig_tokens
            else 0.0
        )
        rerank = min(1.0, hybrid * 0.45 + coverage * 0.35 + bm25 * 0.20)
        hits.append(
            RetrievedHit(
                chunk=chunk,
                semantic_score=round(sem, 4),
                bm25_score=round(bm25, 4),
                hybrid_score=round(hybrid, 4),
                rerank_score=round(rerank, 4),
            )
        )

    hits.sort(key=lambda h: h.rerank_score, reverse=True)
    return hits[: max(1, min(10, top_k))]

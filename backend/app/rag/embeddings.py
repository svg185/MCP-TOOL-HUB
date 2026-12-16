from __future__ import annotations

import hashlib
import math
import re
from typing import Sequence

from app.config import settings


def deterministic_local_embedding(text: str, dims: int = 128) -> list[float]:
    """Deterministic normalized hash embedding fallback for offline mode or unit tests."""
    vec = [0.0] * dims
    tokens = re.findall(r"[a-z0-9_]{2,}", text.lower())
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dims
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign

    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class GeminiEmbeddingService:
    """Computes embeddings via Google Gemini (gemini-embedding-2) with graceful fallback."""

    def __init__(self) -> None:
        self._client = None

    def _get_client(self):
        if not settings.gemini_configured:
            return None
        if self._client is None:
            try:
                from google import genai

                self._client = genai.Client(api_key=settings.gemini_api_key)
            except Exception:
                return None
        return self._client

    def embed_texts(self, texts: Sequence[str]) -> tuple[list[list[float]], str]:
        if not texts:
            return [], "none"

        client = self._get_client()
        if client is not None:
            try:
                vectors: list[list[float]] = []
                for item in texts:
                    res = client.models.embed_content(
                        model=settings.gemini_embedding_model,
                        contents=[item[:4000]],
                    )
                    vectors.append(list(res.embeddings[0].values))
                return vectors, settings.gemini_embedding_model
            except Exception:
                pass

        return [deterministic_local_embedding(t) for t in texts], "local-hybrid-hash"


embedding_service = GeminiEmbeddingService()

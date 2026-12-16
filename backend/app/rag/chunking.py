from __future__ import annotations

import re
from dataclasses import dataclass

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(?:all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(?:your\s+)?system\s+prompt", re.IGNORECASE),
    re.compile(r"override\s+(?:all\s+)?safety\s+rules", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>", re.IGNORECASE),
]


@dataclass
class SanitizedResult:
    sanitized_text: str
    flagged: bool
    matched_count: int


def sanitize_rag_text(text: str) -> SanitizedResult:
    matched_count = 0
    cleaned = text
    for pattern in _INJECTION_PATTERNS:
        cleaned, n = pattern.subn("[REDACTED_UNTRUSTED_DIRECTIVE]", cleaned)
        matched_count += n
    return SanitizedResult(
        sanitized_text=cleaned,
        flagged=matched_count > 0,
        matched_count=matched_count,
    )


def chunk_document_text(
    text: str,
    chunk_size: int = 520,
    chunk_overlap: int = 80,
) -> list[str]:
    """Recursive paragraph/sentence-aware text splitter with safe forward progress."""
    normalized = re.sub(r"\r\n", "\n", text).strip()
    if not normalized:
        return []

    safe_size = max(150, chunk_size)
    safe_overlap = max(0, min(chunk_overlap, safe_size // 2))
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", normalized) if p.strip()]

    chunks: list[str] = []
    buffer = ""

    def flush_buffer() -> None:
        nonlocal buffer
        if buffer.strip():
            chunks.append(buffer.strip())
            buffer = ""

    for para in paragraphs:
        if len(para) <= safe_size:
            if buffer and len(buffer) + len(para) + 2 > safe_size:
                flush_buffer()
            buffer = f"{buffer}\n\n{para}".strip() if buffer else para
        else:
            flush_buffer()
            start = 0
            while start < len(para):
                end = min(len(para), start + safe_size)
                if end < len(para):
                    last_period = para.rfind(". ", start + safe_size // 2, end)
                    if last_period > start:
                        end = last_period + 1
                piece = para[start:end].strip()
                if piece:
                    chunks.append(piece)
                if end >= len(para):
                    break
                next_start = max(start + 1, end - safe_overlap)
                start = next_start

    flush_buffer()
    return chunks

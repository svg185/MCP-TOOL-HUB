from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass
class ExtractedDocument:
    title: str
    filename: str
    fmt: str
    text: str
    page_count: int


def extract_text_from_bytes(filename: str, raw_bytes: bytes, title: str | None = None) -> ExtractedDocument:
    ext = Path(filename).suffix.lower().lstrip(".") or "txt"
    clean_title = (title or Path(filename).stem.replace("_", " ").replace("-", " ")).strip()

    if ext == "pdf":
        import fitz  # PyMuPDF

        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        pages = [page.get_text("text").strip() for page in doc]
        text = "\n\n".join(p for p in pages if p)
        return ExtractedDocument(
            title=clean_title,
            filename=filename,
            fmt="pdf",
            text=text,
            page_count=max(1, len(pages)),
        )

    if ext == "docx":
        import io
        from docx import Document

        doc = Document(io.BytesIO(raw_bytes))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        text = "\n\n".join(paragraphs)
        return ExtractedDocument(
            title=clean_title,
            filename=filename,
            fmt="docx",
            text=text,
            page_count=1,
        )

    text = raw_bytes.decode("utf-8", errors="replace").strip()
    return ExtractedDocument(
        title=clean_title,
        filename=filename,
        fmt=ext if ext in {"md", "txt", "csv", "json"} else "txt",
        text=text,
        page_count=1,
    )

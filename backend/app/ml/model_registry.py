from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class ModelRegistryManager:
    """Manages versioned ML model metadata inside trusted models_dir."""

    def __init__(self, models_dir: Path) -> None:
        self.models_dir = models_dir.resolve()
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.index_file = self.models_dir / "registry_index.json"

    def _read_index(self) -> list[dict[str, Any]]:
        if not self.index_file.exists():
            return []
        try:
            data = json.loads(self.index_file.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _write_index(self, entries: list[dict[str, Any]]) -> None:
        self.index_file.write_text(json.dumps(entries, indent=2), encoding="utf-8")

    def register(self, model_meta: dict[str, Any]) -> dict[str, Any]:
        entries = self._read_index()
        same_family = [
            e
            for e in entries
            if e.get("dataset_id") == model_meta.get("dataset_id")
            and e.get("algorithm") == model_meta.get("algorithm")
        ]
        version = max((int(e.get("version", 1)) for e in same_family), default=0) + 1
        enriched = {**model_meta, "version": version}
        entries.insert(0, enriched)
        self._write_index(entries)
        return enriched

    def list_models(self) -> list[dict[str, Any]]:
        return self._read_index()

    def get_model(self, model_id: str) -> dict[str, Any] | None:
        for e in self._read_index():
            if e.get("model_id") == model_id or e.get("id") == model_id:
                return e
        return None

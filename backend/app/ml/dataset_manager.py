from __future__ import annotations

import csv
import io
import json
from pathlib import Path
from typing import Any


def parse_csv_content(csv_text: str) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    rows: list[dict[str, Any]] = []
    for raw in reader:
        row: dict[str, Any] = {}
        for k, v in raw.items():
            if k is None:
                continue
            val = (v or "").strip()
            if val == "" or val.lower() in {"null", "nan", "none"}:
                row[k.strip()] = None
            else:
                try:
                    row[k.strip()] = float(val) if ("." in val or "e" in val.lower()) else int(val)
                except ValueError:
                    row[k.strip()] = val
        if row:
            rows.append(row)
    return rows


def parse_json_content(json_text: str) -> list[dict[str, Any]]:
    data = json.loads(json_text)
    if not isinstance(data, list) or not all(isinstance(item, dict) for item in data):
        raise ValueError("JSON dataset must be a list of row objects.")
    return data


def save_dataset_artifact(datasets_dir: Path, dataset_id: str, payload: dict[str, Any]) -> Path:
    datasets_dir.mkdir(parents=True, exist_ok=True)
    dest = datasets_dir / f"{dataset_id}.json"
    dest.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return dest


def load_dataset_artifact(datasets_dir: Path, dataset_id: str) -> dict[str, Any]:
    root = datasets_dir.resolve()
    dest = (root / f"{dataset_id}.json").resolve()
    if not dest.is_relative_to(root):
        raise PermissionError("Dataset path escapes managed dataset directory.")
    if not dest.exists():
        raise FileNotFoundError(f'Dataset "{dataset_id}" not found.')
    return json.loads(dest.read_text(encoding="utf-8"))

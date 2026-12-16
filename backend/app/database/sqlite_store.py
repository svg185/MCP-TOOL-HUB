from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any


class SQLiteMetadataStore:
    """SQLite persistence layer for logs, datasets, documents, and ML model metadata."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_tables()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_tables(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS execution_logs (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    tool_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    status TEXT NOT NULL,
                    duration_ms REAL NOT NULL,
                    input_summary TEXT NOT NULL,
                    output_preview TEXT,
                    error_message TEXT
                );
                CREATE TABLE IF NOT EXISTS ml_models (
                    model_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    algorithm TEXT NOT NULL,
                    task_type TEXT NOT NULL,
                    metrics_json TEXT NOT NULL,
                    artifact_path TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS datasets (
                    dataset_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    task_type TEXT NOT NULL,
                    row_count INTEGER NOT NULL,
                    file_path TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS prediction_history (
                    id TEXT PRIMARY KEY,
                    model_id TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    algorithm TEXT NOT NULL,
                    task_type TEXT NOT NULL,
                    input_json TEXT NOT NULL,
                    prediction TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def record_execution(self, entry: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO execution_logs
                (id, timestamp, tool_name, category, permission, status, duration_ms, input_summary, output_preview, error_message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry["id"],
                    entry["timestamp"],
                    entry["tool_name"],
                    entry["category"],
                    entry["permission"],
                    entry["status"],
                    float(entry["duration_ms"]),
                    entry.get("input_summary", "{}"),
                    entry.get("output_preview"),
                    entry.get("error_message"),
                ),
            )

    def list_logs(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM execution_logs ORDER BY timestamp DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def register_model(self, model_meta: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO ml_models
                (model_id, name, algorithm, task_type, metrics_json, artifact_path, created_at)
                VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                """,
                (
                    model_meta["model_id"],
                    model_meta["name"],
                    model_meta["algorithm"],
                    model_meta["task_type"],
                    json.dumps(model_meta["metrics"]),
                    model_meta["artifact_path"],
                ),
            )

    def record_prediction(self, entry: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO prediction_history
                (id, model_id, model_name, algorithm, task_type, input_json, prediction, confidence, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry["id"],
                    entry["model_id"],
                    entry["model_name"],
                    entry["algorithm"],
                    entry["task_type"],
                    json.dumps(entry["input"]),
                    str(entry["prediction"]),
                    float(entry.get("confidence", 0.0)),
                    entry["created_at"],
                ),
            )

    def list_predictions(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM prediction_history ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

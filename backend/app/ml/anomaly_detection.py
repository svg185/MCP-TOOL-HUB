from __future__ import annotations

import time
from pathlib import Path
from typing import Any


def detect_anomalies_isolation_forest(
    rows: list[dict[str, Any]],
    contamination: float = 0.1,
    models_dir: Path | None = None,
) -> dict[str, Any]:
    import joblib
    import numpy as np
    import pandas as pd
    from sklearn.ensemble import IsolationForest
    from sklearn.preprocessing import StandardScaler

    started = time.perf_counter()
    df = pd.DataFrame(rows)
    num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c])]
    if not num_cols:
        raise ValueError("Isolation Forest requires numeric feature columns.")

    X_raw = df[num_cols].fillna(df[num_cols].mean()).to_numpy(dtype=float)
    scaler = StandardScaler()
    X = scaler.fit_transform(X_raw)

    contam = max(0.02, min(0.4, float(contamination)))
    iso = IsolationForest(n_estimators=100, contamination=contam, random_state=42)
    preds = iso.fit_predict(X)  # -1 = anomaly, 1 = normal
    scores = -iso.decision_function(X)  # higher = more anomalous

    anomaly_indices = [int(i) for i, p in enumerate(preds) if p == -1]
    model_id = f"mdl_isolation_forest_{int(time.time() * 1000)}"
    artifact_path = None
    if models_dir is not None:
        models_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = str(models_dir / f"{model_id}.joblib")
        joblib.dump(
            {
                "estimator": iso,
                "scaler": scaler,
                "feature_columns": num_cols,
                "algorithm": "isolation_forest",
                "task_type": "anomaly_detection",
            },
            artifact_path,
        )

    return {
        "model_id": model_id,
        "algorithm": "isolation_forest",
        "task_type": "anomaly_detection",
        "feature_columns": num_cols,
        "anomaly_count": len(anomaly_indices),
        "anomaly_rate": round(len(anomaly_indices) / max(1, len(rows)), 4),
        "anomaly_indices": anomaly_indices,
        "scores": [round(float(s), 4) for s in scores],
        "top_anomalies": [
            {"row_index": i, "anomaly_score": round(float(scores[i]), 4), "row": rows[i]}
            for i in sorted(anomaly_indices, key=lambda idx: scores[idx], reverse=True)[:10]
        ],
        "artifact_path": artifact_path,
        "training_time_ms": round((time.perf_counter() - started) * 1000, 2),
    }

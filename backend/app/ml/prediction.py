from __future__ import annotations

from pathlib import Path
from typing import Any


def resolve_trusted_model_path(models_dir: Path, model_id: str) -> Path:
    if not model_id or "/" in model_id or "\\" in model_id or ".." in model_id:
        raise PermissionError(f'Blocked untrusted model path load for "{model_id}".')
    root = models_dir.resolve()
    safe_name = f"{Path(model_id).name}.joblib"
    candidate = (root / safe_name).resolve()
    if not candidate.is_relative_to(root):
        raise PermissionError(f'Blocked untrusted model path load for "{model_id}".')
    if not candidate.exists():
        raise FileNotFoundError(f'Model artifact "{model_id}" not found inside {root}.')
    return candidate


def predict_from_registry(
    models_dir: Path,
    model_id: str,
    features: dict[str, Any],
) -> dict[str, Any]:
    import joblib
    import pandas as pd

    artifact_path = resolve_trusted_model_path(models_dir, model_id)
    bundle = joblib.load(artifact_path)
    task_type = bundle.get("task_type")

    if task_type == "text_classification":
        text_col = bundle["text_column"]
        text_val = str(features.get(text_col) or features.get("text") or "")
        pred = bundle["pipeline"].predict([text_val])[0]
        probs = bundle["pipeline"].predict_proba([text_val])[0]
        return {
            "model_id": model_id,
            "algorithm": bundle["algorithm"],
            "prediction": str(pred),
            "confidence": round(float(max(probs)), 4),
        }

    cols: list[str] = bundle["feature_columns"]
    df_row = pd.DataFrame([{c: features.get(c) for c in cols}])
    if "pipeline" in bundle:
        raw_pred = bundle["pipeline"].predict(df_row)[0]
    else:
        row_arr = df_row.to_numpy(dtype=float)
        scaled = bundle["scaler"].transform(row_arr)
        raw_pred = bundle["estimator"].predict(scaled)[0]

    pred_val: Any = raw_pred.item() if hasattr(raw_pred, "item") else raw_pred
    if bundle.get("encoder") is not None:
        pred_val = str(bundle["encoder"].inverse_transform([int(pred_val)])[0])

    return {
        "model_id": model_id,
        "algorithm": bundle["algorithm"],
        "prediction": pred_val,
    }

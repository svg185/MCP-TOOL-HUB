from __future__ import annotations

from typing import Any


def evaluate_classification(y_true: Any, y_pred: Any, labels: list[str]) -> dict[str, Any]:
    from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score

    cm = confusion_matrix(y_true, y_pred)
    metrics = {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
    }
    return {"metrics": metrics, "confusion_matrix": {"labels": labels, "matrix": cm.tolist()}}


def evaluate_regression(y_true: Any, y_pred: Any) -> dict[str, float]:
    import numpy as np
    from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

    mse = float(mean_squared_error(y_true, y_pred))
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "mse": round(mse, 4),
        "rmse": round(float(np.sqrt(mse)), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def format_evaluation_markdown(model_meta: dict[str, Any]) -> str:
    metrics = model_meta.get("metrics", {})
    lines = [
        f"# Evaluation Report: {model_meta.get('name', model_meta.get('model_id'))}",
        f"- **Model ID**: {model_meta.get('model_id')}",
        f"- **Algorithm**: {model_meta.get('algorithm')}",
        f"- **Task Type**: {model_meta.get('task_type')}",
        f"- **Version**: v{model_meta.get('version', 1)}",
        "",
        "## Validation Metrics",
    ]
    for k, v in metrics.items():
        lines.append(f"- **{k}**: {v}")
    return "\n".join(lines)

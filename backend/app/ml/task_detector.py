from __future__ import annotations

from typing import Any


def detect_ml_task(
    rows: list[dict[str, Any]],
    target_column: str | None = None,
    user_confirmed_target: bool = False,
) -> dict[str, Any]:
    """
    Automatically infer supervised task type (classification, regression, text_classification)
    or clustering/anomaly when no target is supplied, flagging ambiguous targets.
    """
    if not rows:
        raise ValueError("Cannot detect task on empty dataset.")

    headers = list(rows[0].keys())
    if not target_column:
        text_cols = [
            c
            for c in headers
            if any(isinstance(r.get(c), str) and len(str(r.get(c)).split()) >= 4 for r in rows[:20])
        ]
        return {
            "task_type": "clustering",
            "target_column": None,
            "confidence": 0.72,
            "ambiguous": True,
            "requires_confirmation": True,
            "reason": "No target column selected; defaulting to unsupervised clustering / anomaly analysis.",
            "candidate_targets": headers[-2:] if len(headers) >= 2 else headers,
            "text_columns": text_cols,
        }

    if target_column not in headers:
        raise ValueError(f'Target column "{target_column}" not found.')

    vals = [r.get(target_column) for r in rows if r.get(target_column) is not None and r.get(target_column) != ""]
    if not vals:
        raise ValueError(f'Target column "{target_column}" contains only null values.')

    numeric_vals = [float(v) for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
    unique_count = len({str(v) for v in vals})
    is_numeric = len(numeric_vals) >= len(vals) * 0.9

    # Check if predictors include rich natural language text columns -> text_classification
    feature_cols = [c for c in headers if c != target_column]
    text_feature_cols = []
    for c in feature_cols:
        sample_strs = [str(r.get(c) or "") for r in rows[:25] if isinstance(r.get(c), str)]
        if sample_strs and (sum(len(s.split()) for s in sample_strs) / len(sample_strs)) >= 3.0:
            text_feature_cols.append(c)

    if not is_numeric:
        task_type = "text_classification" if text_feature_cols else "classification"
        return {
            "task_type": task_type,
            "target_column": target_column,
            "confidence": 0.96,
            "ambiguous": False,
            "requires_confirmation": not user_confirmed_target,
            "unique_classes": unique_count,
            "text_columns": text_feature_cols,
            "reason": f'Target "{target_column}" is categorical with {unique_count} unique labels.',
        }

    # Numeric target: integer with few unique values (<= 10 and <= 20% of rows) is ambiguous between classification & regression
    all_int_like = all(float(v).is_integer() for v in numeric_vals)
    ambiguous = all_int_like and 2 <= unique_count <= min(10, max(3, int(len(rows) * 0.25)))
    inferred = "classification" if (ambiguous and unique_count <= 5) else "regression"
    return {
        "task_type": inferred,
        "target_column": target_column,
        "confidence": 0.65 if ambiguous else 0.94,
        "ambiguous": ambiguous,
        "requires_confirmation": ambiguous and not user_confirmed_target,
        "unique_values": unique_count,
        "text_columns": text_feature_cols,
        "reason": (
            f'Target "{target_column}" contains {unique_count} discrete integer values; confirm whether to treat as classification or regression.'
            if ambiguous
            else f'Target "{target_column}" is continuous numeric ({unique_count} unique values).'
        ),
    }

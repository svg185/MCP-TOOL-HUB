from __future__ import annotations

from typing import Any


def extract_feature_importance(estimator: Any, feature_names: list[str]) -> list[dict[str, Any]]:
    raw_weights: list[float] = []
    if hasattr(estimator, "feature_importances_"):
        raw_weights = [float(x) for x in estimator.feature_importances_]
    elif hasattr(estimator, "coef_"):
        coef = estimator.coef_
        if hasattr(coef, "ndim") and coef.ndim > 1:
            raw_weights = [float(sum(abs(coef[r][c]) for r in range(len(coef))) / len(coef)) for c in range(len(coef[0]))]
        else:
            raw_weights = [float(abs(x)) for x in coef]

    if not raw_weights or len(raw_weights) != len(feature_names):
        return [{"feature": f, "importance": round(1.0 / max(1, len(feature_names)), 3)} for f in feature_names]

    max_w = max(1e-6, max(raw_weights))
    ranked = [
        {"feature": f, "importance": round(w / max_w, 3)}
        for f, w in zip(feature_names, raw_weights)
    ]
    ranked.sort(key=lambda item: item["importance"], reverse=True)
    return ranked


def build_grounded_explanation_prompt(model_meta: dict[str, Any], rag_snippets: list[str]) -> str:
    context = "\n\n".join(rag_snippets) if rag_snippets else "No extra documentation retrieved."
    return (
        "Explain the trained ML model strictly using these verified execution metrics and retrieved documentation. "
        "Do NOT invent or modify any metric numbers.\n\n"
        f"Model Metadata: {model_meta}\n\n"
        f"Retrieved Context:\n{context}"
    )

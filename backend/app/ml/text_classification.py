from __future__ import annotations

import time
from pathlib import Path
from typing import Any


def train_text_classifier(
    rows: list[dict[str, Any]],
    text_column: str,
    target_column: str,
    models_dir: Path | None = None,
) -> dict[str, Any]:
    import joblib
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
    from sklearn.model_selection import train_test_split
    from sklearn.naive_bayes import MultinomialNB
    from sklearn.pipeline import Pipeline

    started = time.perf_counter()
    texts = [str(r.get(text_column) or "") for r in rows]
    labels = [str(r.get(target_column) or "") for r in rows]
    if len(texts) < 6 or len(set(labels)) < 2:
        raise ValueError("Text classification requires at least 6 documents and 2 target classes.")

    stratify = labels if all(labels.count(lbl) >= 2 for lbl in set(labels)) else None
    X_train, X_test, y_train, y_test = train_test_split(
        texts, labels, test_size=0.25, random_state=42, stratify=stratify
    )
    pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), stop_words="english")),
            ("nb", MultinomialNB(alpha=1.0)),
        ]
    )
    pipeline.fit(X_train, y_train)
    preds = pipeline.predict(X_test)
    classes = sorted(set(labels))
    cm = confusion_matrix(y_test, preds, labels=classes)

    metrics = {
        "accuracy": round(float(accuracy_score(y_test, preds)), 4),
        "precision": round(float(precision_score(y_test, preds, average="macro", zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, preds, average="macro", zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_test, preds, average="macro", zero_division=0)), 4),
    }

    model_id = f"mdl_tfidf_naive_bayes_{int(time.time() * 1000)}"
    artifact_path = None
    if models_dir is not None:
        models_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = str(models_dir / f"{model_id}.joblib")
        joblib.dump(
            {
                "pipeline": pipeline,
                "text_column": text_column,
                "target_column": target_column,
                "classes": classes,
                "algorithm": "tfidf_naive_bayes",
                "task_type": "text_classification",
                "metrics": metrics,
            },
            artifact_path,
        )

    return {
        "model_id": model_id,
        "algorithm": "tfidf_naive_bayes",
        "task_type": "text_classification",
        "text_column": text_column,
        "target_column": target_column,
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "metrics": metrics,
        "confusion_matrix": {"labels": classes, "matrix": cm.tolist()},
        "artifact_path": artifact_path,
        "training_time_ms": round((time.perf_counter() - started) * 1000, 2),
    }

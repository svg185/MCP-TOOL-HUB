from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from app.ml.classification import build_classifier
from app.ml.data_validator import validate_dataset
from app.ml.evaluation import evaluate_classification, evaluate_regression
from app.ml.explainability import extract_feature_importance
from app.ml.model_registry import ModelRegistryManager
from app.ml.preprocessing import build_sklearn_preprocessor
from app.ml.regression import build_regressor
from app.ml.task_detector import detect_ml_task


def run_automl(
    rows: list[dict[str, Any]],
    target_column: str,
    models_dir: Path,
    dataset_id: str = "custom",
    user_confirmed_target: bool = True,
    feature_columns: list[str] | None = None,
) -> dict[str, Any]:
    """
    Leakage-free AutoML pipeline:
    validate -> task detection -> split -> ColumnTransformer fit on train only ->
    cross-validation + test evaluation -> comparison leaderboard -> persist best model.
    """
    import joblib
    import pandas as pd
    from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import LabelEncoder

    val_report = validate_dataset(rows, target_column=target_column)
    if not val_report["valid"]:
        raise ValueError("; ".join(val_report["errors"]))

    task_info = detect_ml_task(rows, target_column=target_column, user_confirmed_target=user_confirmed_target)
    if task_info.get("requires_confirmation"):
        raise ValueError(task_info["reason"])

    task_type = task_info["task_type"]
    if task_type == "text_classification":
        from app.ml.text_classification import train_text_classifier

        text_col = task_info["text_columns"][0]
        res = train_text_classifier(rows, text_column=text_col, target_column=target_column, models_dir=models_dir)
        return {"task_info": task_info, "best_model": res, "leaderboard": [res]}

    df = pd.DataFrame(rows).dropna(subset=[target_column])
    candidate_features = feature_columns or [c for c in df.columns if c != target_column]
    numeric_cols = [c for c in candidate_features if pd.api.types.is_numeric_dtype(df[c])]
    categorical_cols = [c for c in candidate_features if not pd.api.types.is_numeric_dtype(df[c])]

    if not numeric_cols and not categorical_cols:
        raise ValueError("No usable predictor columns remain.")

    X = df[numeric_cols + categorical_cols]
    encoder = None
    if task_type == "classification":
        encoder = LabelEncoder()
        y = encoder.fit_transform(df[target_column].astype(str))
        counts = pd.Series(y).value_counts()
        stratify = y if len(counts) >= 2 and int(counts.min()) >= 2 and int(len(y) * 0.25) >= len(counts) else None
    else:
        y = df[target_column].astype(float).to_numpy()
        stratify = None

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42, stratify=stratify)

    algos = (
        ["logistic_regression", "decision_tree_classifier", "random_forest_classifier", "knn_classifier", "svm_classifier"]
        if task_type == "classification"
        else ["linear_regression", "decision_tree_regressor", "random_forest_regressor"]
    )

    registry = ModelRegistryManager(models_dir)
    leaderboard: list[dict[str, Any]] = []
    best_entry: dict[str, Any] | None = None
    best_pipe: Pipeline | None = None
    best_score = float("-inf")

    for algo in algos:
        started = time.perf_counter()
        pre = build_sklearn_preprocessor(numeric_cols, categorical_cols)
        est = build_classifier(algo, len(X_train)) if task_type == "classification" else build_regressor(algo)
        pipe = Pipeline([("preprocessor", pre), ("estimator", est)])

        cv_score = None
        if len(X_train) >= 6:
            try:
                if task_type == "classification":
                    min_cls = int(pd.Series(y_train).value_counts().min())
                    n_splits = min(5, max(2, min_cls))
                    if min_cls >= 2:
                        cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
                        cv_score = round(float(cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1_macro").mean()), 4)
                else:
                    cv_score = round(float(cross_val_score(pipe, X_train, y_train, cv=min(5, len(X_train)), scoring="r2").mean()), 4)
            except Exception:
                cv_score = None

        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)
        cm_payload = None
        if task_type == "classification" and encoder is not None:
            ev = evaluate_classification(y_test, preds, list(encoder.classes_))
            metrics = ev["metrics"]
            cm_payload = ev["confusion_matrix"]
            primary = metrics["f1_score"]
        else:
            metrics = evaluate_regression(y_test, preds)
            primary = metrics["r2"]

        model_id = f"mdl_automl_{algo}_{int(time.time() * 1000)}"
        try:
            transformed_names = list(pipe.named_steps["preprocessor"].get_feature_names_out())
        except Exception:
            transformed_names = numeric_cols + categorical_cols

        entry = {
            "model_id": model_id,
            "dataset_id": dataset_id,
            "algorithm": algo,
            "task_type": task_type,
            "target_column": target_column,
            "feature_columns": numeric_cols + categorical_cols,
            "cv_score": cv_score,
            "metrics": metrics,
            "confusion_matrix": cm_payload,
            "feature_importance": extract_feature_importance(pipe.named_steps["estimator"], transformed_names),
            "training_time_ms": round((time.perf_counter() - started) * 1000, 2),
        }
        leaderboard.append(entry)
        if primary > best_score:
            best_score = primary
            best_entry = entry
            best_pipe = pipe

    if best_entry is not None and best_pipe is not None:
        artifact_path = models_dir / f"{best_entry['model_id']}.joblib"
        models_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(
            {
                "pipeline": best_pipe,
                "encoder": encoder,
                "feature_columns": best_entry["feature_columns"],
                "algorithm": best_entry["algorithm"],
                "task_type": task_type,
                "metrics": best_entry["metrics"],
            },
            artifact_path,
        )
        best_entry["artifact_path"] = str(artifact_path)
        best_entry = registry.register(best_entry)

    leaderboard.sort(
        key=lambda e: e["metrics"].get("f1_score", e["metrics"].get("r2", 0.0)),
        reverse=True,
    )
    return {
        "task_info": task_info,
        "validation": val_report,
        "recommended_model": best_entry,
        "leaderboard": leaderboard,
    }

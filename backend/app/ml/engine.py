from __future__ import annotations

import time
from pathlib import Path
from typing import Any

SUPPORTED_ALGORITHMS: dict[str, str] = {
    "logistic_regression": "classification",
    "decision_tree_classifier": "classification",
    "random_forest_classifier": "classification",
    "knn_classifier": "classification",
    "svm_classifier": "classification",
    "linear_regression": "regression",
    "decision_tree_regressor": "regression",
    "random_forest_regressor": "regression",
    "kmeans_clustering": "clustering",
    "dbscan_clustering": "clustering",
    "hierarchical_clustering": "clustering",
}


def profile_dataframe(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute descriptive stats, missing counts, duplicates, and IQR outliers."""
    if not rows:
        return {"row_count": 0, "column_count": 0, "missing_total": 0, "duplicate_count": 0, "columns": []}

    headers = list(rows[0].keys())
    seen: set[tuple[Any, ...]] = set()
    duplicates = 0
    for row in rows:
        sig = tuple(row.get(h) for h in headers)
        if sig in seen:
            duplicates += 1
        else:
            seen.add(sig)

    missing_total = 0
    col_reports: list[dict[str, Any]] = []
    for col in headers:
        vals = [r.get(col) for r in rows]
        non_null = [v for v in vals if v is not None and v != ""]
        missing = len(vals) - len(non_null)
        missing_total += missing
        nums = [float(v) for v in non_null if isinstance(v, (int, float))]
        if nums and len(nums) >= len(non_null) * 0.8:
            nums_sorted = sorted(nums)
            mean = sum(nums) / len(nums)
            q1 = nums_sorted[len(nums_sorted) // 4]
            q3 = nums_sorted[(3 * len(nums_sorted)) // 4]
            iqr = q3 - q1
            low, high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outliers = sum(1 for v in nums if v < low or v > high)
            col_reports.append(
                {
                    "name": col,
                    "dtype": "numeric",
                    "missing": missing,
                    "mean": round(mean, 4),
                    "min": nums_sorted[0],
                    "max": nums_sorted[-1],
                    "outliers": outliers,
                }
            )
        else:
            col_reports.append(
                {
                    "name": col,
                    "dtype": "categorical",
                    "missing": missing,
                    "unique": len({str(v) for v in non_null}),
                }
            )

    return {
        "row_count": len(rows),
        "column_count": len(headers),
        "missing_total": missing_total,
        "duplicate_count": duplicates,
        "columns": col_reports,
    }


def train_sklearn_model(
    rows: list[dict[str, Any]],
    algorithm: str,
    target_column: str,
    models_dir: Path,
    model_name: str | None = None,
) -> dict[str, Any]:
    """Train a Scikit-learn estimator with Joblib persistence."""
    if algorithm not in SUPPORTED_ALGORITHMS:
        raise ValueError(f"Unsupported algorithm: {algorithm}")

    import joblib
    import numpy as np
    import pandas as pd
    from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
    from sklearn.linear_model import LinearRegression, LogisticRegression
    from sklearn.metrics import (
        accuracy_score,
        confusion_matrix,
        f1_score,
        mean_absolute_error,
        mean_squared_error,
        precision_score,
        r2_score,
        recall_score,
        silhouette_score,
    )
    from sklearn.model_selection import train_test_split
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.preprocessing import LabelEncoder, StandardScaler
    from sklearn.svm import SVC
    from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

    started = time.perf_counter()
    df = pd.DataFrame(rows)
    feature_cols = [c for c in df.columns if c != target_column and pd.api.types.is_numeric_dtype(df[c])]
    if not feature_cols:
        raise ValueError("At least one numeric feature column is required.")

    X = df[feature_cols].fillna(df[feature_cols].mean()).to_numpy(dtype=float)
    scaler = StandardScaler()
    task_type = SUPPORTED_ALGORITHMS[algorithm]
    model_id = f"mdl_{algorithm}_{int(time.time() * 1000)}"

    metrics: dict[str, Any] = {}
    cm_payload = None
    encoder = None

    if task_type == "clustering":
        X_scaled = scaler.fit_transform(X)
        if algorithm == "kmeans_clustering":
            estimator = KMeans(n_clusters=3, random_state=42, n_init="auto")
            labels = estimator.fit_predict(X_scaled)
            metrics["inertia"] = round(float(estimator.inertia_), 3)
        elif algorithm == "dbscan_clustering":
            estimator = DBSCAN(eps=0.9, min_samples=2)
            labels = estimator.fit_predict(X_scaled)
            metrics["noise_points"] = int(np.sum(labels == -1))
        else:
            estimator = AgglomerativeClustering(n_clusters=3)
            labels = estimator.fit_predict(X_scaled)

        unique_clusters = {int(c) for c in labels if c >= 0}
        metrics["cluster_count"] = len(unique_clusters)
        if len(unique_clusters) >= 2:
            valid = labels >= 0
            metrics["silhouette_score"] = round(float(silhouette_score(X_scaled[valid], labels[valid])), 4)
        else:
            metrics["silhouette_score"] = 0.0
        train_n, test_n = len(X_scaled), 0
    else:
        y_raw = df[target_column]
        if task_type == "classification":
            encoder = LabelEncoder()
            y = encoder.fit_transform(y_raw.astype(str))
        else:
            y = y_raw.astype(float).to_numpy()

        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42)
        X_train_s = scaler.fit_transform(X_train)
        X_test_s = scaler.transform(X_test)
        train_n, test_n = len(X_train_s), len(X_test_s)

        if algorithm == "logistic_regression":
            estimator = LogisticRegression(max_iter=500, random_state=42)
        elif algorithm == "decision_tree_classifier":
            estimator = DecisionTreeClassifier(max_depth=5, random_state=42)
        elif algorithm == "random_forest_classifier":
            estimator = RandomForestClassifier(n_estimators=50, random_state=42)
        elif algorithm == "knn_classifier":
            estimator = KNeighborsClassifier(n_neighbors=min(5, len(X_train_s)))
        elif algorithm == "svm_classifier":
            estimator = SVC(kernel="rbf", probability=True, random_state=42)
        elif algorithm == "linear_regression":
            estimator = LinearRegression()
        elif algorithm == "decision_tree_regressor":
            estimator = DecisionTreeRegressor(max_depth=5, random_state=42)
        else:
            estimator = RandomForestRegressor(n_estimators=50, random_state=42)

        estimator.fit(X_train_s, y_train)
        preds = estimator.predict(X_test_s)

        if task_type == "classification":
            metrics = {
                "accuracy": round(float(accuracy_score(y_test, preds)), 4),
                "precision": round(float(precision_score(y_test, preds, average="macro", zero_division=0)), 4),
                "recall": round(float(recall_score(y_test, preds, average="macro", zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_test, preds, average="macro", zero_division=0)), 4),
            }
            cm = confusion_matrix(y_test, preds)
            cm_payload = {"labels": list(encoder.classes_), "matrix": cm.tolist()}
        else:
            mse = float(mean_squared_error(y_test, preds))
            metrics = {
                "mae": round(float(mean_absolute_error(y_test, preds)), 4),
                "mse": round(mse, 4),
                "rmse": round(float(np.sqrt(mse)), 4),
                "r2": round(float(r2_score(y_test, preds)), 4),
            }

    models_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = models_dir / f"{model_id}.joblib"
    joblib.dump(
        {
            "estimator": estimator,
            "scaler": scaler,
            "encoder": encoder,
            "feature_columns": feature_cols,
            "task_type": task_type,
            "algorithm": algorithm,
            "metrics": metrics,
        },
        artifact_path,
    )

    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    return {
        "model_id": model_id,
        "name": model_name or f"{algorithm}",
        "algorithm": algorithm,
        "task_type": task_type,
        "feature_columns": feature_cols,
        "train_samples": train_n,
        "test_samples": test_n,
        "training_time_ms": elapsed_ms,
        "metrics": metrics,
        "confusion_matrix": cm_payload,
        "artifact_path": str(artifact_path),
    }


def predict_saved_model(artifact_path: Path, features: dict[str, float]) -> dict[str, Any]:
    import joblib
    import numpy as np

    bundle = joblib.load(artifact_path)
    cols: list[str] = bundle["feature_columns"]
    row = np.array([[float(features.get(c, 0.0)) for c in cols]], dtype=float)
    scaled = bundle["scaler"].transform(row)
    pred = bundle["estimator"].predict(scaled)[0]
    if bundle.get("encoder") is not None:
        pred = bundle["encoder"].inverse_transform([int(pred)])[0]
    return {"prediction": pred.item() if hasattr(pred, "item") else pred, "algorithm": bundle["algorithm"]}


def evaluate_saved_model(artifact_path: Path) -> dict[str, Any]:
    import joblib

    bundle = joblib.load(artifact_path)
    return {
        "algorithm": bundle["algorithm"],
        "task_type": bundle["task_type"],
        "feature_columns": bundle["feature_columns"],
        "metrics": bundle["metrics"],
    }

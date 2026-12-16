from __future__ import annotations

import time
from typing import Any

CLUSTERING_ALGORITHMS = {
    "kmeans_clustering",
    "dbscan_clustering",
    "hierarchical_clustering",
}


def run_clustering(
    rows: list[dict[str, Any]],
    algorithm: str = "kmeans_clustering",
    n_clusters: int = 3,
    eps: float = 0.9,
) -> dict[str, Any]:
    import numpy as np
    import pandas as pd
    from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans
    from sklearn.metrics import silhouette_score
    from sklearn.preprocessing import StandardScaler

    started = time.perf_counter()
    df = pd.DataFrame(rows)
    num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c])]
    if not num_cols:
        raise ValueError("Clustering requires at least one numeric feature column.")

    X = StandardScaler().fit_transform(df[num_cols].fillna(df[num_cols].mean()).to_numpy(dtype=float))
    metrics: dict[str, Any] = {}

    if algorithm == "kmeans_clustering":
        est = KMeans(n_clusters=min(n_clusters, len(X)), random_state=42, n_init="auto")
        labels = est.fit_predict(X)
        metrics["inertia"] = round(float(est.inertia_), 3)
    elif algorithm == "dbscan_clustering":
        est = DBSCAN(eps=eps, min_samples=2)
        labels = est.fit_predict(X)
        metrics["noise_points"] = int(np.sum(labels == -1))
    elif algorithm == "hierarchical_clustering":
        est = AgglomerativeClustering(n_clusters=min(n_clusters, len(X)))
        labels = est.fit_predict(X)
    else:
        raise ValueError(f"Unsupported clustering algorithm: {algorithm}")

    valid = labels >= 0
    unique_clusters = {int(c) for c in labels if c >= 0}
    metrics["cluster_count"] = len(unique_clusters)
    metrics["silhouette_score"] = (
        round(float(silhouette_score(X[valid], labels[valid])), 4) if len(unique_clusters) >= 2 else 0.0
    )
    return {
        "algorithm": algorithm,
        "task_type": "clustering",
        "feature_columns": num_cols,
        "metrics": metrics,
        "assignments": [int(c) for c in labels],
        "training_time_ms": round((time.perf_counter() - started) * 1000, 2),
    }

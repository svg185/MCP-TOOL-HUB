from __future__ import annotations

from typing import Any

CLASSIFICATION_ALGORITHMS = {
    "logistic_regression",
    "decision_tree_classifier",
    "random_forest_classifier",
    "knn_classifier",
    "svm_classifier",
}


def build_classifier(algorithm: str, train_len: int, class_weight: str | None = "balanced") -> Any:
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.svm import SVC
    from sklearn.tree import DecisionTreeClassifier

    if algorithm == "logistic_regression":
        return LogisticRegression(max_iter=800, class_weight=class_weight, random_state=42)
    if algorithm == "decision_tree_classifier":
        return DecisionTreeClassifier(max_depth=6, class_weight=class_weight, random_state=42)
    if algorithm == "random_forest_classifier":
        return RandomForestClassifier(n_estimators=80, class_weight=class_weight, random_state=42)
    if algorithm == "knn_classifier":
        return KNeighborsClassifier(n_neighbors=max(1, min(5, train_len)))
    if algorithm == "svm_classifier":
        return SVC(kernel="rbf", probability=True, class_weight=class_weight, random_state=42)
    raise ValueError(f"Unsupported classification algorithm: {algorithm}")

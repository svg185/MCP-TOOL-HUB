from __future__ import annotations

from typing import Any

REGRESSION_ALGORITHMS = {
    "linear_regression",
    "decision_tree_regressor",
    "random_forest_regressor",
}


def build_regressor(algorithm: str) -> Any:
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.linear_model import LinearRegression
    from sklearn.tree import DecisionTreeRegressor

    if algorithm == "linear_regression":
        return LinearRegression()
    if algorithm == "decision_tree_regressor":
        return DecisionTreeRegressor(max_depth=6, random_state=42)
    if algorithm == "random_forest_regressor":
        return RandomForestRegressor(n_estimators=80, random_state=42)
    raise ValueError(f"Unsupported regression algorithm: {algorithm}")

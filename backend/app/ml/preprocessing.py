from __future__ import annotations

from typing import Any


def preprocess_rows(
    rows: list[dict[str, Any]],
    strategy: str = "mean",
    drop_duplicates: bool = True,
    clip_outliers: bool = False,
) -> dict[str, Any]:
    """Deterministic row cleaning without target leakage."""
    if not rows:
        return {"rows": [], "values_imputed": 0, "duplicates_removed": 0, "outliers_clipped": 0}

    headers = list(rows[0].keys())
    working = [dict(r) for r in rows]

    duplicates_removed = 0
    if drop_duplicates:
        seen: set[tuple[Any, ...]] = set()
        deduped = []
        for r in working:
            sig = tuple(r.get(h) for h in headers)
            if sig in seen:
                duplicates_removed += 1
            else:
                seen.add(sig)
                deduped.append(r)
        working = deduped

    values_imputed = 0
    rows_removed = 0
    if strategy == "drop":
        kept = [r for r in working if all(r.get(h) is not None and r.get(h) != "" for h in headers)]
        rows_removed = len(working) - len(kept)
        working = kept
    else:
        for h in headers:
            non_null = [r.get(h) for r in working if r.get(h) is not None and r.get(h) != ""]
            nums = sorted(
                float(v) for v in non_null if isinstance(v, (int, float)) and not isinstance(v, bool)
            )
            if nums and len(nums) >= len(non_null) * 0.8:
                fill_val = (
                    nums[len(nums) // 2]
                    if strategy == "median"
                    else round(sum(nums) / len(nums), 4)
                )
            else:
                counts: dict[str, int] = {}
                for v in non_null:
                    s = str(v)
                    counts[s] = counts.get(s, 0) + 1
                fill_val = max(counts, key=counts.get) if counts else "unknown"

            for r in working:
                if r.get(h) is None or r.get(h) == "":
                    r[h] = fill_val
                    values_imputed += 1

    outliers_clipped = 0
    if clip_outliers and working:
        for h in headers:
            nums = sorted(
                float(r[h])
                for r in working
                if isinstance(r.get(h), (int, float)) and not isinstance(r.get(h), bool)
            )
            if len(nums) >= 4:
                q1 = nums[len(nums) // 4]
                q3 = nums[(3 * len(nums)) // 4]
                iqr = q3 - q1
                low, high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
                for r in working:
                    v = r.get(h)
                    if isinstance(v, (int, float)) and not isinstance(v, bool):
                        fv = float(v)
                        if fv < low:
                            r[h] = round(low, 4)
                            outliers_clipped += 1
                        elif fv > high:
                            r[h] = round(high, 4)
                            outliers_clipped += 1

    return {
        "rows": working,
        "values_imputed": values_imputed,
        "rows_removed": rows_removed,
        "duplicates_removed": duplicates_removed,
        "outliers_clipped": outliers_clipped,
    }


def build_sklearn_preprocessor(numeric_cols: list[str], categorical_cols: list[str]):
    """Build leakage-safe scikit-learn ColumnTransformer for numeric + categorical pipelines."""
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler

    transformers = []
    if numeric_cols:
        transformers.append(
            (
                "num",
                Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]),
                numeric_cols,
            )
        )
    if categorical_cols:
        transformers.append(
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]
                ),
                categorical_cols,
            )
        )
    return ColumnTransformer(transformers=transformers, remainder="drop")

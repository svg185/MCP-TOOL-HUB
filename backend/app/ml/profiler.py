from __future__ import annotations

import math
from typing import Any


def profile_dataset(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute descriptive stats, missing counts, duplicates, IQR outliers, and Pearson correlations."""
    if not rows:
        return {
            "row_count": 0,
            "column_count": 0,
            "missing_total": 0,
            "duplicate_count": 0,
            "columns": [],
            "correlations": [],
        }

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
    numeric_series: dict[str, list[float | None]] = {}

    for col in headers:
        vals = [r.get(col) for r in rows]
        non_null = [v for v in vals if v is not None and v != ""]
        missing = len(vals) - len(non_null)
        missing_total += missing
        nums = [float(v) for v in non_null if isinstance(v, (int, float)) and not isinstance(v, bool)]

        if nums and len(nums) >= len(non_null) * 0.8:
            nums_sorted = sorted(nums)
            mean = sum(nums) / len(nums)
            var = sum((v - mean) ** 2 for v in nums) / max(1, len(nums))
            q1 = nums_sorted[len(nums_sorted) // 4]
            q3 = nums_sorted[(3 * len(nums_sorted)) // 4]
            median = nums_sorted[len(nums_sorted) // 2]
            iqr = q3 - q1
            low, high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outliers = sum(1 for v in nums if v < low or v > high)
            numeric_series[col] = [
                float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None for v in vals
            ]
            col_reports.append(
                {
                    "name": col,
                    "dtype": "numeric",
                    "missing": missing,
                    "unique": len({str(v) for v in non_null}),
                    "mean": round(mean, 4),
                    "std": round(math.sqrt(var), 4),
                    "median": round(median, 4),
                    "min": nums_sorted[0],
                    "max": nums_sorted[-1],
                    "q1": round(q1, 4),
                    "q3": round(q3, 4),
                    "lower_bound": round(low, 4),
                    "upper_bound": round(high, 4),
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

    correlations: list[dict[str, Any]] = []
    num_cols = list(numeric_series.keys())
    for i in range(len(num_cols)):
        for j in range(i + 1, len(num_cols)):
            a, b = num_cols[i], num_cols[j]
            pairs = [
                (x, y)
                for x, y in zip(numeric_series[a], numeric_series[b])
                if x is not None and y is not None
            ]
            if len(pairs) >= 3:
                xs = [p[0] for p in pairs]
                ys = [p[1] for p in pairs]
                mx = sum(xs) / len(xs)
                my = sum(ys) / len(ys)
                num = sum((x - mx) * (y - my) for x, y in pairs)
                den = math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys))
                corr = round(num / den, 4) if den > 0 else 0.0
                correlations.append({"col_a": a, "col_b": b, "value": corr})

    correlations.sort(key=lambda c: abs(c["value"]), reverse=True)
    return {
        "row_count": len(rows),
        "column_count": len(headers),
        "missing_total": missing_total,
        "duplicate_count": duplicates,
        "columns": col_reports,
        "correlations": correlations[:10],
    }

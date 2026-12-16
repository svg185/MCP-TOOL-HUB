from __future__ import annotations

import math
from typing import Any


def engineer_features(
    rows: list[dict[str, Any]],
    target_column: str | None = None,
    operations: list[str] | None = None,
) -> dict[str, Any]:
    """Generate polynomial/ratio/interaction/log1p engineered features safely."""
    if not rows:
        return {"rows": [], "added_columns": []}

    ops = set(operations or ["interactions", "ratios"])
    headers = list(rows[0].keys())
    numeric_cols = [
        h
        for h in headers
        if h != target_column
        and all(
            isinstance(r.get(h), (int, float)) and not isinstance(r.get(h), bool)
            for r in rows
            if r.get(h) is not None
        )
    ]

    added: list[str] = []
    out_rows = [dict(r) for r in rows]

    if "interactions" in ops and len(numeric_cols) >= 2:
        a, b = numeric_cols[0], numeric_cols[1]
        name = f"{a}_x_{b}"
        for r in out_rows:
            r[name] = round(float(r.get(a) or 0) * float(r.get(b) or 0), 4)
        added.append(name)

    if "ratios" in ops and len(numeric_cols) >= 2:
        a, b = numeric_cols[0], numeric_cols[1]
        name = f"{a}_per_{b}"
        for r in out_rows:
            denom = float(r.get(b) or 0)
            r[name] = round(float(r.get(a) or 0) / (denom if abs(denom) > 1e-6 else 1.0), 4)
        added.append(name)

    if "squared" in ops and numeric_cols:
        a = numeric_cols[0]
        name = f"{a}_sq"
        for r in out_rows:
            val = float(r.get(a) or 0)
            r[name] = round(val * val, 4)
        added.append(name)

    if "log1p" in ops and numeric_cols:
        a = numeric_cols[0]
        if all(float(r.get(a) or 0) >= 0 for r in out_rows):
            name = f"{a}_log1p"
            for r in out_rows:
                r[name] = round(math.log1p(max(0.0, float(r.get(a) or 0))), 4)
            added.append(name)

    return {"rows": out_rows, "added_columns": added}

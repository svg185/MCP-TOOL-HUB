from __future__ import annotations

from typing import Any


def build_visualization_payload(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Produce chart-ready numeric histogram buckets and class/value counts."""
    if not rows:
        return {"histograms": [], "categorical_counts": []}

    headers = list(rows[0].keys())
    histograms: list[dict[str, Any]] = []
    categorical_counts: list[dict[str, Any]] = []

    for col in headers:
        non_null = [r.get(col) for r in rows if r.get(col) is not None and r.get(col) != ""]
        nums = sorted(float(v) for v in non_null if isinstance(v, (int, float)) and not isinstance(v, bool))
        if nums and len(nums) >= len(non_null) * 0.8 and len(histograms) < 4:
            lo, hi = nums[0], nums[-1]
            span = (hi - lo) or 1.0
            bins = []
            for b in range(5):
                b_lo = lo + (span * b) / 5.0
                b_hi = lo + (span * (b + 1)) / 5.0
                cnt = sum(1 for v in nums if (b_lo <= v <= b_hi if b == 4 else b_lo <= v < b_hi))
                bins.append({"range": f"{b_lo:.1f}-{b_hi:.1f}", "count": cnt})
            histograms.append({"column": col, "bins": bins})
        elif len(categorical_counts) < 3:
            freq: dict[str, int] = {}
            for v in non_null:
                key = str(v)
                freq[key] = freq.get(key, 0) + 1
            categorical_counts.append(
                {
                    "column": col,
                    "counts": [{"label": k, "count": c} for k, c in sorted(freq.items())[:12]],
                }
            )

    return {"histograms": histograms, "categorical_counts": categorical_counts}

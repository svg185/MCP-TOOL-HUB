from __future__ import annotations

from typing import Any


def validate_dataset(
    rows: list[dict[str, Any]],
    target_column: str | None = None,
    min_rows: int = 8,
) -> dict[str, Any]:
    """Validate dataset structure, schema consistency, target existence, and suitability for ML."""
    errors: list[str] = []
    warnings: list[str] = []

    if not isinstance(rows, list) or len(rows) == 0:
        return {
            "valid": False,
            "errors": ["Dataset must be a non-empty list of row objects."],
            "warnings": [],
            "row_count": 0,
            "column_count": 0,
        }

    headers = list(rows[0].keys())
    if len(headers) < 1:
        errors.append("Dataset contains zero columns.")

    if len(rows) < min_rows:
        warnings.append(f"Dataset has only {len(rows)} rows (recommended >= {min_rows} for split evaluation).")

    constant_columns: list[str] = []
    for col in headers:
        non_null = [r.get(col) for r in rows if r.get(col) is not None and r.get(col) != ""]
        if len(non_null) == 0:
            errors.append(f'Column "{col}" has 100% missing values.')
        elif len({str(v) for v in non_null}) <= 1:
            constant_columns.append(col)

    if constant_columns:
        warnings.append(f"Zero-variance columns detected: {', '.join(constant_columns)}.")

    if target_column is not None and target_column != "":
        if target_column not in headers:
            errors.append(f'Target column "{target_column}" does not exist in dataset.')
        else:
            target_vals = [r.get(target_column) for r in rows if r.get(target_column) is not None and r.get(target_column) != ""]
            if len({str(v) for v in target_vals}) < 2:
                errors.append(f'Target column "{target_column}" must contain at least 2 distinct values.')

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "row_count": len(rows),
        "column_count": len(headers),
        "columns": headers,
        "constant_columns": constant_columns,
    }

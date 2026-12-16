from __future__ import annotations

from typing import Any

from app.config import settings
from app.mcp_server.registry import RegisteredTool, ToolRegistry
from app.ml.anomaly_detection import detect_anomalies_isolation_forest
from app.ml.automl_engine import run_automl
from app.ml.clustering import run_clustering
from app.ml.data_validator import validate_dataset
from app.ml.engine import evaluate_saved_model, train_sklearn_model
from app.ml.model_registry import ModelRegistryManager
from app.ml.prediction import predict_from_registry, resolve_trusted_model_path
from app.ml.preprocessing import preprocess_rows
from app.ml.profiler import profile_dataset
from app.ml.task_detector import detect_ml_task
from app.security.permissions import PermissionLevel


def _require_rows(args: dict[str, Any]) -> list[dict[str, Any]]:
    rows = args.get("rows")
    if not isinstance(rows, list) or len(rows) == 0:
        raise ValueError('"rows" must be a non-empty list of JSON row objects.')
    return rows


async def handle_ml_analyze_dataset(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    target = args.get("target_column")
    return {
        "validation": validate_dataset(rows, target_column=target),
        "profile": profile_dataset(rows),
    }


async def handle_ml_profile_dataset(args: dict[str, Any]) -> dict[str, Any]:
    return profile_dataset(_require_rows(args))


async def handle_ml_preprocess_dataset(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    return preprocess_rows(
        rows,
        strategy=str(args.get("strategy") or "mean"),
        drop_duplicates=bool(args.get("drop_duplicates", True)),
        clip_outliers=bool(args.get("clip_outliers", False)),
    )


async def handle_ml_detect_task_type(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    return detect_ml_task(
        rows,
        target_column=args.get("target_column"),
        user_confirmed_target=bool(args.get("user_confirmed_target", False)),
    )


async def handle_ml_train_model(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    target = str(args.get("target_column") or "").strip()
    if not target:
        raise ValueError('"target_column" is required.')
    algo = str(args.get("algorithm") or "random_forest_classifier")
    res = train_sklearn_model(
        rows=rows,
        algorithm=algo,
        target_column=target,
        models_dir=settings.models_dir,
        model_name=args.get("model_name"),
    )
    ModelRegistryManager(settings.models_dir).register(res)
    return res


async def handle_ml_train_automl(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    target = str(args.get("target_column") or "").strip()
    if not target:
        raise ValueError('"target_column" is required.')
    return run_automl(
        rows=rows,
        target_column=target,
        models_dir=settings.models_dir,
        dataset_id=str(args.get("dataset_id") or "custom"),
        user_confirmed_target=bool(args.get("user_confirmed_target", True)),
    )


async def handle_ml_compare_models(_args: dict[str, Any]) -> dict[str, Any]:
    models = ModelRegistryManager(settings.models_dir).list_models()
    return {"total_models": len(models), "models": models}


async def handle_ml_evaluate_model(args: dict[str, Any]) -> dict[str, Any]:
    model_id = str(args.get("model_id") or "").strip()
    if not model_id:
        raise ValueError('"model_id" is required.')
    artifact = resolve_trusted_model_path(settings.models_dir, model_id)
    return evaluate_saved_model(artifact)


async def handle_ml_predict(args: dict[str, Any]) -> dict[str, Any]:
    model_id = str(args.get("model_id") or "").strip()
    features = args.get("features")
    if not model_id or not isinstance(features, dict):
        raise ValueError('"model_id" and "features" object are required.')
    return predict_from_registry(settings.models_dir, model_id, features)


async def handle_ml_detect_anomalies(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    contamination = float(args.get("contamination", 0.1))
    return detect_anomalies_isolation_forest(rows, contamination=contamination, models_dir=settings.models_dir)


async def handle_ml_cluster_dataset(args: dict[str, Any]) -> dict[str, Any]:
    rows = _require_rows(args)
    return run_clustering(
        rows,
        algorithm=str(args.get("algorithm") or "kmeans_clustering"),
        n_clusters=int(args.get("n_clusters", 3)),
    )


async def handle_ml_feature_importance(args: dict[str, Any]) -> dict[str, Any]:
    model_id = str(args.get("model_id") or "").strip()
    entry = ModelRegistryManager(settings.models_dir).get_model(model_id)
    if not entry:
        raise FileNotFoundError(f'Model "{model_id}" not found in registry.')
    return {"model_id": model_id, "feature_importance": entry.get("feature_importance", [])}


async def handle_ml_list_models(_args: dict[str, Any]) -> dict[str, Any]:
    models = ModelRegistryManager(settings.models_dir).list_models()
    return {"count": len(models), "models": models}


async def handle_ml_get_model_details(args: dict[str, Any]) -> dict[str, Any]:
    model_id = str(args.get("model_id") or "").strip()
    entry = ModelRegistryManager(settings.models_dir).get_model(model_id)
    if not entry:
        raise FileNotFoundError(f'Model "{model_id}" not found in registry.')
    return entry


def register_ml_tools(registry: ToolRegistry) -> None:
    specs = [
        ("ml_analyze_dataset", "Validate schema and profile dataset columns, missingness, and correlations.", PermissionLevel.READ_ONLY, {"rows": {"type": "array"}, "target_column": {"type": "string"}}, ["rows"], handle_ml_analyze_dataset),
        ("ml_profile_dataset", "Profile numeric moments, IQR outliers, and duplicate counts.", PermissionLevel.READ_ONLY, {"rows": {"type": "array"}}, ["rows"], handle_ml_profile_dataset),
        ("ml_preprocess_dataset", "Impute missing values, drop duplicates, and optionally clip IQR outliers.", PermissionLevel.WORKSPACE_WRITE, {"rows": {"type": "array"}, "strategy": {"type": "string"}}, ["rows"], handle_ml_preprocess_dataset),
        ("ml_detect_task_type", "Infer ML task type and ambiguity check for target column.", PermissionLevel.READ_ONLY, {"rows": {"type": "array"}, "target_column": {"type": "string"}}, ["rows"], handle_ml_detect_task_type),
        ("ml_train_model", "Train and save a Scikit-learn classification or regression model.", PermissionLevel.WORKSPACE_WRITE, {"rows": {"type": "array"}, "target_column": {"type": "string"}, "algorithm": {"type": "string"}}, ["rows", "target_column"], handle_ml_train_model),
        ("ml_train_automl", "Run leakage-free AutoML across compatible models with CV and leaderboard ranking.", PermissionLevel.WORKSPACE_WRITE, {"rows": {"type": "array"}, "target_column": {"type": "string"}}, ["rows", "target_column"], handle_ml_train_automl),
        ("ml_compare_models", "Compare trained models in the versioned registry.", PermissionLevel.READ_ONLY, {}, [], handle_ml_compare_models),
        ("ml_evaluate_model", "Inspect stored validation metrics for a saved model.", PermissionLevel.READ_ONLY, {"model_id": {"type": "string"}}, ["model_id"], handle_ml_evaluate_model),
        ("ml_predict", "Run inference from a trusted saved model artifact.", PermissionLevel.READ_ONLY, {"model_id": {"type": "string"}, "features": {"type": "object"}}, ["model_id", "features"], handle_ml_predict),
        ("ml_detect_anomalies", "Run Isolation Forest anomaly detection on numeric rows.", PermissionLevel.WORKSPACE_WRITE, {"rows": {"type": "array"}, "contamination": {"type": "number"}}, ["rows"], handle_ml_detect_anomalies),
        ("ml_cluster_dataset", "Run K-Means, DBSCAN, or Hierarchical clustering.", PermissionLevel.WORKSPACE_WRITE, {"rows": {"type": "array"}, "algorithm": {"type": "string"}}, ["rows"], handle_ml_cluster_dataset),
        ("ml_feature_importance", "Return normalized feature importance weights for a registered model.", PermissionLevel.READ_ONLY, {"model_id": {"type": "string"}}, ["model_id"], handle_ml_feature_importance),
        ("ml_list_models", "List all versioned ML models in the registry.", PermissionLevel.READ_ONLY, {}, [], handle_ml_list_models),
        ("ml_get_model_details", "Get full metadata, config, and metrics for a specific model.", PermissionLevel.READ_ONLY, {"model_id": {"type": "string"}}, ["model_id"], handle_ml_get_model_details),
    ]
    for name, desc, perm, props, req, handler in specs:
        registry.register(
            RegisteredTool(
                name=name,
                category="ml",
                description=desc,
                permission=perm,
                input_schema={"type": "object", "properties": props, "required": req},
                handler=handler,
            )
        )

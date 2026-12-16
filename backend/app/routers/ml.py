from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import settings
from app.ml.anomaly_detection import detect_anomalies_isolation_forest
from app.ml.automl_engine import run_automl
from app.ml.clustering import run_clustering
from app.ml.data_validator import validate_dataset
from app.ml.engine import (
    SUPPORTED_ALGORITHMS,
    evaluate_saved_model,
    train_sklearn_model,
)
from app.ml.feature_engineering import engineer_features
from app.ml.model_registry import ModelRegistryManager
from app.ml.prediction import predict_from_registry, resolve_trusted_model_path
from app.ml.preprocessing import preprocess_rows
from app.ml.profiler import profile_dataset
from app.ml.task_detector import detect_ml_task
from app.ml.text_classification import train_text_classifier

router = APIRouter(prefix="/api/ml", tags=["Machine Learning"])


class TrainRequest(BaseModel):
    rows: list[dict[str, Any]]
    algorithm: str = Field(default="logistic_regression")
    target_column: str
    model_name: str | None = None


class AutoMlRequest(BaseModel):
    rows: list[dict[str, Any]]
    target_column: str
    dataset_id: str = Field(default="custom")
    user_confirmed_target: bool = Field(default=True)
    feature_columns: list[str] | None = None


class AnomalyRequest(BaseModel):
    rows: list[dict[str, Any]]
    contamination: float = Field(default=0.1, ge=0.02, le=0.4)


class TextTrainRequest(BaseModel):
    rows: list[dict[str, Any]]
    text_column: str
    target_column: str


class PredictRequest(BaseModel):
    model_id: str
    features: dict[str, Any]


@router.get("/algorithms")
async def list_algorithms():
    return {
        "algorithms": {
            **SUPPORTED_ALGORITHMS,
            "isolation_forest": "anomaly_detection",
            "tfidf_naive_bayes": "text_classification",
        }
    }


@router.post("/validate")
async def validate_rows(rows: list[dict[str, Any]], target_column: str | None = None):
    return validate_dataset(rows, target_column=target_column)


@router.post("/profile")
async def profile_rows(rows: list[dict[str, Any]]):
    return profile_dataset(rows)


@router.post("/detect-task")
async def detect_task(
    rows: list[dict[str, Any]],
    target_column: str | None = None,
    user_confirmed_target: bool = False,
):
    return detect_ml_task(rows, target_column=target_column, user_confirmed_target=user_confirmed_target)


@router.post("/preprocess")
async def preprocess_dataset_rows(
    rows: list[dict[str, Any]],
    strategy: str = "mean",
    drop_duplicates: bool = True,
    clip_outliers: bool = False,
):
    return preprocess_rows(rows, strategy=strategy, drop_duplicates=drop_duplicates, clip_outliers=clip_outliers)


@router.post("/engineer-features")
async def engineer_dataset_features(
    rows: list[dict[str, Any]],
    target_column: str | None = None,
    operations: list[str] | None = None,
):
    return engineer_features(rows, target_column=target_column, operations=operations)


@router.post("/train")
async def train_model(req: TrainRequest):
    try:
        return train_sklearn_model(
            rows=req.rows,
            algorithm=req.algorithm,
            target_column=req.target_column,
            models_dir=settings.models_dir,
            model_name=req.model_name,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/automl")
async def automl_train(req: AutoMlRequest):
    try:
        return run_automl(
            rows=req.rows,
            target_column=req.target_column,
            models_dir=settings.models_dir,
            dataset_id=req.dataset_id,
            user_confirmed_target=req.user_confirmed_target,
            feature_columns=req.feature_columns,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/anomalies")
async def detect_anomalies(req: AnomalyRequest):
    try:
        return detect_anomalies_isolation_forest(
            rows=req.rows,
            contamination=req.contamination,
            models_dir=settings.models_dir,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/cluster")
async def cluster_rows(rows: list[dict[str, Any]], algorithm: str = "kmeans_clustering", n_clusters: int = 3):
    try:
        return run_clustering(rows, algorithm=algorithm, n_clusters=n_clusters)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/text-classification")
async def text_classify_train(req: TextTrainRequest):
    try:
        return train_text_classifier(
            rows=req.rows,
            text_column=req.text_column,
            target_column=req.target_column,
            models_dir=settings.models_dir,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/predict")
async def predict_model(req: PredictRequest):
    try:
        return predict_from_registry(settings.models_dir, req.model_id, req.features)
    except (FileNotFoundError, PermissionError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/models")
async def list_models():
    return {"models": ModelRegistryManager(settings.models_dir).list_models()}


@router.get("/models/{model_id}/evaluate")
async def evaluate_model(model_id: str):
    try:
        artifact = resolve_trusted_model_path(settings.models_dir, model_id)
        return evaluate_saved_model(artifact)
    except (FileNotFoundError, PermissionError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  GraduationCap,
  History,
  Play,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import { hubApi } from '../services/api';
import type {
  AutoMlRunResult,
  DatasetSummary,
  DatasetValidationReport,
  MlAlgorithm,
  MlTaskType,
  PredictionHistoryEntry,
  RagCitation,
  TaskDetectionResult,
  TrainedMlModel,
} from '../types/hub';

const ALGORITHM_LABELS: Record<MlAlgorithm, string> = {
  logistic_regression: 'Logistic Regression (Classification)',
  decision_tree_classifier: 'Decision Tree Classifier (Classification)',
  random_forest_classifier: 'Random Forest Classifier (Classification)',
  knn_classifier: 'K-Nearest Neighbors (Classification)',
  svm_classifier: 'Support Vector Machine (Classification)',
  linear_regression: 'Linear Regression (Regression)',
  decision_tree_regressor: 'Decision Tree Regressor (Regression)',
  random_forest_regressor: 'Random Forest Regressor (Regression)',
  kmeans_clustering: 'K-Means Clustering (k=3)',
  dbscan_clustering: 'DBSCAN Density Clustering',
  hierarchical_clustering: 'Hierarchical Agglomerative Clustering',
  isolation_forest: 'Isolation Forest (Anomaly Detection)',
  tfidf_naive_bayes: 'TF-IDF + Multinomial Naive Bayes (Text)',
};

type StudioSubTab = 'studio' | 'inference' | 'student_demo';

function defaultAlgorithmForTask(task: MlTaskType): MlAlgorithm {
  if (task === 'regression') return 'linear_regression';
  if (task === 'clustering') return 'kmeans_clustering';
  if (task === 'anomaly_detection') return 'isolation_forest';
  if (task === 'text_classification') return 'tfidf_naive_bayes';
  return 'random_forest_classifier';
}

export function MlCenter() {
  const [subTab, setSubTab] = useState<StudioSubTab>('studio');
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [models, setModels] = useState<TrainedMlModel[]>([]);
  const [predictionHistory, setPredictionHistory] = useState<PredictionHistoryEntry[]>([]);

  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [targetColumn, setTargetColumn] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [algorithm, setAlgorithm] = useState<MlAlgorithm>('random_forest_classifier');
  const [contamination, setContamination] = useState(0.1);
  const [confirmedTarget, setConfirmedTarget] = useState(true);

  const [validation, setValidation] = useState<DatasetValidationReport | null>(null);
  const [taskDetection, setTaskDetection] = useState<TaskDetectionResult | null>(null);
  const [autoMlResult, setAutoMlResult] = useState<AutoMlRunResult | null>(null);

  const [selectedModelId, setSelectedModelId] = useState('');
  const [predictionInputs, setPredictionInputs] = useState<Record<string, string | number>>({});
  const [predictionResult, setPredictionResult] = useState<{
    prediction: string | number;
    confidence: number;
    anomalyScore?: number;
    isAnomaly?: boolean;
  } | null>(null);

  const [explanationResult, setExplanationResult] = useState<{
    explanation: string;
    modelUsed: string;
    citations: RagCitation[];
  } | null>(null);
  const [explaining, setExplaining] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [training, setTraining] = useState(false);
  const [autoMlRunning, setAutoMlRunning] = useState(false);

  // Student Demo state
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoResult, setDemoResult] = useState<{
    decisionTree: TrainedMlModel;
    randomForest: TrainedMlModel;
    winnerId: string;
    sampleInput: Record<string, number>;
    samplePrediction: { prediction: string | number; confidence: number };
    explanation: { explanation: string; modelUsed: string; citations: RagCitation[] };
  } | null>(null);
  const [studentInput, setStudentInput] = useState({
    study_hours: 26,
    attendance_pct: 92,
    previous_marks: 85,
    assignment_score: 89,
  });

  // CSV / JSON Upload form
  const [showCsvForm, setShowCsvForm] = useState(false);
  const [csvName, setCsvName] = useState('');
  const [csvTaskType, setCsvTaskType] = useState<MlTaskType>('regression');
  const [csvText, setCsvText] = useState('');

  const syncDatasetDiagnostics = async (ds: DatasetSummary, targetOverride?: string) => {
    const tgt = targetOverride || ds.defaultTarget;
    setTargetColumn(tgt);
    setSelectedFeatures(
      ds.columns.filter((c) => c.name !== tgt).map((c) => c.name)
    );
    try {
      const [val, det] = await Promise.all([
        hubApi.validateDataset(ds.id, tgt),
        hubApi.detectMlTask(ds.id, tgt, false),
      ]);
      setValidation(val);
      setTaskDetection(det);
      setConfirmedTarget(!det.requiresConfirmation);
    } catch {
      // Ignore transient diagnostic error
    }
  };

  const selectModel = (model: TrainedMlModel, dsList: DatasetSummary[] = datasets) => {
    setSelectedModelId(model.id);
    setPredictionResult(null);
    setExplanationResult(null);
    const ds = dsList.find((d) => d.id === model.datasetId);
    const defaults: Record<string, string | number> = {};
    model.featureColumns.forEach((col) => {
      const colStat = ds?.columns.find((c) => c.name === col);
      if (colStat?.dtype === 'text') {
        defaults[col] = 'Hybrid search ChromaDB embedding chunking error during retrieval';
      } else if (colStat?.dtype === 'categorical') {
        const sampleVal = ds?.sampleRows[0]?.[col];
        defaults[col] = sampleVal !== null && sampleVal !== undefined ? String(sampleVal) : 'unknown';
      } else {
        defaults[col] = colStat?.mean ?? 1;
      }
    });
    setPredictionInputs(defaults);
  };

  const loadWorkspace = async (keepSelection = true) => {
    const res = await hubApi.getMlWorkspace();
    setDatasets(res.datasets);
    setModels(res.models);
    setPredictionHistory(res.predictionHistory || []);

    const nonDemoDatasets = res.datasets.filter((d) => !d.isDemo);
    const initialDs = nonDemoDatasets[0] || res.datasets[0];

    if ((!keepSelection || !selectedDatasetId) && initialDs) {
      setSelectedDatasetId(initialDs.id);
      setAlgorithm(defaultAlgorithmForTask(initialDs.taskType));
      await syncDatasetDiagnostics(initialDs);
    }
    if ((!keepSelection || !selectedModelId) && res.models[0]) {
      selectModel(res.models[0], res.datasets);
    }
  };

  useEffect(() => {
    loadWorkspace(false);
  }, []);

  const activeDataset = datasets.find((d) => d.id === selectedDatasetId) || datasets[0];
  const activeModel = models.find((m) => m.id === selectedModelId) || models[0];

  const userDatasetCount = datasets.filter((d) => !d.isDemo).length;
  const demoDatasetCount = datasets.filter((d) => d.isDemo).length;

  const handleDatasetChange = async (dsId: string) => {
    setSelectedDatasetId(dsId);
    setAutoMlResult(null);
    const ds = datasets.find((d) => d.id === dsId);
    if (ds) {
      setAlgorithm(defaultAlgorithmForTask(ds.taskType));
      await syncDatasetDiagnostics(ds);
    }
  };

  const handleTargetChange = async (nextTarget: string) => {
    setTargetColumn(nextTarget);
    if (activeDataset) {
      await syncDatasetDiagnostics(activeDataset, nextTarget);
    }
  };

  const toggleFeature = (colName: string) => {
    if (colName === targetColumn) return;
    setSelectedFeatures((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName]
    );
  };

  const handleClean = async (strategy: 'mean' | 'median' | 'drop') => {
    if (!activeDataset) return;
    const res = await hubApi.cleanDataset(activeDataset.id, strategy, {
      dropDuplicates: true,
      clipOutliers: false,
    });
    setStatusMessage(
      `Preprocessed "${activeDataset.name}" (${strategy}): imputed ${res.valuesImputed} value(s), removed ${res.duplicatesRemoved ?? 0} duplicate(s), dropped ${res.rowsRemoved} row(s).`
    );
    await loadWorkspace(true);
    await syncDatasetDiagnostics(res.dataset, targetColumn);
  };

  const handleEngineerFeatures = async () => {
    if (!activeDataset) return;
    setStatusMessage(null);
    try {
      const res = await hubApi.engineerFeatures(activeDataset.id, targetColumn, [
        'interactions',
        'squared',
      ]);
      setStatusMessage(
        res.createdColumns.length > 0
          ? `Engineered ${res.createdColumns.length} feature(s): ${res.createdColumns.join(', ')}.`
          : 'All interaction and squared features already exist on this dataset.'
      );
      await loadWorkspace(true);
      await syncDatasetDiagnostics(res.dataset, targetColumn);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Feature engineering failed.');
    }
  };

  const handleTrain = async () => {
    if (!activeDataset) return;
    setTraining(true);
    setStatusMessage(null);
    try {
      const res = await hubApi.trainModel({
        datasetId: activeDataset.id,
        algorithm,
        targetColumn,
        featureColumns: selectedFeatures,
        contamination,
      });
      await loadWorkspace(true);
      selectModel(res.model);
      setStatusMessage(
        `Trained ${res.model.name} (v${res.model.version ?? 1}) in ${res.model.trainingTimeMs} ms.`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Training failed.');
    } finally {
      setTraining(false);
    }
  };

  const handleRunAutoMl = async () => {
    if (!activeDataset) return;
    setAutoMlRunning(true);
    setStatusMessage(null);
    try {
      const res = await hubApi.runAutoMl({
        datasetId: activeDataset.id,
        targetColumn,
        featureColumns: selectedFeatures,
        userConfirmedTarget: confirmedTarget,
      });
      setAutoMlResult(res);
      await loadWorkspace(true);
      selectModel(res.bestModel);
      setStatusMessage(
        `AutoML completed across ${res.leaderboard.length} candidate estimators in ${res.totalTimeMs} ms. Best: ${res.bestModel.name}.`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'AutoML failed.');
    } finally {
      setAutoMlRunning(false);
    }
  };

  const handleRunAnomalyScan = async () => {
    if (!activeDataset) return;
    setTraining(true);
    setStatusMessage(null);
    try {
      const res = await hubApi.detectAnomalies({
        datasetId: activeDataset.id,
        contamination,
        featureColumns: selectedFeatures,
      });
      await loadWorkspace(true);
      selectModel(res.model);
      setStatusMessage(
        `Isolation Forest flagged ${res.model.metrics.anomalyCount ?? 0} anomaly record(s) (${((res.model.metrics.anomalyRate ?? 0) * 100).toFixed(1)}%).`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Anomaly scan failed.');
    } finally {
      setTraining(false);
    }
  };

  const handleExplainModel = async () => {
    if (!activeModel) return;
    setExplaining(true);
    try {
      const res = await hubApi.explainModel(activeModel.id);
      setExplanationResult(res);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Model explanation failed.');
    } finally {
      setExplaining(false);
    }
  };

  const handlePredict = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeModel) return;
    try {
      const res = await hubApi.predictModel(activeModel.id, predictionInputs);
      setPredictionResult({
        prediction: res.prediction,
        confidence: res.confidence,
        anomalyScore: res.anomalyScore,
        isAnomaly: res.isAnomaly,
      });
      if (res.historyEntry) {
        setPredictionHistory((prev) => [res.historyEntry!, ...prev].slice(0, 60));
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Prediction failed.');
    }
  };

  const handleRunStudentDemo = async () => {
    setDemoLoading(true);
    setStatusMessage(null);
    try {
      const res = await hubApi.runStudentPerformanceDemo(studentInput);
      setDemoResult(res);
      await loadWorkspace(true);
      setStatusMessage(
        `Student Performance Demo finished: Decision Tree Acc ${((res.decisionTree.metrics.accuracy ?? 0) * 100).toFixed(1)}% vs Random Forest Acc ${((res.randomForest.metrics.accuracy ?? 0) * 100).toFixed(1)}%.`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Student demo failed.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!csvName) setCsvName(file.name.replace(/\.(csv|json)$/i, ''));
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleUploadCsv = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await hubApi.uploadDataset({
        name: csvName.trim(),
        csvText: csvText.trim(),
        taskType: csvTaskType,
      });
      setShowCsvForm(false);
      setCsvName('');
      setCsvText('');
      await loadWorkspace(true);
      await handleDatasetChange(res.dataset.id);
      setStatusMessage(`Uploaded dataset "${res.dataset.name}" (${res.dataset.rowCount} rows).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Dataset upload failed.');
    }
  };

  const formatMetricSummary = (m: TrainedMlModel) => {
    if (m.taskType === 'classification' || m.taskType === 'text_classification') {
      return `v${m.version ?? 1} · Acc ${((m.metrics.accuracy ?? 0) * 100).toFixed(1)}% · F1 ${((m.metrics.f1Score ?? 0) * 100).toFixed(1)}%`;
    }
    if (m.taskType === 'regression') {
      return `v${m.version ?? 1} · R² ${m.metrics.r2 ?? '—'} · RMSE ${m.metrics.rmse ?? '—'}`;
    }
    if (m.taskType === 'anomaly_detection') {
      return `v${m.version ?? 1} · Anomalies ${m.metrics.anomalyCount ?? 0} (${((m.metrics.anomalyRate ?? 0) * 100).toFixed(1)}%)`;
    }
    return `v${m.version ?? 1} · Silhouette ${m.metrics.silhouetteScore ?? '—'}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            {userDatasetCount} Workspace Datasets ({demoDatasetCount} Demo) · {models.length} Estimators · {predictionHistory.length} Recorded Predictions
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Machine Learning & AutoML Studio
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowCsvForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{showCsvForm ? 'Close Importer' : 'Upload CSV Dataset'}</span>
          </button>
        </div>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'studio', label: 'Studio, AutoML & Evaluation', icon: Zap },
            { id: 'inference', label: 'Inference Playground & History', icon: History },
            { id: 'student_demo', label: 'Student Performance Demo', icon: GraduationCap },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-lg text-xs font-medium">
          {statusMessage}
        </div>
      )}

      {showCsvForm && (
        <form
          onSubmit={handleUploadCsv}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Import CSV Dataset</h2>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Choose .csv file</span>
              <input type="file" accept=".csv" onChange={handleCsvFile} className="sr-only" />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="csv-name" className="text-xs font-medium text-slate-700">
                Dataset Name
              </label>
              <input
                id="csv-name"
                type="text"
                value={csvName}
                onChange={(e) => setCsvName(e.target.value)}
                placeholder="e.g., Sensor Anomaly Metrics"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="csv-task" className="text-xs font-medium text-slate-700">
                Task Type
              </label>
              <select
                id="csv-task"
                value={csvTaskType}
                onChange={(e) => setCsvTaskType(e.target.value as MlTaskType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                <option value="regression">Regression</option>
                <option value="classification">Classification</option>
                <option value="clustering">Clustering</option>
                <option value="anomaly_detection">Anomaly Detection</option>
                <option value="text_classification">Text Classification</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="csv-body" className="text-xs font-medium text-slate-700">
              CSV Content (last column used as default target)
            </label>
            <textarea
              id="csv-body"
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="feature_a,feature_b,target&#10;1.2,3.4,10.5&#10;..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCsvForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              Register Dataset
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: STUDIO, AUTOML & EVALUATION */}
      {subTab === 'studio' && (
        <>
          {activeDataset && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left: Dataset Profiling, Validation, Task Detection & Feature Selection */}
              <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Dataset Validation, Task Detection & Feature Selection
                    </h2>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {activeDataset.rowCount} rows · {activeDataset.columnCount} cols ·{' '}
                      {activeDataset.missingTotal} missing · {activeDataset.duplicateCount} duplicates
                      {activeDataset.isDemo ? ' · [DEMO DATASET]' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      id="dataset-select"
                      aria-label="Select dataset"
                      value={activeDataset.id}
                      onChange={(e) => handleDatasetChange(e.target.value)}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {datasets.map((ds) => (
                        <option key={ds.id} value={ds.id}>
                          {ds.isDemo ? `[Demo] ${ds.name}` : ds.name}
                        </option>
                      ))}
                    </select>
                    <select
                      id="target-select"
                      aria-label="Target column"
                      value={targetColumn}
                      onChange={(e) => handleTargetChange(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {activeDataset.columns.map((c) => (
                        <option key={c.name} value={c.name}>
                          target: {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Validation & Task Detection Status Strip */}
                {(validation || taskDetection) && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-medium text-slate-800">
                        {validation?.valid ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        )}
                        <span>
                          Detected Task:{' '}
                          <strong className="font-mono text-blue-700">
                            {taskDetection?.detectedTask ?? activeDataset.taskType}
                          </strong>{' '}
                          ({Math.round((taskDetection?.confidence ?? 0.9) * 100)}% confidence)
                        </span>
                      </div>
                      {taskDetection?.ambiguous && (
                        <label className="inline-flex items-center gap-1.5 font-semibold text-amber-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmedTarget}
                            onChange={(e) => setConfirmedTarget(e.target.checked)}
                            className="rounded border-amber-400"
                          />
                          <span>Confirm Ambiguous Target</span>
                        </label>
                      )}
                    </div>
                    {taskDetection?.reasons.map((r, i) => (
                      <p key={i} className="text-slate-600">
                        {r}
                      </p>
                    ))}
                    {validation?.warnings.map((w, i) => (
                      <p key={i} className="text-amber-700">
                        Warning: {w}
                      </p>
                    ))}
                  </div>
                )}

                {/* Quick Preprocessing & Feature Engineering Toolbar */}
                <div className="flex flex-wrap items-center gap-2">
                  {activeDataset.missingTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => handleClean('mean')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Impute Missing (Mean)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleEngineerFeatures}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Engineer Features (Interactions + Squared)</span>
                  </button>
                  <button
                    type="button"
                    disabled={training}
                    onClick={handleRunAnomalyScan}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Scan Anomalies (Isolation Forest)</span>
                  </button>
                </div>

                {/* Column Table with Interactive Feature Selection Checkboxes */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2 pr-2">Use</th>
                        <th className="py-2 px-2">Column</th>
                        <th className="py-2 px-2">Type</th>
                        <th className="py-2 px-2 text-right">Missing</th>
                        <th className="py-2 px-2 text-right">Mean</th>
                        <th className="py-2 pl-2 text-right">Range / Classes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {activeDataset.columns.map((col) => {
                        const isTarget = col.name === targetColumn;
                        const checked = selectedFeatures.includes(col.name);
                        return (
                          <tr key={col.name} className={isTarget ? 'bg-blue-50/40' : undefined}>
                            <td className="py-2 pr-2">
                              <input
                                type="checkbox"
                                disabled={isTarget}
                                checked={checked && !isTarget}
                                aria-label={`Include feature ${col.name}`}
                                onChange={() => toggleFeature(col.name)}
                                className="rounded border-slate-300"
                              />
                            </td>
                            <td className="py-2 px-2 font-mono font-semibold text-slate-900">
                              {col.name}
                              {isTarget && (
                                <span className="ml-1.5 text-[10px] font-sans text-blue-700">
                                  (target)
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-slate-600">{col.dtype}</td>
                            <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700">
                              {col.missingCount}
                            </td>
                            <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700">
                              {col.mean ?? '—'}
                            </td>
                            <td className="py-2 pl-2 font-mono tabular-nums text-right text-slate-600">
                              {col.min !== undefined
                                ? `${col.min} .. ${col.max}`
                                : `${col.uniqueCount} unique`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Right: AutoML + Single Model Training + Comparison Registry */}
              <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Train Estimators & AutoML Pipeline
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Leakage-free train-only scaling & encoding, stratified splits, and CV leaderboard.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={autoMlRunning}
                    onClick={handleRunAutoMl}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {autoMlRunning
                        ? 'Running AutoML Leaderboard...'
                        : `Run AutoML on ${activeDataset.name}`}
                    </span>
                  </button>

                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label htmlFor="ml-algorithm" className="text-xs font-medium text-slate-700">
                      Or Train Specific Algorithm
                    </label>
                    <select
                      id="ml-algorithm"
                      value={algorithm}
                      onChange={(e) => setAlgorithm(e.target.value as MlAlgorithm)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      {(Object.keys(ALGORITHM_LABELS) as MlAlgorithm[]).map((alg) => (
                        <option key={alg} value={alg}>
                          {ALGORITHM_LABELS[alg]}
                        </option>
                      ))}
                    </select>

                    {algorithm === 'isolation_forest' && (
                      <div className="flex items-center justify-between text-xs pt-1">
                        <label htmlFor="iso-contam" className="text-slate-600">
                          Contamination Ratio ({(contamination * 100).toFixed(0)}%)
                        </label>
                        <input
                          id="iso-contam"
                          type="range"
                          min="0.05"
                          max="0.35"
                          step="0.05"
                          value={contamination}
                          onChange={(e) => setContamination(Number(e.target.value))}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={training}
                      onClick={handleTrain}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{training ? 'Fitting Estimator...' : 'Train Selected Algorithm'}</span>
                    </button>
                  </div>
                </div>

                {/* AutoML Leaderboard */}
                {autoMlResult && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      AutoML Leaderboard ({autoMlResult.detectedTask} · {autoMlResult.totalTimeMs} ms)
                    </p>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs font-mono">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="py-1.5 px-2.5">Estimator</th>
                            <th className="py-1.5 px-2.5 text-right">Score</th>
                            <th className="py-1.5 px-2.5 text-right">CV</th>
                            <th className="py-1.5 px-2.5 text-right">ms</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {autoMlResult.leaderboard.map((row, idx) => (
                            <tr key={row.algorithm} className={idx === 0 ? 'bg-emerald-50/50' : undefined}>
                              <td className="py-1.5 px-2.5 font-sans font-medium text-slate-900">
                                {idx === 0 ? '★ ' : ''}
                                {row.label}
                              </td>
                              <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-800">
                                {row.primaryScore.toFixed(3)}
                              </td>
                              <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-600">
                                {row.cvScore !== undefined ? row.cvScore.toFixed(3) : '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-500">
                                {row.trainingTimeMs}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Registered Models List */}
                <div className="space-y-2 pt-3 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Registered Estimators ({models.length})
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                    {models.map((m) => {
                      const active = activeModel?.id === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => selectModel(m)}
                          className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                            active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">{m.name}</p>
                          <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                            {formatMetricSummary(m)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Evaluation & Explainability Panel */}
          {activeModel && (
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Evaluation & Explainability: {activeModel.name} (v{activeModel.version ?? 1})
                  </h2>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    Task: {activeModel.taskType} · Train {activeModel.trainSamples} · Test{' '}
                    {activeModel.testSamples} · Time {activeModel.trainingTimeMs} ms
                    {activeModel.classImbalanceHandled ? ' · Balanced Class Weights' : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/ml/models/${encodeURIComponent(activeModel.id)}/report`}
                    download={`${activeModel.id}_report.md`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Report (.md)</span>
                  </a>
                  <button
                    type="button"
                    disabled={explaining}
                    onClick={handleExplainModel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{explaining ? 'Analyzing via RAG...' : 'Explain with Gemini + RAG'}</span>
                  </button>
                </div>
              </div>

              {/* Strict Task-Specific Metrics */}
              {(activeModel.taskType === 'classification' ||
                activeModel.taskType === 'text_classification') && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Accuracy</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.accuracy ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Macro Precision</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.precision ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Macro Recall</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.recall ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Macro F1</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.f1Score ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">CV Score</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-blue-700">
                      {((activeModel.cvScore ?? activeModel.metrics.cvScore ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>
              )}

              {activeModel.taskType === 'regression' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">R² Score</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.r2 ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">RMSE</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.rmse ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">MSE</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.mse ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">MAE</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.mae ?? '—'}
                    </p>
                  </div>
                </div>
              )}

              {activeModel.taskType === 'clustering' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Silhouette Score</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.silhouetteScore ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Inertia</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.inertia ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Clusters</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.clusterCount ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Noise Points</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {activeModel.metrics.noisePoints ?? 0}
                    </p>
                  </div>
                </div>
              )}

              {activeModel.taskType === 'anomaly_detection' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Flagged Anomalies</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-amber-700">
                      {activeModel.metrics.anomalyCount ?? 0}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Anomaly Rate</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.anomalyRate ?? 0) * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-[11px] text-slate-500">Contamination Target</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {((activeModel.metrics.contamination ?? 0.1) * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>
              )}

              {/* Grounded RAG + Gemini Explanation */}
              {explanationResult && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                    <span className="font-semibold text-slate-800">
                      RAG-Grounded Model Explanation ({explanationResult.modelUsed})
                    </span>
                    <span>{explanationResult.citations.length} citation(s)</span>
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {explanationResult.explanation}
                  </p>
                </div>
              )}

              {/* Confusion Matrix */}
              {activeModel.confusionMatrix && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-600">Confusion Matrix (Held-Out Test Split)</p>
                  <div className="overflow-x-auto">
                    <table className="text-xs font-mono border border-slate-200 rounded">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-1.5 px-3 text-left text-slate-500">Actual \ Pred</th>
                          {activeModel.confusionMatrix.labels.map((lbl) => (
                            <th key={lbl} className="py-1.5 px-3 text-right text-slate-700">
                              {lbl}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeModel.confusionMatrix.matrix.map((row, rIdx) => (
                          <tr key={activeModel.confusionMatrix!.labels[rIdx]}>
                            <td className="py-1.5 px-3 font-semibold text-slate-800">
                              {activeModel.confusionMatrix!.labels[rIdx]}
                            </td>
                            {row.map((val, cIdx) => (
                              <td
                                key={cIdx}
                                className={`py-1.5 px-3 text-right tabular-nums ${
                                  rIdx === cIdx
                                    ? 'font-bold text-blue-700 bg-blue-50/50'
                                    : 'text-slate-600'
                                }`}
                              >
                                {val}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Anomaly Table */}
              {activeModel.anomalyRecords && activeModel.anomalyRecords.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-600">Top Scored Records (Isolation Forest)</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs font-mono">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-1.5 px-3">Row</th>
                          <th className="py-1.5 px-3 text-right">Score</th>
                          <th className="py-1.5 px-3">Flag</th>
                          <th className="py-1.5 px-3">Record Preview</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeModel.anomalyRecords.slice(0, 6).map((rec) => (
                          <tr key={rec.rowIndex}>
                            <td className="py-1.5 px-3 tabular-nums">#{rec.rowIndex + 1}</td>
                            <td className="py-1.5 px-3 text-right tabular-nums">{rec.score}</td>
                            <td
                              className={`py-1.5 px-3 font-semibold ${
                                rec.isAnomaly ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {rec.isAnomaly ? 'ANOMALY' : 'normal'}
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 truncate max-w-md">
                              {JSON.stringify(rec.preview)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Charts */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">
                    {activeModel.taskType === 'anomaly_detection'
                      ? 'Top Record Anomaly Scores'
                      : 'Actual vs Predicted Distribution'}
                  </p>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeModel.evaluationSeries}
                        margin={{ top: 4, right: 8, left: -20, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          isAnimationActive={false}
                          dataKey="actual"
                          name={activeModel.taskType === 'anomaly_detection' ? 'Flagged' : 'Actual'}
                          fill="#2563EB"
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar
                          isAnimationActive={false}
                          dataKey="predicted"
                          name={activeModel.taskType === 'anomaly_detection' ? 'Anomaly Score' : 'Predicted'}
                          fill="#0D9488"
                          radius={[3, 3, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">
                    Normalized Feature Importance
                  </p>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeModel.featureImportance}
                        layout="vertical"
                        margin={{ top: 4, right: 12, left: 18, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                        <XAxis type="number" domain={[0, 1]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                        <YAxis
                          type="category"
                          dataKey="feature"
                          width={96}
                          tick={{ fontSize: 10, fill: '#94A3B8' }}
                        />
                        <Tooltip />
                        <Bar
                          isAnimationActive={false}
                          dataKey="importance"
                          name="Weight"
                          fill="#4F46E5"
                          radius={[0, 3, 3, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* TAB 2: LIVE INFERENCE PLAYGROUND & PREDICTION HISTORY */}
      {subTab === 'inference' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">Prediction Playground</h2>
              <p className="text-xs text-slate-500">
                Select any registered model to run real-time inference and persist to history.
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="inf-model" className="text-xs font-medium text-slate-700">
                Active Model
              </label>
              <select
                id="inf-model"
                value={activeModel?.id || ''}
                onChange={(e) => {
                  const found = models.find((m) => m.id === e.target.value);
                  if (found) selectModel(found);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (v{m.version ?? 1})
                  </option>
                ))}
              </select>
            </div>

            {activeModel && (
              <form onSubmit={handlePredict} className="space-y-3">
                {activeModel.algorithm === 'tfidf_naive_bayes' ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="pred-text"
                      className="text-xs font-mono font-medium text-slate-700"
                    >
                      {activeModel.featureColumns[0] || 'text'}
                    </label>
                    <textarea
                      id="pred-text"
                      rows={4}
                      value={String(predictionInputs[activeModel.featureColumns[0]] ?? '')}
                      onChange={(e) =>
                        setPredictionInputs({
                          [activeModel.featureColumns[0]]: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {activeModel.featureColumns.map((col) => {
                      const ds = datasets.find((d) => d.id === activeModel.datasetId);
                      const colStat = ds?.columns.find((c) => c.name === col);
                      const isNumeric = !colStat || colStat.dtype === 'numeric';
                      return (
                        <div key={col} className="space-y-1">
                          <label
                            htmlFor={`pred-${col}`}
                            className="text-xs font-mono font-medium text-slate-700"
                          >
                            {col}
                          </label>
                          <input
                            id={`pred-${col}`}
                            type={isNumeric ? 'number' : 'text'}
                            step="any"
                            value={predictionInputs[col] ?? (isNumeric ? 0 : '')}
                            onChange={(e) =>
                              setPredictionInputs((prev) => ({
                                ...prev,
                                [col]: isNumeric ? Number(e.target.value) : e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Run Live Prediction</span>
                </button>
              </form>
            )}

            {predictionResult && activeModel && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500">Predicted {activeModel.targetColumn}</p>
                  <p className="text-xl font-bold font-mono text-slate-900">
                    {String(predictionResult.prediction)}
                  </p>
                  {predictionResult.anomalyScore !== undefined && (
                    <p className="text-xs font-mono text-slate-600 mt-0.5">
                      Isolation Score: {predictionResult.anomalyScore}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Confidence</p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-blue-700">
                    {(predictionResult.confidence * 100).toFixed(1)}%
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Prediction History ({predictionHistory.length})
              </h2>
            </div>
            {predictionHistory.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No predictions recorded yet. Run a prediction on the left to log inference results.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-4">Time</th>
                      <th className="py-2.5 px-4">Model</th>
                      <th className="py-2.5 px-4">Prediction</th>
                      <th className="py-2.5 px-4 text-right">Confidence</th>
                      <th className="py-2.5 px-4">Inputs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {predictionHistory.slice(0, 20).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 px-4 text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2 px-4 font-sans font-medium text-slate-900">
                          {entry.modelName}
                        </td>
                        <td className="py-2 px-4 font-semibold text-blue-700">
                          {String(entry.prediction)}
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums text-slate-700">
                          {(entry.confidence * 100).toFixed(1)}%
                        </td>
                        <td className="py-2 px-4 text-slate-500 truncate max-w-xs">
                          {entry.inputSummary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: STUDENT PERFORMANCE PREDICTION DEMONSTRATION */}
      {subTab === 'student_demo' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Student Performance Prediction Demonstration (Decision Tree vs Random Forest)
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Trains both estimators on the dedicated <code className="font-mono">student_performance</code> demo dataset
                  (24 profiles × 4 features: study_hours, attendance_pct, previous_marks, assignment_score → performance_category), compares held-out accuracy & F1, predicts the student input below, and generates a RAG-grounded explanation.
                </p>
              </div>
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleRunStudentDemo}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{demoLoading ? 'Running Benchmark...' : 'Run Student Performance Benchmark'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {(
                [
                  { key: 'study_hours', label: 'Study Hours / Week' },
                  { key: 'attendance_pct', label: 'Attendance (%)' },
                  { key: 'previous_marks', label: 'Previous Marks' },
                  { key: 'assignment_score', label: 'Assignment Score' },
                ] as const
              ).map((field) => (
                <div key={field.key} className="space-y-1">
                  <label htmlFor={`demo-${field.key}`} className="text-xs font-medium text-slate-700">
                    {field.label}
                  </label>
                  <input
                    id={`demo-${field.key}`}
                    type="number"
                    value={studentInput[field.key]}
                    onChange={(e) =>
                      setStudentInput((prev) => ({
                        ...prev,
                        [field.key]: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              ))}
            </div>
          </section>

          {demoResult && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <h3 className="text-base font-semibold text-slate-900">
                  Model Comparison: Decision Tree vs Random Forest
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">Algorithm</th>
                        <th className="py-2 px-3 text-right">Accuracy</th>
                        <th className="py-2 px-3 text-right">Macro F1</th>
                        <th className="py-2 px-3 text-right">CV Score</th>
                        <th className="py-2 px-3 text-right">Time (ms)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[demoResult.decisionTree, demoResult.randomForest].map((m) => (
                        <tr
                          key={m.id}
                          className={m.id === demoResult.winnerId ? 'bg-emerald-50/50' : undefined}
                        >
                          <td className="py-2 px-3 font-sans font-semibold text-slate-900">
                            {m.id === demoResult.winnerId ? '★ ' : ''}
                            {m.algorithm === 'decision_tree_classifier'
                              ? 'Decision Tree Classifier'
                              : 'Random Forest Classifier'}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {((m.metrics.accuracy ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {((m.metrics.f1Score ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {((m.cvScore ?? m.metrics.cvScore ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">{m.trainingTimeMs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">Metric Comparison (%)</p>
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[
                            {
                              metric: 'Accuracy',
                              DecisionTree: Number(((demoResult.decisionTree.metrics.accuracy ?? 0) * 100).toFixed(1)),
                              RandomForest: Number(((demoResult.randomForest.metrics.accuracy ?? 0) * 100).toFixed(1)),
                            },
                            {
                              metric: 'Macro F1',
                              DecisionTree: Number(((demoResult.decisionTree.metrics.f1Score ?? 0) * 100).toFixed(1)),
                              RandomForest: Number(((demoResult.randomForest.metrics.f1Score ?? 0) * 100).toFixed(1)),
                            },
                            {
                              metric: 'CV Score',
                              DecisionTree: Number(((demoResult.decisionTree.cvScore ?? 0) * 100).toFixed(1)),
                              RandomForest: Number(((demoResult.randomForest.cvScore ?? 0) * 100).toFixed(1)),
                            },
                          ]}
                          margin={{ top: 4, right: 8, left: -16, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                          <XAxis dataKey="metric" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          <Bar isAnimationActive={false} dataKey="DecisionTree" name="Decision Tree" fill="#6366F1" radius={[3, 3, 0, 0]} />
                          <Bar isAnimationActive={false} dataKey="RandomForest" name="Random Forest" fill="#10B981" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">Winning Model Feature Importance</p>
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={
                            demoResult.winnerId === demoResult.randomForest.id
                              ? demoResult.randomForest.featureImportance
                              : demoResult.decisionTree.featureImportance
                          }
                          layout="vertical"
                          margin={{ top: 4, right: 12, left: 24, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                          <XAxis type="number" domain={[0, 1]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                          <YAxis type="category" dataKey="feature" width={104} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                          <Tooltip />
                          <Bar isAnimationActive={false} dataKey="importance" name="Weight" fill="#2563EB" radius={[0, 3, 3, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </section>

              <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Sample Student Prediction & AI Explanation
                </h3>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Predicted performance_category</p>
                    <p className="text-2xl font-bold font-mono text-emerald-700">
                      {String(demoResult.samplePrediction.prediction)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Confidence</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-blue-700">
                      {(demoResult.samplePrediction.confidence * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <p className="text-xs font-semibold text-slate-800">
                    Grounded Explanation ({demoResult.explanation.modelUsed})
                  </p>
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {demoResult.explanation.explanation}
                  </p>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

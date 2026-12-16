import { useEffect, useState } from 'react';
import { Boxes, Download, FileText, Trash2 } from 'lucide-react';
import { hubApi } from '../services/api';
import type { PredictionHistoryEntry, TrainedMlModel } from '../types/hub';

export function ModelRegistryPage() {
  const [models, setModels] = useState<TrainedMlModel[]>([]);
  const [history, setHistory] = useState<PredictionHistoryEntry[]>([]);
  const [selectedId, setSelectedId] = useState('');

  const load = async () => {
    const res = await hubApi.getMlWorkspace();
    setModels(res.models);
    setHistory(res.predictionHistory || []);
    if (!selectedId && res.models[0]) {
      setSelectedId(res.models[0].id);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const active = models.find((m) => m.id === selectedId) || models[0];

  const handleDelete = async (id: string) => {
    await hubApi.deleteModel(id);
    await load();
  };

  const handleExportModel = (model: TrainedMlModel) => {
    const blob = new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const formatSummary = (m: TrainedMlModel) => {
    if (m.taskType === 'classification' || m.taskType === 'text_classification') {
      return `v${m.version ?? 1} · Acc ${((m.metrics.accuracy ?? 0) * 100).toFixed(1)}% · F1 ${((m.metrics.f1Score ?? 0) * 100).toFixed(1)}%`;
    }
    if (m.taskType === 'regression') {
      return `v${m.version ?? 1} · R² ${m.metrics.r2 ?? '—'} · RMSE ${m.metrics.rmse ?? '—'}`;
    }
    if (m.taskType === 'anomaly_detection') {
      return `v${m.version ?? 1} · Anomalies ${m.metrics.anomalyCount ?? 0} (${((m.metrics.anomalyRate ?? 0) * 100).toFixed(1)}%)`;
    }
    return `v${m.version ?? 1} · Silhouette ${m.metrics.silhouetteScore ?? '—'} · Clusters ${m.metrics.clusterCount ?? '—'}`;
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
          {models.length} Versioned Artifacts · {history.length} Recorded Predictions · storage/models/ & SQLite
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          ML Model Registry
        </h1>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Boxes className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">Saved Estimators</h2>
          </div>
          {models.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No trained models registered yet. Train a model inside ML Studio.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {models.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedId(m.id)}
                  className={`p-4 flex items-center justify-between gap-4 cursor-pointer ${
                    active?.id === m.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.name}</p>
                    <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                      {m.taskType} · {formatSummary(m)} · {m.trainingTimeMs} ms
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/api/ml/models/${encodeURIComponent(m.id)}/report`}
                      download={`${m.id}_report.md`}
                      onClick={(e) => e.stopPropagation()}
                      title="Download Markdown Evaluation Report"
                      className="p-1.5 text-slate-500 hover:text-slate-900"
                    >
                      <FileText className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExportModel(m);
                      }}
                      title="Export model JSON"
                      className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${m.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(m.id);
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Model Card Inspector</h2>
          {active ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono">
                <div>
                  <span className="text-slate-500 block">Model ID & Version</span>
                  <span className="text-slate-900 font-semibold break-all">
                    {active.id} (v{active.version ?? 1})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Algorithm</span>
                  <span className="text-slate-900 font-semibold">{active.algorithm}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Dataset</span>
                  <span className="text-slate-900">{active.datasetName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Trained At</span>
                  <span className="text-slate-900">{new Date(active.trainedAt).toLocaleString()}</span>
                </div>
              </div>

              <div>
                <p className="font-semibold text-slate-700 mb-1">Task Metrics ({active.taskType})</p>
                <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg font-mono overflow-auto">
                  {JSON.stringify(active.metrics, null, 2)}
                </pre>
              </div>

              {active.trainingConfig && (
                <div>
                  <p className="font-semibold text-slate-700 mb-1">Training Config</p>
                  <pre className="p-3 bg-slate-50 border border-slate-200 text-slate-800 rounded-lg font-mono overflow-auto">
                    {JSON.stringify(active.trainingConfig, null, 2)}
                  </pre>
                </div>
              )}

              <div>
                <p className="font-semibold text-slate-700 mb-1">
                  Input Features ({active.featureColumns.length})
                </p>
                <p className="font-mono text-slate-600">{active.featureColumns.join(', ')}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Select a model to inspect its card.</p>
          )}
        </section>
      </div>
    </div>
  );
}

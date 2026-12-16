import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Database, Download, Trash2, Upload } from 'lucide-react';
import { hubApi } from '../services/api';
import type { DatasetSummary, MlTaskType } from '../types/hub';

export function DatasetManagerPage() {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [taskType, setTaskType] = useState<MlTaskType>('regression');
  const [rawText, setRawText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const res = await hubApi.getMlWorkspace();
    setDatasets(res.datasets);
    if (!selectedId && res.datasets[0]) {
      setSelectedId(res.datasets[0].id);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const active = datasets.find((d) => d.id === selectedId) || datasets[0];

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!name) setName(file.name.replace(/\.(csv|json)$/i, ''));
    if (file.name.toLowerCase().endsWith('.json')) setFormat('json');
    else setFormat('csv');
    const reader = new FileReader();
    reader.onload = () => setRawText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await hubApi.uploadDataset({
        name: name.trim(),
        csvText: rawText.trim(),
        format,
        taskType,
      });
      setName('');
      setRawText('');
      await load();
      setSelectedId(res.dataset.id);
      setNotice(
        `Registered dataset "${res.dataset.name}" (${res.dataset.rowCount} rows). Detected task: ${res.taskDetection?.detectedTask ?? res.dataset.taskType}.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const handleDelete = async (ds: DatasetSummary) => {
    await hubApi.deleteDataset(ds.id);
    await load();
  };

  const userDatasets = datasets.filter((d) => !d.isDemo);
  const demoDatasets = datasets.filter((d) => d.isDemo);

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
          {userDatasets.length} Workspace Datasets · {demoDatasets.length} Demo Dataset · CSV & JSON Ingestion · SQLite + Disk Backed
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Dataset Manager
        </h1>
      </div>

      {notice && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-lg text-xs font-medium">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleUpload}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600" />
              <span>Import CSV or JSON Dataset</span>
            </h2>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Choose File</span>
              <input type="file" accept=".csv,.json" onChange={handleFile} className="sr-only" />
            </label>
          </div>

          <div className="space-y-1">
            <label htmlFor="dsm-name" className="text-xs font-medium text-slate-700">
              Dataset Name
            </label>
            <input
              id="dsm-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Telemetry Latency Samples"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="dsm-format" className="text-xs font-medium text-slate-700">
                Format
              </label>
              <select
                id="dsm-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as 'csv' | 'json')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="csv">CSV</option>
                <option value="json">JSON Array</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="dsm-task" className="text-xs font-medium text-slate-700">
                Default Task Type
              </label>
              <select
                id="dsm-task"
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as MlTaskType)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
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
            <label htmlFor="dsm-body" className="text-xs font-medium text-slate-700">
              Dataset Payload
            </label>
            <textarea
              id="dsm-body"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                format === 'csv'
                  ? 'col_a,col_b,target\n1.2,3.4,10.5\n...'
                  : '[{"col_a": 1.2, "col_b": 3.4, "target": 10.5}]'
              }
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            Register Dataset
          </button>
        </form>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Registered Datasets</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {datasets.map((ds) => (
              <div
                key={ds.id}
                onClick={() => setSelectedId(ds.id)}
                className={`p-4 flex items-center justify-between gap-4 cursor-pointer ${
                  active?.id === ds.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {ds.name}{' '}
                    {ds.isDemo && (
                      <span className="text-xs font-mono font-normal text-blue-700">[Demo]</span>
                    )}
                  </p>
                  <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                    {ds.taskType} · {ds.rowCount} rows × {ds.columnCount} cols · target:{' '}
                    {ds.defaultTarget} · {ds.missingTotal} missing · {ds.duplicateCount} dupes
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`/api/ml/datasets/${encodeURIComponent(ds.id)}/export`}
                    onClick={(e) => e.stopPropagation()}
                    className="p-1.5 text-slate-500 hover:text-slate-900"
                    title="Export CSV"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    aria-label={`Delete ${ds.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(ds);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {active && (
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                Sample Rows Preview ({active.name})
              </p>
              <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      {active.columns.map((c) => (
                        <th key={c.name} className="py-2 px-3">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {active.sampleRows.slice(0, 5).map((row, idx) => (
                      <tr key={idx}>
                        {active.columns.map((c) => (
                          <td key={c.name} className="py-1.5 px-3 text-slate-700">
                            {row[c.name] === null ? 'null' : String(row[c.name])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

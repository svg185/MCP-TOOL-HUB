import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Sparkles, Wand2 } from 'lucide-react';
import { hubApi } from '../services/api';
import type { DatasetSummary } from '../types/hub';

export function DataScienceWorkspace() {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [strategy, setStrategy] = useState<'mean' | 'median' | 'drop'>('mean');
  const [dropDuplicates, setDropDuplicates] = useState(true);
  const [clipOutliers, setClipOutliers] = useState(false);
  const [scaleNumeric, setScaleNumeric] = useState(false);
  const [dropCols, setDropCols] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const load = async (preserve = true) => {
    const res = await hubApi.getMlWorkspace();
    setDatasets(res.datasets);
    if ((!preserve || !selectedId) && res.datasets[0]) {
      setSelectedId(res.datasets[0].id);
    }
  };

  useEffect(() => {
    load(false);
  }, []);

  const active = datasets.find((d) => d.id === selectedId) || datasets[0];

  const toggleDropColumn = (col: string) => {
    if (!active || col === active.defaultTarget) return;
    setDropCols((prev) => (prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]));
  };

  const handleRunPipeline = async () => {
    if (!active) return;
    setProcessing(true);
    setNotice(null);
    try {
      const res = await hubApi.cleanDataset(active.id, strategy, {
        dropDuplicates,
        clipOutliers,
        scaleNumeric,
        dropColumns: dropCols,
      });
      setDropCols([]);
      setNotice(
        `Processed "${active.name}": imputed ${res.valuesImputed}, dropped ${res.rowsRemoved} rows, removed ${res.duplicatesRemoved ?? 0} duplicates, clipped ${res.outliersClipped ?? 0} outliers.`
      );
      await load(true);
    } finally {
      setProcessing(false);
    }
  };

  if (!active) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            {active.rowCount} rows · {active.columnCount} columns · {active.missingTotal} missing ·{' '}
            {active.duplicateCount} duplicates
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Data Science & Exploratory Workspace
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Active dataset"
            value={active.id}
            onChange={(e) => {
              setSelectedId(e.target.value);
              setDropCols([]);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <a
            href={`/api/ml/datasets/${encodeURIComponent(active.id)}/export`}
            download={`${active.id}.csv`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Processed CSV</span>
          </a>
        </div>
      </div>

      {notice && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-lg text-xs font-medium">
          {notice}
        </div>
      )}

      {/* Transformations & Cleaning Controls */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Preprocessing, Column Filtering & Transformations
            </h2>
            <p className="text-xs text-slate-500">
              Apply missing-value imputation, duplicate removal, IQR outlier clipping, z-score scaling, and column pruning.
            </p>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={handleRunPipeline}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>{processing ? 'Processing...' : 'Run Preprocessing Pipeline'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
          <div className="space-y-1">
            <label htmlFor="ds-strategy" className="text-xs font-medium text-slate-700">
              Missing Value Strategy
            </label>
            <select
              id="ds-strategy"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as 'mean' | 'median' | 'drop')}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="mean">Mean Imputation</option>
              <option value="median">Median Imputation</option>
              <option value="drop">Drop Incomplete Rows</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={dropDuplicates}
              onChange={(e) => setDropDuplicates(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Remove Exact Duplicates ({active.duplicateCount})</span>
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={clipOutliers}
              onChange={(e) => setClipOutliers(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Clip IQR Outliers</span>
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={scaleNumeric}
              onChange={(e) => setScaleNumeric(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Standardize Numeric Columns (z-score)</span>
          </label>
        </div>

        {/* Column Filtering Selector */}
        <div className="pt-3 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-600 mb-2">
            Column Selection (click non-target column to mark for removal on next run)
          </p>
          <div className="flex flex-wrap gap-2">
            {active.columns.map((col) => {
              const isTarget = col.name === active.defaultTarget;
              const marked = dropCols.includes(col.name);
              return (
                <button
                  key={col.name}
                  type="button"
                  disabled={isTarget}
                  onClick={() => toggleDropColumn(col.name)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                    isTarget
                      ? 'bg-blue-50 border-blue-200 text-blue-800 cursor-default'
                      : marked
                        ? 'bg-red-50 border-red-300 text-red-800 line-through cursor-pointer'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  {col.name}
                  {isTarget ? ' (target)' : ''}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* IQR Outliers & Correlations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Descriptive Statistics & IQR Outlier Bounds
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2 px-3">Feature</th>
                  <th className="py-2 px-3 text-right">Mean</th>
                  <th className="py-2 px-3 text-right">Median</th>
                  <th className="py-2 px-3 text-right">Std</th>
                  <th className="py-2 px-3 text-right">IQR Bounds</th>
                  <th className="py-2 px-3 text-right">Outliers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                {active.outliers.map((out) => {
                  const col = active.columns.find((c) => c.name === out.column);
                  return (
                    <tr key={out.column}>
                      <td className="py-2 px-3 font-semibold text-slate-900">{out.column}</td>
                      <td className="py-2 px-3 text-right text-slate-700">{col?.mean ?? '—'}</td>
                      <td className="py-2 px-3 text-right text-slate-700">{col?.median ?? '—'}</td>
                      <td className="py-2 px-3 text-right text-slate-700">{col?.std ?? '—'}</td>
                      <td className="py-2 px-3 text-right text-slate-600">
                        [{out.lowerBound}, {out.upperBound}]
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          out.outlierCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {out.outlierCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span>Pearson Feature Correlations</span>
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={active.correlations.map((c) => ({
                  pair: `${c.colA}×${c.colB}`,
                  corr: c.value,
                }))}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                <XAxis type="number" domain={[-1, 1]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis type="category" dataKey="pair" width={145} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="corr" name="Pearson r" fill="#3B82F6" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Numeric Distributions */}
      {active.distributions && active.distributions.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Numeric Feature Distributions (5-Bin Histograms)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {active.distributions.map((dist) => (
              <div key={dist.column} className="space-y-2">
                <p className="text-xs font-mono font-semibold text-slate-700">{dist.column}</p>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dist.bins} margin={{ top: 4, right: 8, left: -20, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                      <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                      <Tooltip />
                      <Bar isAnimationActive={false} dataKey="count" name="Rows" fill="#10B981" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

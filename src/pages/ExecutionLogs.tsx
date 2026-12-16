import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search, Trash2 } from 'lucide-react';
import { hubApi } from '../services/api';
import type { ExecutionLogEntry } from '../types/hub';

interface ExecutionLogsProps {
  liveLogs?: ExecutionLogEntry[];
}

export function ExecutionLogs({ liveLogs = [] }: ExecutionLogsProps) {
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'blocked' | 'error'>('all');
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    const res = await hubApi.getLogs();
    setLogs(res.logs);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  useEffect(() => {
    if (liveLogs.length === 0) return;
    setLogs((prev) => {
      const ids = new Set(prev.map((l) => l.id));
      const fresh = liveLogs.filter((l) => !ids.has(l.id));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].slice(0, 200);
    });
  }, [liveLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      const statusOk = statusFilter === 'all' || entry.status === statusFilter;
      const queryOk =
        !q ||
        entry.toolName.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        (entry.errorMessage || '').toLowerCase().includes(q);
      return statusOk && queryOk;
    });
  }, [logs, statusFilter, search]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ml_mcp_hub_logs_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    await hubApi.clearLogs();
    await loadLogs();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            {logs.length} Recorded Events · Structured Permission & Latency Audit Trail
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Execution Logs
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="log-search" className="sr-only">
            Filter execution logs
          </label>
          <input
            id="log-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by tool name, category, or error..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', 'success', 'blocked', 'error'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Audit Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-5">Timestamp</th>
                <th className="py-3 px-4">Tool</th>
                <th className="py-3 px-4">Category · Permission</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-5">Result / Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 text-sm">
                    No execution log entries match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {entry.toolName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {entry.category} · {entry.permission}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          entry.status === 'success'
                            ? 'text-emerald-700'
                            : entry.status === 'blocked'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {entry.status === 'success'
                          ? 'Success'
                          : entry.status === 'blocked'
                            ? 'Blocked'
                            : 'Error'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                      {entry.durationMs.toFixed(1)} ms
                    </td>
                    <td className="py-3 px-5 text-slate-600 max-w-md truncate">
                      {entry.errorMessage || entry.outputPreview || entry.inputSummary}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

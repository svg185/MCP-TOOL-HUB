import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { hubApi, type OverviewResponse } from '../services/api';

interface DashboardOverviewProps {
  onNavigate: (tab: string) => void;
  automationKillSwitch: boolean;
  onToggleKillSwitch: (enabled: boolean) => Promise<void>;
}

interface ResourcePoint {
  time: string;
  cpu: number;
  memory: number;
}

export function DashboardOverview({
  onNavigate,
  automationKillSwitch,
  onToggleKillSwitch,
}: DashboardOverviewProps) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [history, setHistory] = useState<ResourcePoint[]>([]);
  const [quickOutput, setQuickOutput] = useState<{
    tool: string;
    durationMs: number;
    payload: string;
  } | null>(null);
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    try {
      const data = await hubApi.getOverview();
      setOverview(data);
      if (data.telemetryHistory && data.telemetryHistory.length > 0) {
        setHistory(data.telemetryHistory);
      } else {
        const label = new Date(data.system.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setHistory((prev) => [
          ...prev.slice(-11),
          {
            time: label,
            cpu: data.system.cpuUsagePercent,
            memory: data.system.memoryUsagePercent,
          },
        ]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load server overview.');
    }
  };

  useEffect(() => {
    loadOverview();
    const timer = window.setInterval(loadOverview, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const runQuickTool = async (toolName: string) => {
    setRunningTool(toolName);
    try {
      const res = await hubApi.callMcpTool(toolName, {});
      setQuickOutput({
        tool: toolName,
        durationMs: res.result.meta.durationMs,
        payload: JSON.stringify(res.result.meta.data ?? res.result.meta.error, null, 2),
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tool invocation failed');
    } finally {
      setRunningTool(null);
    }
  };

  if (!overview) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 bg-white border border-slate-200 rounded-lg p-5 animate-pulse"
            />
          ))}
        </div>
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 text-sm">
            {error}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header summary strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            MCP Protocol {overview.mcpProtocolVersion} · {overview.system.platform} {overview.system.arch} · Host {overview.system.hostname}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ML-MCP HUB Control Plane
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Centralized Model Context Protocol server, Hybrid RAG retrieval engine, Scikit-style ML workspace, and Phase 1 Windows 11 Foundation blueprint.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onToggleKillSwitch(!automationKillSwitch)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              automationKillSwitch
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {automationKillSwitch ? (
              <ShieldAlert className="w-4 h-4 text-amber-700" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            )}
            <span>
              Automation Kill Switch: {automationKillSwitch ? 'Armed (Blocked)' : 'Disarmed'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('architecture')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Phase 1 Setup Blueprint</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Grid — Flat single-elevation cards, clean unboxed metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Registered MCP Tools</p>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Explore
            </button>
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {overview.totalTools}
          </p>
          <p className="text-xs text-slate-500">
            {overview.categoriesCount} modular tool categories · JSON-RPC 2.0
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">RAG Knowledge Index</p>
            <button
              type="button"
              onClick={() => onNavigate('rag')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Open RAG
            </button>
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {overview.ragDocumentsCount}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {overview.ragChunksCount} hybrid chunks · BM25 + Vector RRF
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Active AI Provider</p>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Configure
            </button>
          </div>
          <p className="text-lg font-bold font-mono text-slate-900 leading-9">
            {overview.activeModel}
          </p>
          <p className="text-xs text-slate-500">
            Provider: {overview.activeProvider} · {overview.geminiConfigured ? 'Server key ready' : 'Local / extractive mode'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Trained ML Models</p>
            <button
              type="button"
              onClick={() => onNavigate('ml')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              ML Center
            </button>
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {overview.trainedModelsCount}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            CPU {overview.system.cpuUsagePercent}% · RAM {overview.system.memoryUsagePercent}%
          </p>
        </div>
      </div>

      {/* Main 2-column grid: System Telemetry Chart + Phase 1 Quick Test */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Live Host Resource Utilization
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {overview.system.cpuCores} logical cores · {overview.system.memoryUsedGb} / {overview.system.memoryTotalGb} GB RAM · Disk {overview.system.diskUsagePercent}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              Full system monitor
            </button>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU %"
                  stroke="#2563EB"
                  fill="#DBEAFE"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="memory"
                  name="Memory %"
                  stroke="#0F766E"
                  fill="#CCFBF1"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Phase 1 Foundation Quick Check
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Invoke the three baseline MCP tools over JSON-RPC 2.0 right now.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {['system_info', 'cpu_usage', 'memory_usage'].map((tool) => (
                <button
                  key={tool}
                  type="button"
                  disabled={runningTool === tool}
                  onClick={() => runQuickTool(tool)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3 h-3 shrink-0" />
                  <span className="font-mono">{tool}</span>
                </button>
              ))}
            </div>

            {quickOutput ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>Last result: {quickOutput.tool}</span>
                  <span>{quickOutput.durationMs} ms</span>
                </div>
                <pre className="bg-slate-950 text-slate-100 text-xs font-mono p-3.5 rounded-lg overflow-auto max-h-44 leading-relaxed">
                  {quickOutput.payload}
                </pre>
              </div>
            ) : (
              <div className="border border-dashed border-slate-200 rounded-lg p-5 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-700">
                  Ready for live MCP verification
                </p>
                <p className="text-xs text-slate-500">
                  Select system_info, cpu_usage, or memory_usage above to inspect validated JSON-RPC 2.0 output.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Recent Tool Executions Audit Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Tool Executions</h2>
            <p className="text-xs text-slate-500">
              Latest audited invocations across MCP Server, RAG, and ML engines
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
          >
            View all logs
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Tool</th>
                <th className="py-3 px-4">Category · Permission</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-6">Output / Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {overview.recentLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {log.toolName}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {log.category} · {log.permission}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                    <span
                      className={
                        log.status === 'success'
                          ? 'text-emerald-700'
                          : log.status === 'blocked'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }
                    >
                      {log.status === 'success'
                        ? 'Success'
                        : log.status === 'blocked'
                          ? 'Blocked'
                          : 'Error'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 text-right whitespace-nowrap">
                    {log.durationMs.toFixed(1)} ms
                  </td>
                  <td className="py-3 px-6 text-xs text-slate-600 max-w-md truncate">
                    {log.errorMessage || log.outputPreview || 'Completed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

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
import { Pause, Play, RefreshCw } from 'lucide-react';
import { hubApi } from '../services/api';
import type { SystemMetricsSnapshot } from '../types/hub';

interface MetricPoint {
  time: string;
  cpu: number;
  memory: number;
}

interface SystemMonitorProps {
  liveTelemetry?: SystemMetricsSnapshot | null;
  wsConnected?: boolean;
}

export function SystemMonitor({ liveTelemetry, wsConnected }: SystemMonitorProps) {
  const [metrics, setMetrics] = useState<SystemMetricsSnapshot | null>(null);
  const [series, setSeries] = useState<MetricPoint[]>([]);
  const [autoPoll, setAutoPoll] = useState(true);

  const appendPoint = (snap: SystemMetricsSnapshot) => {
    setMetrics(snap);
    const label = new Date(snap.timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setSeries((prev) => [
      ...prev.slice(-19),
      { time: label, cpu: snap.cpuUsagePercent, memory: snap.memoryUsagePercent },
    ]);
  };

  const pollMetrics = async () => {
    const snap = await hubApi.getSystemMetrics();
    appendPoint(snap);
  };

  useEffect(() => {
    if (liveTelemetry && autoPoll) {
      appendPoint(liveTelemetry);
    }
  }, [liveTelemetry, autoPoll]);

  useEffect(() => {
    pollMetrics();
    if (!autoPoll || wsConnected) return;
    const id = window.setInterval(pollMetrics, 3000);
    return () => window.clearInterval(id);
  }, [autoPoll, wsConnected]);

  if (!metrics) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  const uptimeHours = (metrics.uptimeSeconds / 3600).toFixed(1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            Host: {metrics.hostname} · {metrics.platform} {metrics.release} ({metrics.arch}) · Uptime {uptimeHours}h
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            System Resource Monitor
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoPoll((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {autoPoll ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{autoPoll ? 'Pause Polling' : 'Resume Polling'}</span>
          </button>
          <button
            type="button"
            onClick={pollMetrics}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sample Now</span>
          </button>
        </div>
      </div>

      {/* Hardware Telemetry KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">CPU Utilization</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {metrics.cpuUsagePercent}%
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.cpuCores} cores · Load {metrics.loadAverage.join(' / ')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Memory (RAM)</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {metrics.memoryUsagePercent}%
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.memoryUsedGb} GB used / {metrics.memoryTotalGb} GB total
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Workspace Storage</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {metrics.diskUsagePercent}%
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.diskUsedGb} GB used / {metrics.diskTotalGb} GB capacity
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Network Interfaces</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {metrics.networkInterfaces.length}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {metrics.cpuModel}
          </p>
        </div>
      </div>

      {/* Live Chart */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Real-Time CPU & Memory Telemetry
        </h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
              <Tooltip />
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
                name="RAM %"
                stroke="#0D9488"
                fill="#CCFBF1"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Processes & Network Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Active Hub Services</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">PID</th>
                  <th className="py-2.5 px-3">Process</th>
                  <th className="py-2.5 px-3 text-right">CPU %</th>
                  <th className="py-2.5 px-5 text-right">RAM MB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {metrics.processes.map((proc) => (
                  <tr key={proc.pid}>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-slate-600">
                      {proc.pid}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                      {proc.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700">
                      {proc.cpuPercent}%
                    </td>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-right text-slate-700">
                      {proc.memoryMb} MB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Network Interfaces</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Adapter</th>
                  <th className="py-2.5 px-3">Address</th>
                  <th className="py-2.5 px-3">Family</th>
                  <th className="py-2.5 px-5">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {metrics.networkInterfaces.slice(0, 8).map((iface, i) => (
                  <tr key={`${iface.name}_${iface.address}_${i}`}>
                    <td className="py-2.5 px-5 font-mono font-medium text-slate-900">
                      {iface.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                      {iface.address}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{iface.family}</td>
                    <td className="py-2.5 px-5 text-slate-600">
                      {iface.internal ? 'Loopback' : 'External'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

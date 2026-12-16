import { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, Terminal } from 'lucide-react';
import { hubApi } from '../services/api';
import { ArchitectureBlueprint } from './ArchitectureBlueprint';
import type { McpToolDefinition } from '../types/hub';

interface McpServerManagerProps {
  automationKillSwitch: boolean;
  onToggleKillSwitch: (enabled: boolean) => Promise<void>;
  wsConnected: boolean;
}

export function McpServerManager({
  automationKillSwitch,
  onToggleKillSwitch,
  wsConnected,
}: McpServerManagerProps) {
  const [tools, setTools] = useState<McpToolDefinition[]>([]);
  const [rpcTestResult, setRpcTestResult] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const loadRegistry = async () => {
    setLoading(true);
    try {
      const res = await hubApi.getTools();
      setTools(res.tools);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegistry();
  }, []);

  const runToolsListRpc = async () => {
    const res = await fetch('/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 101, method: 'tools/list', params: {} }),
    });
    const json = await res.json();
    setRpcTestResult(
      JSON.stringify(
        {
          jsonrpc: json.jsonrpc,
          id: json.id,
          tool_count: json.result?.tools?.length ?? 0,
          sample_tools: (json.result?.tools || []).slice(0, 6).map((t: McpToolDefinition) => ({
            name: t.name,
            category: t.category,
            permission: t.permission,
          })),
        },
        null,
        2
      )
    );
  };

  const categoryCounts = Array.from(
    tools.reduce((map, t) => map.set(t.category, (map.get(t.category) || 0) + 1), new Map<string, number>())
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            MCP Protocol 2025-03-26 · Endpoint POST /api/mcp · WebSocket{' '}
            {wsConnected ? 'Connected (/ws)' : 'Connecting...'}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            MCP Server Management & Architecture
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={runToolsListRpc}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Test JSON-RPC tools/list</span>
          </button>
          <button
            type="button"
            onClick={loadRegistry}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload Registry</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleKillSwitch(!automationKillSwitch)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              automationKillSwitch
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            {automationKillSwitch ? (
              <ShieldAlert className="w-4 h-4 text-amber-700" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            )}
            <span>Kill Switch: {automationKillSwitch ? 'Armed' : 'Disarmed'}</span>
          </button>
        </div>
      </div>

      {/* Category Distribution & RPC Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Modular Tool Registration Summary ({tools.length} Tools)
            </h2>
            <span className="text-xs font-mono text-slate-500">Auto-discovered plugin registry</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {categoryCounts.map(([cat, count]) => (
              <div key={cat} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500 uppercase tracking-wide">{cat}</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {count}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Live JSON-RPC Discovery Probe</h2>
          <p className="text-xs text-slate-500">
            Click &ldquo;Test JSON-RPC tools/list&rdquo; to invoke the live MCP protocol endpoint.
          </p>
          <pre className="bg-slate-950 text-slate-100 p-4 rounded-lg text-xs font-mono overflow-auto max-h-56">
            {rpcTestResult ||
              '{\n  "endpoint": "POST /api/mcp",\n  "methods": ["tools/list", "tools/call"],\n  "status": "ready"\n}'}
          </pre>
        </section>
      </div>

      {/* Preserved 6-Layer Architecture, Security & Phase 1 PowerShell Blueprint */}
      <ArchitectureBlueprint />
    </div>
  );
}

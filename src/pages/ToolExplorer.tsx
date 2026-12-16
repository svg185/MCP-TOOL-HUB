import { useEffect, useMemo, useState } from 'react';
import { Play, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { hubApi } from '../services/api';
import type { McpToolDefinition, ToolCategory } from '../types/hub';

interface ToolExplorerProps {
  automationKillSwitch: boolean;
  onToggleKillSwitch: (enabled: boolean) => Promise<void>;
}

const CATEGORY_LABELS: Record<'all' | ToolCategory, string> = {
  all: 'All Categories',
  system: 'System',
  files: 'Files',
  automation: 'Automation',
  python: 'Python',
  ml: 'ML',
  data_science: 'Data Science',
  ai: 'AI',
  rag: 'RAG',
  advanced: 'Advanced',
};

export function ToolExplorer({
  automationKillSwitch,
  onToggleKillSwitch,
}: ToolExplorerProps) {
  const [tools, setTools] = useState<McpToolDefinition[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<'all' | ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTool, setSelectedTool] = useState<McpToolDefinition | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, unknown>>({});
  const [running, setRunning] = useState(false);
  const [lastRpcRequest, setLastRpcRequest] = useState<string>('');
  const [lastRpcResponse, setLastRpcResponse] = useState<{
    ok: boolean;
    durationMs: number;
    body: string;
  } | null>(null);

  useEffect(() => {
    hubApi.getTools().then((res) => {
      setTools(res.tools);
      if (res.tools.length > 0) {
        selectToolWithDefaults(res.tools[0]);
      }
    });
  }, []);

  const selectToolWithDefaults = (tool: McpToolDefinition) => {
    setSelectedTool(tool);
    const defaults: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(tool.inputSchema.properties)) {
      if (schema.default !== undefined) {
        defaults[key] = schema.default;
      } else if (schema.type === 'boolean') {
        defaults[key] = false;
      } else if (schema.type === 'number') {
        defaults[key] = 0;
      } else {
        defaults[key] = '';
      }
    }
    setParamValues(defaults);
    setLastRpcResponse(null);
  };

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tools.filter((tool) => {
      const catMatch = selectedCategory === 'all' || tool.category === selectedCategory;
      const queryMatch =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q);
      return catMatch && queryMatch;
    });
  }, [tools, selectedCategory, searchQuery]);

  const handleExecute = async () => {
    if (!selectedTool) return;
    setRunning(true);
    const reqPayload = {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name: selectedTool.name, arguments: paramValues },
    };
    setLastRpcRequest(JSON.stringify(reqPayload, null, 2));

    try {
      const res = await hubApi.callMcpTool(selectedTool.name, paramValues);
      setLastRpcResponse({
        ok: res.result.meta.ok,
        durationMs: res.result.meta.durationMs,
        body: JSON.stringify(res.result.meta, null, 2),
      });
    } catch (err) {
      setLastRpcResponse({
        ok: false,
        durationMs: 0,
        body: JSON.stringify(
          { ok: false, error: err instanceof Error ? err.message : 'Execution failed' },
          null,
          2
        ),
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            MCP JSON-RPC 2.0 Registry · {tools.length} Modular Tools across 9 Categories
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            MCP Tool Explorer & Sandbox
          </h1>
        </div>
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
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="tool-search" className="sr-only">
            Search MCP tools
          </label>
          <input
            id="tool-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter tools by name, schema, or description..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(Object.keys(CATEGORY_LABELS) as ('all' | ToolCategory)[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Split Master-Detail Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Registered Tools List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
          {filteredTools.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No tools match your search filter.
            </div>
          ) : (
            filteredTools.map((tool) => {
              const isSelected = selectedTool?.name === tool.name;
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => selectToolWithDefaults(tool)}
                  className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {tool.name}
                    </span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {CATEGORY_LABELS[tool.category]} · {tool.permission}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                    {tool.description}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Schema Inspector & Live JSON-RPC 2.0 Executor */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          {selectedTool ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    Category: {CATEGORY_LABELS[selectedTool.category]} · Permission: {selectedTool.permission} · Timeout: {selectedTool.timeoutMs}ms
                  </p>
                  <h2 className="text-lg font-bold font-mono text-slate-900">
                    {selectedTool.name}
                  </h2>
                  <p className="text-sm text-slate-600">{selectedTool.description}</p>
                </div>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleExecute}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{running ? 'Executing...' : 'Execute Tool'}</span>
                </button>
              </div>

              {/* Dynamic Parameter Inputs */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-700">Input Parameters</h3>
                {Object.keys(selectedTool.inputSchema.properties).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    This tool takes no input parameters. Click Execute Tool to run.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {Object.entries(selectedTool.inputSchema.properties).map(([key, schema]) => {
                      const isReq = selectedTool.inputSchema.required.includes(key);
                      const val = paramValues[key];
                      const inputId = `param-${selectedTool.name}-${key}`;

                      return (
                        <div key={key} className="space-y-1">
                          <label
                            htmlFor={inputId}
                            className="flex items-center justify-between text-xs font-medium text-slate-800"
                          >
                            <span className="font-mono">
                              {key}
                              {isReq ? ' *' : ''}
                            </span>
                            <span className="text-slate-400 font-normal">{schema.type}</span>
                          </label>
                          <p className="text-xs text-slate-500">{schema.description}</p>

                          {schema.enum ? (
                            <select
                              id={inputId}
                              value={String(val ?? '')}
                              onChange={(e) =>
                                setParamValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                            >
                              {schema.enum.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : schema.type === 'boolean' ? (
                            <label className="inline-flex items-center gap-2 text-sm text-slate-700 pt-1">
                              <input
                                id={inputId}
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) =>
                                  setParamValues((prev) => ({ ...prev, [key]: e.target.checked }))
                                }
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span>Enabled</span>
                            </label>
                          ) : schema.type === 'number' ? (
                            <input
                              id={inputId}
                              type="number"
                              value={Number(val ?? 0)}
                              onChange={(e) =>
                                setParamValues((prev) => ({
                                  ...prev,
                                  [key]: Number(e.target.value),
                                }))
                              }
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                            />
                          ) : key === 'code' || key === 'content' || key === 'text' ? (
                            <textarea
                              id={inputId}
                              rows={4}
                              value={String(val ?? '')}
                              onChange={(e) =>
                                setParamValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                            />
                          ) : (
                            <input
                              id={inputId}
                              type="text"
                              value={String(val ?? '')}
                              onChange={(e) =>
                                setParamValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Execution Result Inspector */}
              {lastRpcResponse && (
                <div className="space-y-3 pt-4 border-t border-slate-200">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`font-semibold ${
                        lastRpcResponse.ok ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {lastRpcResponse.ok ? 'Execution Succeeded' : 'Execution Blocked / Error'}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      Duration: {lastRpcResponse.durationMs} ms
                    </span>
                  </div>
                  <pre className="bg-slate-950 text-slate-100 p-4 rounded-lg text-xs font-mono overflow-auto max-h-80 leading-relaxed">
                    {lastRpcResponse.body}
                  </pre>
                  {lastRpcRequest && (
                    <details className="text-xs text-slate-500">
                      <summary className="cursor-pointer hover:text-slate-800 font-medium">
                        Inspect MCP JSON-RPC 2.0 Request Frame
                      </summary>
                      <pre className="mt-2 bg-slate-100 text-slate-800 p-3 rounded-lg font-mono overflow-auto">
                        {lastRpcRequest}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a tool from the registry to inspect its schema.</p>
          )}
        </div>
      </div>
    </div>
  );
}

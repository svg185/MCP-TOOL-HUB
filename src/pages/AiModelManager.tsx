import { useEffect, useState, type FormEvent } from 'react';
import { Check, Cpu, FolderCheck, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { hubApi } from '../services/api';
import type { AiProviderConfig } from '../types/hub';

type VerifyResult = Awaited<ReturnType<typeof hubApi.verifyAiProviders>>;
type OllamaResult = Awaited<ReturnType<typeof hubApi.probeOllama>>;

export function AiModelManager() {
  const [config, setConfig] = useState<AiProviderConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [probingOllama, setProbingOllama] = useState(false);
  const [ollamaResult, setOllamaResult] = useState<OllamaResult | null>(null);

  const [prompt, setPrompt] = useState(
    'Design a concise checklist for verifying Phase 1 MCP stdio communication on Windows 11.'
  );
  const [systemInstruction, setSystemInstruction] = useState(
    'You are a senior MCP and Python systems architect. Keep answers crisp and actionable.'
  );
  const [generating, setGenerating] = useState(false);
  const [output, setOutput] = useState<{
    text: string;
    modelUsed: string;
    providerUsed?: string;
    latencyMs: number;
  } | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  useEffect(() => {
    hubApi.getAiConfig().then(setConfig);
  }, []);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const updated = await hubApi.updateAiConfig(config);
      setConfig(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyGemini = async () => {
    setVerifying(true);
    try {
      const res = await hubApi.verifyAiProviders();
      setVerifyResult(res);
    } finally {
      setVerifying(false);
    }
  };

  const handleProbeOllama = async () => {
    setProbingOllama(true);
    try {
      const res = await hubApi.probeOllama();
      setOllamaResult(res);
    } finally {
      setProbingOllama(false);
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenError(null);
    setGenerating(true);
    try {
      const res = await hubApi.generateAi({ prompt, systemInstruction });
      setOutput(res);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  if (!config) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Primary Provider: Google Gemini · Server-Side Credential Isolation · Active: {config.activeProvider} / {config.activeModel}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            AI Model Manager
          </h1>
        </div>
        <button
          type="button"
          onClick={handleVerifyGemini}
          disabled={verifying}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{verifying ? 'Verifying Gemini...' : 'Verify Gemini Connection'}</span>
        </button>
      </div>

      {/* Server Provider Verification & Sandbox Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Primary Provider (Google Gemini)</p>
          <p className="text-sm font-semibold text-slate-900">
            {verifyResult
              ? verifyResult.gemini.connected
                ? 'Connected (Live API Verified)'
                : verifyResult.gemini.configured
                  ? 'Configured (Check Details)'
                  : 'GEMINI_API_KEY Not Set'
              : config.geminiConfigured
                ? 'Server Key Configured'
                : 'GEMINI_API_KEY Required'}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            {verifyResult
              ? verifyResult.gemini.message
              : 'Uses GEMINI_API_KEY strictly on the backend for generation & gemini-embedding-2 vectors.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Optional Cloud / Local Providers</p>
          <p className="text-sm font-semibold text-slate-900">
            OpenAI: {config.openaiConfigured ? 'Configured' : 'Optional (Not Set)'}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            {ollamaResult
              ? ollamaResult.message
              : 'OpenAI and Ollama are optional. ML-MCP HUB runs completely with Google Gemini alone.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <FolderCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>MCP_SANDBOX_ROOT (Auto-Initialized)</span>
          </div>
          <p className="text-xs font-mono text-slate-900 break-all">{config.sandboxRoot}</p>
          <p className="text-xs text-slate-500">
            All file tools are confined to this initialized workspace directory.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Provider Configuration */}
        <form
          onSubmit={handleSaveConfig}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Provider Configuration</h2>
            <span className="text-xs font-medium text-emerald-700">
              {config.geminiConfigured ? 'Gemini Server Key Active' : 'Server Secrets Required'}
            </span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="active-provider" className="text-xs font-medium text-slate-700">
              Active LLM Provider
            </label>
            <select
              id="active-provider"
              value={config.activeProvider}
              onChange={(e) => {
                const provider = e.target.value as AiProviderConfig['activeProvider'];
                const nextModel =
                  provider === 'gemini'
                    ? 'gemini-4-hydrogen'
                    : provider === 'ollama'
                      ? config.ollamaModel
                      : config.openaiModel;
                setConfig({ ...config, activeProvider: provider, activeModel: nextModel });
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="gemini">Google Gemini (Primary · Server-Side Interactions API)</option>
              <option value="ollama">Ollama (Optional Local Loopback Runtime)</option>
              <option value="openai">OpenAI (Optional · Requires Server OPENAI_API_KEY)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="gemini-model" className="text-xs font-medium text-slate-700">
              Google Gemini Model (Primary)
            </label>
            <select
              id="gemini-model"
              value={config.activeProvider === 'gemini' ? config.activeModel : 'gemini-4-hydrogen'}
              onChange={(e) =>
                setConfig({
                  ...config,
                  activeProvider: 'gemini',
                  activeModel: e.target.value,
                })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Gemini 4 Flash)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast Lightweight)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="thinking-level" className="text-xs font-medium text-slate-700">
              Reasoning Depth (Gemini 4 Thinking Level)
            </label>
            <select
              id="thinking-level"
              value={config.thinkingLevel}
              onChange={(e) =>
                setConfig({
                  ...config,
                  thinkingLevel: e.target.value as AiProviderConfig['thinkingLevel'],
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="low">Low (Lowest Latency)</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Deep Reasoning)</option>
            </select>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Optional Provider Targets (Not Required)
              </p>
              <button
                type="button"
                onClick={handleProbeOllama}
                disabled={probingOllama}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{probingOllama ? 'Checking...' : 'Check Local Ollama'}</span>
              </button>
            </div>
            <div className="space-y-1">
              <label htmlFor="ollama-url" className="text-xs font-medium text-slate-600">
                Optional Ollama Local Loopback URL
              </label>
              <input
                id="ollama-url"
                type="text"
                value={config.ollamaBaseUrl}
                onChange={(e) => setConfig({ ...config, ollamaBaseUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ollama-model" className="text-xs font-medium text-slate-600">
                  Optional Ollama Model
                </label>
                <input
                  id="ollama-model"
                  type="text"
                  value={config.ollamaModel}
                  onChange={(e) => setConfig({ ...config, ollamaModel: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="openai-model" className="text-xs font-medium text-slate-600">
                  Optional OpenAI Model
                </label>
                <input
                  id="openai-model"
                  type="text"
                  value={config.openaiModel}
                  onChange={(e) => setConfig({ ...config, openaiModel: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              API credentials (GEMINI_API_KEY and optional OPENAI_API_KEY) remain strictly on the server and are never exposed in browser UI.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {savedNotice ? <Check className="w-4 h-4" /> : <Cpu className="w-4 h-4" />}
            <span>{savedNotice ? 'Configuration Saved' : 'Apply Provider Settings'}</span>
          </button>
        </form>

        {/* Right: Live Prompt Testbench */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Inference Testbench
            </h2>
            <p className="text-xs text-slate-500">
              Tests the server-side AI provider route (/api/ai/generate) and logs latency to Execution Logs.
            </p>
          </div>

          <form onSubmit={handleGenerate} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="ai-sys-inst" className="text-xs font-medium text-slate-700">
                System Instruction
              </label>
              <input
                id="ai-sys-inst"
                type="text"
                value={systemInstruction}
                onChange={(e) => setSystemInstruction(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ai-prompt" className="text-xs font-medium text-slate-700">
                Prompt
              </label>
              <textarea
                id="ai-prompt"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{generating ? 'Generating...' : 'Run Model Inference'}</span>
              </button>
            </div>
          </form>

          {genError && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
              {genError}
            </div>
          )}

          {output && (
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                <span>Model: {output.modelUsed}</span>
                <span>{output.latencyMs} ms</span>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                {output.text}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

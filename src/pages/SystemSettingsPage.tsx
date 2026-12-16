import { useEffect, useState, type FormEvent } from 'react';
import { Check, FolderOpen, Settings } from 'lucide-react';
import { hubApi } from '../services/api';
import type { SystemSettingsConfig } from '../types/hub';

interface SystemSettingsPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: (next: 'light' | 'dark') => void;
}

export function SystemSettingsPage({ theme, onToggleTheme }: SystemSettingsPageProps) {
  const [settings, setSettings] = useState<SystemSettingsConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    hubApi.getSettings().then(setSettings).catch(() => {});
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await hubApi.updateSettings(settings);
      setSettings(updated);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            SQLite-Backed Configuration · Auto-Initialized Storage Directories · UI Appearance
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            System Settings & Storage Paths
          </h1>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => onToggleTheme('light')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              theme === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Light Mode
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('dark')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              theme === 'dark' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            Dark Mode
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-600" />
            <span>Engine Defaults & Limits</span>
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="set-chunk" className="text-xs font-medium text-slate-700">
                Default RAG Chunk Size (chars)
              </label>
              <input
                id="set-chunk"
                type="number"
                value={settings.chunkSizeDefault}
                onChange={(e) =>
                  setSettings({ ...settings, chunkSizeDefault: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-overlap" className="text-xs font-medium text-slate-700">
                Default RAG Overlap (chars)
              </label>
              <input
                id="set-overlap"
                type="number"
                value={settings.chunkOverlapDefault}
                onChange={(e) =>
                  setSettings({ ...settings, chunkOverlapDefault: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-timeout" className="text-xs font-medium text-slate-700">
                MCP Tool Timeout (ms)
              </label>
              <input
                id="set-timeout"
                type="number"
                value={settings.toolTimeoutMs}
                onChange={(e) =>
                  setSettings({ ...settings, toolTimeoutMs: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-upload" className="text-xs font-medium text-slate-700">
                Max Document Size (MB)
              </label>
              <input
                id="set-upload"
                type="number"
                value={settings.maxUploadSizeMb}
                onChange={(e) =>
                  setSettings({ ...settings, maxUploadSizeMb: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.requireApprovalForDestructive}
              onChange={(e) =>
                setSettings({ ...settings, requireApprovalForDestructive: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Require Explicit Confirmation for Destructive Operations</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {saved && <Check className="w-3.5 h-3.5" />}
            <span>{saved ? 'Settings Persisted' : 'Save System Settings'}</span>
          </button>
        </form>

        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-emerald-600" />
            <span>Initialized Storage & Sandbox Directories</span>
          </h2>
          <div className="space-y-2.5 text-xs">
            {Object.entries(settings.storagePaths).map(([key, dir]) => (
              <div
                key={key}
                className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-0.5"
              >
                <span className="font-semibold text-slate-700 uppercase tracking-wide">{key}</span>
                <span className="font-mono text-slate-600 break-all">{dir}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

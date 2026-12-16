import { useState } from 'react';
import { Check, Copy, Download, FileCode2, Layers, Shield, Terminal } from 'lucide-react';
import {
  ARCHITECTURE_LAYERS,
  buildWindowsBootstrapScript,
  DEPENDENCY_MATRIX,
  PHASE1_FILES,
  PHASE1_POWERSHELL_COMMANDS,
  SECURITY_BOUNDARIES,
} from '../data/phase1Blueprint';

type SubTab = 'architecture' | 'security' | 'dependencies' | 'phase1';

const REFERENCE_DIAGRAMS = [
  {
    src: '/assets/aistudio/Screenshot_2026-12-15_175743_9bbc5e78.png',
    title: 'System Layered Architecture',
    caption: 'Client Layer -> MCP Server Layer -> RAG, ML, System & Advanced Engines -> Local Storage',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-15_175931_9b27f4cc.png',
    title: 'Advanced Hybrid RAG Pipeline',
    caption: 'Documents -> Chunking -> Embeddings -> ChromaDB -> Hybrid Retrieval & Reranking -> Grounded Response',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-15_175837_2cb5f06f.png',
    title: 'Modular MCP Tool Categories',
    caption: 'Categorized plugin architecture covering System, Files, Automation, Python, ML, Data Science, AI, RAG, and Advanced tools',
  },
  {
    src: '/assets/aistudio/Screenshot_2026-12-15_180051_f61601d3.png',
    title: 'Phased Implementation Roadmap',
    caption: 'Incremental delivery from Phase 1 MCP Foundation through RAG, ML, Advanced Tools, and React UI',
  },
];

export function ArchitectureBlueprint() {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('phase1');
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [depFilter, setDepFilter] = useState<'all' | 'python' | 'node'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const downloadBootstrapPs1 = () => {
    const script = buildWindowsBootstrapScript();
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'setup_ml_mcp_hub_phase1.ps1';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const filteredDeps = DEPENDENCY_MATRIX.filter((dep) => {
    if (depFilter === 'python') return dep.ecosystem.startsWith('Python');
    if (depFilter === 'node') return dep.ecosystem.startsWith('Node');
    return true;
  });

  const selectedFile = PHASE1_FILES[selectedFileIndex] || PHASE1_FILES[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Target Root: D:\ML-MCP-HUB · Windows 11 · Python 3.11+ & Node.js 20+
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            System Architecture & Phase 1 Foundation
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Complete 6-layer architectural breakdown, security trust boundaries, compatible Python & Node.js dependency matrix, and ready-to-run Windows 11 Phase 1 MCP server code.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadBootstrapPs1}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Download Phase 1 PowerShell Script (.ps1)</span>
        </button>
      </div>

      {/* Segmented Section Tabs */}
      <div
        role="tablist"
        aria-label="Architecture Blueprint Sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
      >
        {[
          { id: 'phase1' as const, label: 'Phase 1 Code & PowerShell', icon: Terminal },
          { id: 'architecture' as const, label: '6-Layer Architecture', icon: Layers },
          { id: 'security' as const, label: 'Security Boundaries', icon: Shield },
          { id: 'dependencies' as const, label: 'Dependency Matrix', icon: FileCode2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PHASE 1 SETUP & COMPLETE PYTHON FILES */}
      {activeSubTab === 'phase1' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Windows 11 PowerShell Setup Commands (D:\ML-MCP-HUB)
                </h2>
                <p className="text-xs text-slate-500">
                  Creates the full modular folder tree, Python 3.11 virtual environment, installs Phase 1 packages, and runs MCP tests.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('ps_commands', PHASE1_POWERSHELL_COMMANDS)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedId === 'ps_commands' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'ps_commands' ? 'Copied' : 'Copy PowerShell'}</span>
              </button>
            </div>
            <pre className="bg-slate-950 text-slate-100 p-5 text-xs font-mono overflow-x-auto leading-relaxed max-h-96">
              {PHASE1_POWERSHELL_COMMANDS}
            </pre>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Phase 1 Complete Python MCP Server Source Files
                </h2>
                <p className="text-xs text-slate-500">
                  Zero-placeholder implementation of ToolRegistry, ToolExecutor, PermissionPolicy, system_info, cpu_usage, memory_usage, and pytest MCP stdio tests.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(selectedFile.path, selectedFile.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedId === selectedFile.path ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === selectedFile.path ? 'Copied File' : 'Copy Active File'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-100">
                {PHASE1_FILES.map((file, idx) => {
                  const shortName = file.path.replace('D:\\ML-MCP-HUB\\', '');
                  const isActive = idx === selectedFileIndex;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedFileIndex(idx)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50/70 text-blue-900'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <p className="text-xs font-mono font-semibold break-all">{shortName}</p>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{file.summary}</p>
                    </button>
                  );
                })}
              </div>
              <div className="lg:col-span-8 flex flex-col">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-medium text-slate-700 truncate">
                    {selectedFile.path}
                  </span>
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {selectedFile.content.split('\n').length} lines
                  </span>
                </div>
                <pre className="bg-slate-950 text-slate-100 p-5 text-xs font-mono overflow-auto max-h-[540px] leading-relaxed flex-1">
                  {selectedFile.content}
                </pre>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: 6-LAYER ARCHITECTURE + REFERENCE DIAGRAMS */}
      {activeSubTab === 'architecture' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <article
                key={layer.id}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {layer.order}. {layer.name}
                  </h2>
                  <span className="text-xs font-mono text-slate-500 shrink-0">
                    {layer.directory}
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-600">{layer.tagline}</p>
                <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                  {layer.responsibilities.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p className="text-xs font-mono text-slate-500 pt-2 border-t border-slate-100">
                  Interfaces: {layer.interfaces}
                </p>
              </article>
            ))}
          </div>

          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Reference Architectural Diagrams
              </h2>
              <p className="text-xs text-slate-500">
                Visual specifications for system layering, tool taxonomy, hybrid RAG dataflow, and phased roadmap.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {REFERENCE_DIAGRAMS.map((diagram) => (
                <figure
                  key={diagram.src}
                  className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
                >
                  <div className="bg-slate-50 p-4 flex items-center justify-center min-h-[240px] border-b border-slate-100">
                    {!failedImages[diagram.src] ? (
                      <img
                        src={diagram.src}
                        alt={diagram.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [diagram.src]: true }))
                        }
                        className="max-h-72 w-auto object-contain rounded"
                      />
                    ) : (
                      <div className="text-center p-6 text-xs text-slate-500">
                        <p className="font-semibold text-slate-700">{diagram.title}</p>
                        <p className="mt-1">{diagram.caption}</p>
                      </div>
                    )}
                  </div>
                  <figcaption className="p-4 space-y-1">
                    <p className="text-sm font-semibold text-slate-900">{diagram.title}</p>
                    <p className="text-xs text-slate-600">{diagram.caption}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SECURITY BOUNDARIES */}
      {activeSubTab === 'security' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Security Boundaries & Defense-in-Depth Controls
            </h2>
            <p className="text-xs text-slate-500">
              Enforced across both the Windows 11 Python MCP server and the live React/Express dashboard backend.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Security Boundary</th>
                  <th className="py-3 px-4">Enforcement Mechanism</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-6">Threat Mitigated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {SECURITY_BOUNDARIES.map((item) => (
                  <tr key={item.boundary} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-6 font-semibold text-slate-900 whitespace-nowrap">
                      {item.boundary}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 text-xs leading-relaxed">
                      {item.mechanism}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.enforcedIn}
                    </td>
                    <td className="py-3.5 px-6 text-xs text-slate-600 leading-relaxed">
                      {item.threatMitigated}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: PINNED DEPENDENCY MATRIX */}
      {activeSubTab === 'dependencies' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Compatible Python 3.11+ & Node.js 20+ Dependency Versions
              </h2>
              <p className="text-xs text-slate-500">
                Pinned for Windows 11 compatibility across Phases 1 through 6 with rationale per package.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'all' as const, label: 'All' },
                { id: 'python' as const, label: 'Python 3.11+' },
                { id: 'node' as const, label: 'Node.js 20+' },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setDepFilter(btn.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    depFilter === btn.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Package</th>
                  <th className="py-3 px-4">Compatible Version</th>
                  <th className="py-3 px-4">Ecosystem · Phase</th>
                  <th className="py-3 px-6">Architectural Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDeps.map((dep) => (
                  <tr key={dep.packageName} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {dep.packageName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-blue-700 whitespace-nowrap">
                      {dep.version}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {dep.ecosystem} · {dep.phase}
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-600 leading-relaxed">
                      {dep.purpose}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

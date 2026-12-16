import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Boxes,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  ScrollText,
  Server,
  Settings,
  Shield,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { useHubSocket } from './hooks/useHubSocket';
import { hubApi } from './services/api';
import { AiChatPage } from './pages/AiChatPage';
import { AiModelManager } from './pages/AiModelManager';
import { DashboardOverview } from './pages/DashboardOverview';
import { DataScienceWorkspace } from './pages/DataScienceWorkspace';
import { DatasetManagerPage } from './pages/DatasetManagerPage';
import { DocumentManagerPage } from './pages/DocumentManagerPage';
import { ExecutionLogs } from './pages/ExecutionLogs';
import { McpServerManager } from './pages/McpServerManager';
import { MlCenter } from './pages/MlCenter';
import { ModelRegistryPage } from './pages/ModelRegistryPage';
import { RagKnowledgeCenter } from './pages/RagKnowledgeCenter';
import { SecurityPermissionsPage } from './pages/SecurityPermissionsPage';
import { SystemMonitor } from './pages/SystemMonitor';
import { SystemSettingsPage } from './pages/SystemSettingsPage';
import { ToolExplorer } from './pages/ToolExplorer';

type NavTabId =
  | 'overview'
  | 'chat'
  | 'mcp_server'
  | 'tools'
  | 'rag'
  | 'documents'
  | 'ml'
  | 'data_science'
  | 'datasets'
  | 'models'
  | 'ai'
  | 'logs'
  | 'system'
  | 'security'
  | 'settings';

const NAV_GROUPS: {
  group: string;
  items: { id: NavTabId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    group: 'Core & AI',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'chat', label: 'AI Chat', icon: MessageSquare },
      { id: 'ai', label: 'AI Provider Settings', icon: Cpu },
    ],
  },
  {
    group: 'MCP Ecosystem',
    items: [
      { id: 'mcp_server', label: 'MCP Server', icon: Server },
      { id: 'tools', label: 'Tool Explorer', icon: Wrench },
    ],
  },
  {
    group: 'RAG & Knowledge',
    items: [
      { id: 'rag', label: 'RAG Knowledge Base', icon: BookOpen },
      { id: 'documents', label: 'Document Manager', icon: FileText },
    ],
  },
  {
    group: 'ML & Data Science',
    items: [
      { id: 'ml', label: 'ML Studio', icon: FlaskConical },
      { id: 'data_science', label: 'Data Science', icon: BarChart3 },
      { id: 'datasets', label: 'Dataset Manager', icon: Database },
      { id: 'models', label: 'Model Registry', icon: Boxes },
    ],
  },
  {
    group: 'Ops & Governance',
    items: [
      { id: 'logs', label: 'Execution History', icon: ScrollText },
      { id: 'system', label: 'Logs & Monitoring', icon: Activity },
      { id: 'security', label: 'Security & Permissions', icon: Shield },
      { id: 'settings', label: 'System Settings', icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const NAV_ALIASES: Record<string, NavTabId> = {
  dashboard: 'overview',
  architecture: 'mcp_server',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [automationKillSwitch, setAutomationKillSwitch] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('ml_mcp_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const { connected: wsConnected, liveTelemetry, liveLogs } = useHubSocket();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('ml_mcp_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    hubApi
      .getOverview()
      .then((res) => setAutomationKillSwitch(res.automationKillSwitch))
      .catch(() => {});
  }, []);

  const handleToggleKillSwitch = async (enabled: boolean) => {
    const res = await hubApi.setKillSwitch(enabled);
    setAutomationKillSwitch(res.automationKillSwitch);
  };

  const activeNavItem = ALL_NAV_ITEMS.find((i) => i.id === activeTab) || ALL_NAV_ITEMS[0];

  const handleNavigate = (tab: string) => {
    const mapped = NAV_ALIASES[tab] || (tab as NavTabId);
    if (ALL_NAV_ITEMS.some((item) => item.id === mapped)) {
      setActiveTab(mapped);
      setMobileNavOpen(false);
    }
  };

  const renderNavList = () => (
    <div className="space-y-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.group} className="space-y-1">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.group}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ML-MCP HUB
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-3 py-4 overflow-y-auto">
          {renderNavList()}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p className="font-mono text-slate-700 font-medium">
            WS: {wsConnected ? 'Live (/ws)' : 'Reconnecting'}
          </p>
          <p>MCP 2025-03-26 · Hybrid RAG</p>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-bold text-slate-900">
                ML-MCP HUB
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 overflow-y-auto">
              {renderNavList()}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="font-medium text-slate-400 hidden sm:inline">Workspace</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{activeNavItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label="Toggle color theme"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(activeTab === 'tools' ? 'chat' : 'tools')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeTab === 'tools' ? 'Open AI Chat' : 'Open Tool Explorer'}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {activeTab === 'overview' && (
            <DashboardOverview
              onNavigate={handleNavigate}
              automationKillSwitch={automationKillSwitch}
              onToggleKillSwitch={handleToggleKillSwitch}
            />
          )}
          {activeTab === 'chat' && <AiChatPage />}
          {activeTab === 'mcp_server' && (
            <McpServerManager
              automationKillSwitch={automationKillSwitch}
              onToggleKillSwitch={handleToggleKillSwitch}
              wsConnected={wsConnected}
            />
          )}
          {activeTab === 'tools' && (
            <ToolExplorer
              automationKillSwitch={automationKillSwitch}
              onToggleKillSwitch={handleToggleKillSwitch}
            />
          )}
          {activeTab === 'rag' && <RagKnowledgeCenter />}
          {activeTab === 'documents' && <DocumentManagerPage />}
          {activeTab === 'ml' && <MlCenter />}
          {activeTab === 'data_science' && <DataScienceWorkspace />}
          {activeTab === 'datasets' && <DatasetManagerPage />}
          {activeTab === 'models' && <ModelRegistryPage />}
          {activeTab === 'ai' && <AiModelManager />}
          {activeTab === 'logs' && <ExecutionLogs liveLogs={liveLogs} />}
          {activeTab === 'system' && (
            <SystemMonitor liveTelemetry={liveTelemetry} wsConnected={wsConnected} />
          )}
          {activeTab === 'security' && (
            <SecurityPermissionsPage
              automationKillSwitch={automationKillSwitch}
              onToggleKillSwitch={handleToggleKillSwitch}
            />
          )}
          {activeTab === 'settings' && (
            <SystemSettingsPage theme={theme} onToggleTheme={setTheme} />
          )}
        </main>
      </div>
    </div>
  );
}

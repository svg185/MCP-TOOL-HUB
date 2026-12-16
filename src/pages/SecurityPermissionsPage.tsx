import { useState, type FormEvent } from 'react';
import { Lock, ShieldAlert, ShieldCheck, Terminal } from 'lucide-react';
import { hubApi } from '../services/api';

interface SecurityPermissionsPageProps {
  automationKillSwitch: boolean;
  onToggleKillSwitch: (enabled: boolean) => Promise<void>;
}

export function SecurityPermissionsPage({
  automationKillSwitch,
  onToggleKillSwitch,
}: SecurityPermissionsPageProps) {
  const [testPath, setTestPath] = useState('../../etc/passwd');
  const [pathOutcome, setPathOutcome] = useState<{
    allowed: boolean;
    sandboxRoot: string;
    resolvedPath?: string;
    reason?: string;
  } | null>(null);

  const [pyCode, setPyCode] = useState('import os\nos.system("whoami")');
  const [pyOutcome, setPyOutcome] = useState<string>('');

  const handleTestPath = async (e: FormEvent) => {
    e.preventDefault();
    const res = await hubApi.testSandboxPath(testPath);
    setPathOutcome(res);
  };

  const handleInspectPython = async (e: FormEvent) => {
    e.preventDefault();
    const res = await hubApi.callMcpTool('python_code_validation', { code: pyCode });
    setPyOutcome(JSON.stringify(res.result.meta.data, null, 2));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Sandbox Path Guard · AST Python Safety · Automation Kill Switch · Server-Side Secrets
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Security & Permissions Governance
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onToggleKillSwitch(!automationKillSwitch)}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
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
            Automation Kill Switch: {automationKillSwitch ? 'Armed (Restricted Blocked)' : 'Disarmed'}
          </span>
        </button>
      </div>

      {/* Permission Tiers */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-semibold text-slate-900">Tool Permission Policy Tiers</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-5">Tier</th>
                <th className="py-3 px-4">Default Policy</th>
                <th className="py-3 px-4">Examples</th>
                <th className="py-3 px-5">Security Enforcement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-3 px-5 font-mono font-semibold text-emerald-800">read_only</td>
                <td className="py-3 px-4 text-slate-700">Allowed</td>
                <td className="py-3 px-4 font-mono text-slate-600">
                  system_info, file_read, rag_query, calculator
                </td>
                <td className="py-3 px-5 text-slate-600">
                  Timeout bounded; files confined strictly inside MCP_SANDBOX_ROOT
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 font-mono font-semibold text-blue-800">workspace_write</td>
                <td className="py-3 px-4 text-slate-700">Allowed in sandbox</td>
                <td className="py-3 px-4 font-mono text-slate-600">
                  file_write, ml_train_model, data_preprocessing, report_generation
                </td>
                <td className="py-3 px-5 text-slate-600">
                  Canonical path check prevents directory traversal escapes; 50KB write cap
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 font-mono font-semibold text-amber-800">
                  automation_restricted
                </td>
                <td className="py-3 px-4 text-slate-700">
                  {automationKillSwitch ? 'Blocked (Kill Switch Armed)' : 'Allowlisted Only'}
                </td>
                <td className="py-3 px-4 font-mono text-slate-600">
                  open_application, open_website, python_execute_restricted
                </td>
                <td className="py-3 px-5 text-slate-600">
                  Blocked immediately when Kill Switch is armed; isolated -I execution & allowlists
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 font-mono font-semibold text-red-800">elevated_destructive</td>
                <td className="py-3 px-4 text-slate-700">Requires Explicit Approval</td>
                <td className="py-3 px-4 font-mono text-slate-600">shutil.rmtree, system changes</td>
                <td className="py-3 px-5 text-slate-600">
                  Rejected unless explicit operator per-call confirmation is supplied
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Security Testers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleTestPath}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Sandbox Path-Traversal Boundary Verifier
          </h2>
          <p className="text-xs text-slate-500">
            Tests real server-side path confinement inside MCP_SANDBOX_ROOT via POST /api/security/test-path.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Test file path"
              value={testPath}
              onChange={(e) => setTestPath(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Verify Path
            </button>
          </div>
          {pathOutcome && (
            <div
              className={`p-3 rounded-lg text-xs font-mono border ${
                pathOutcome.allowed
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <p className="font-semibold">
                {pathOutcome.allowed ? 'ALLOWED (Confined Inside Sandbox)' : 'BLOCKED (Traversal Rejected)'}
              </p>
              <p className="mt-1 break-all">
                {pathOutcome.resolvedPath || pathOutcome.reason}
              </p>
            </div>
          )}
        </form>

        <form
          onSubmit={handleInspectPython}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-blue-600" />
            <span>Static Python AST Safety Verifier</span>
          </h2>
          <textarea
            aria-label="Python snippet to validate"
            rows={3}
            value={pyCode}
            onChange={(e) => setPyCode(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            Run Static Inspection
          </button>
          {pyOutcome && (
            <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-auto">
              {pyOutcome}
            </pre>
          )}
        </form>
      </div>
    </div>
  );
}

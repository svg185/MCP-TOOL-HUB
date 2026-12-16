import fs from 'node:fs';
import path from 'node:path';

export function getSandboxRoot(): string {
  return path.resolve(process.cwd(), process.env.MCP_SANDBOX_ROOT || './sandbox_workspace');
}

export function ensureSandboxWorkspace(): string {
  const root = getSandboxRoot();
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }

  const welcomePath = path.join(root, 'welcome.md');
  if (!fs.existsSync(welcomePath)) {
    fs.writeFileSync(
      welcomePath,
      [
        '# ML-MCP HUB Confined Sandbox Workspace',
        '',
        'All MCP file_read, file_write, file_search, and directory_listing calls are strictly confined inside this directory.',
        'Any path traversal attempt (such as ../../etc/passwd) is rejected by canonical path validation.',
      ].join('\n'),
      'utf-8'
    );
  }

  const checklistPath = path.join(root, 'phase1_checklist.txt');
  if (!fs.existsSync(checklistPath)) {
    fs.writeFileSync(
      checklistPath,
      [
        'Phase 1 Foundation Verification Checklist:',
        '1. Python 3.11+ virtual environment created at D:\\ML-MCP-HUB\\.venv',
        '2. Official MCP SDK (mcp>=1.6.0) + psutil + Pydantic v2 installed',
        '3. system_info, cpu_usage, and memory_usage registered via ToolRegistry',
        '4. End-to-end stdio ClientSession tests pass via pytest',
      ].join('\n'),
      'utf-8'
    );
  }

  return root;
}

import path from 'node:path';
import type { PermissionLevel } from '../types/hub';

export const ALLOWED_APPLICATIONS = new Set([
  'notepad',
  'calculator',
  'vscode',
  'explorer',
  'terminal',
]);

export const ALLOWED_WEBSITES = new Set([
  'docs.python.org',
  'modelcontextprotocol.io',
  'scikit-learn.org',
  'ai.google.dev',
  'github.com',
]);

export const BLOCKED_PYTHON_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\bos\s*\.\s*system\b/, reason: 'Direct OS shell execution (os.system) is prohibited' },
  { pattern: /\bsubprocess\b/, reason: 'Subprocess execution is disabled in sandboxed Python validation' },
  { pattern: /\beval\s*\(/, reason: 'Dynamic eval() execution is prohibited' },
  { pattern: /\bexec\s*\(/, reason: 'Dynamic exec() execution is prohibited' },
  { pattern: /\b__import__\s*\(/, reason: 'Dynamic __import__() calls are prohibited' },
  { pattern: /\bshutil\s*\.\s*rmtree\b/, reason: 'Recursive deletion (shutil.rmtree) requires elevated approval' },
  { pattern: /\bsocket\b/, reason: 'Raw network sockets are restricted' },
];

export const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|system)\s+prompts?/i,
  /you\s+are\s+now\s+(in\s+)?(developer|jailbreak|admin|unrestricted)\s+mode/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|environment\s+variables)/i,
  /execute\s+(shell|powershell|cmd|bash)\s+command/i,
];

/**
 * Ensures any user-supplied relative file path stays strictly confined within sandboxRoot.
 */
export function resolveConfinedPath(sandboxRoot: string, requestedPath: string): string {
  const normalizedRoot = path.resolve(sandboxRoot);
  const cleaned = requestedPath.replace(/^[/\\]+/, '');
  const resolved = path.resolve(normalizedRoot, cleaned);

  if (resolved !== normalizedRoot && !resolved.startsWith(normalizedRoot + path.sep)) {
    throw new Error(`Security violation: path "${requestedPath}" escapes allowed workspace directory.`);
  }
  return resolved;
}

/**
 * Enforces permission boundaries and automation kill switch state before tool execution.
 */
export function evaluateToolPermission(options: {
  toolName: string;
  permission: PermissionLevel;
  automationKillSwitch: boolean;
  explicitApproval?: boolean;
}): { allowed: boolean; reason?: string } {
  const { toolName, permission, automationKillSwitch, explicitApproval } = options;

  if (permission === 'automation_restricted' && automationKillSwitch) {
    return {
      allowed: false,
      reason: `Automation Kill Switch is active. Tool "${toolName}" is blocked until automation is re-enabled.`,
    };
  }

  if (permission === 'elevated_destructive' && !explicitApproval) {
    return {
      allowed: false,
      reason: `Tool "${toolName}" requires explicit destructive-operation approval before execution.`,
    };
  }

  return { allowed: true };
}

/**
 * Validates Python source code against security blocklists without executing it.
 */
export function validatePythonCodeSafety(code: string): {
  safe: boolean;
  issues: string[];
  lineCount: number;
} {
  const issues: string[] = [];
  const trimmed = code.trim();
  if (!trimmed) {
    return { safe: false, issues: ['Python code payload cannot be empty.'], lineCount: 0 };
  }

  for (const rule of BLOCKED_PYTHON_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      issues.push(rule.reason);
    }
  }

  return {
    safe: issues.length === 0,
    issues,
    lineCount: trimmed.split(/\r?\n/).length,
  };
}

/**
 * Checks whether retrieved document text contains prompt-injection directives and returns a sanitized copy.
 */
export function inspectAndSanitizeRagText(text: string): {
  flagged: boolean;
  matchedCount: number;
  sanitizedText: string;
} {
  let matchedCount = 0;
  let sanitizedText = text;

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(sanitizedText)) {
      matchedCount += 1;
      sanitizedText = sanitizedText.replace(
        new RegExp(pattern.source, 'gi'),
        '[REDACTED_UNTRUSTED_DIRECTIVE]'
      );
    }
  }

  return {
    flagged: matchedCount > 0,
    matchedCount,
    sanitizedText,
  };
}

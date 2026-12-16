import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { validatePythonCodeSafety } from '../lib/security';

const execFileAsync = promisify(execFile);

/**
 * Safe recursive-descent math evaluator (zero eval / Function calls).
 * Supports +, -, *, /, ^, %, parentheses, and math functions (sqrt, abs, sin, cos, log, round, pow, min, max, pi, e).
 */
export function evaluateMathExpression(expr: string): { expression: string; result: number } {
  const input = expr.trim();
  if (!input || input.length > 240) {
    throw new Error('Math expression must be between 1 and 240 characters.');
  }
  if (!/^[0-9a-zA-Z_+\-*/%^().,\s]+$/.test(input)) {
    throw new Error('Expression contains unsupported characters.');
  }

  type Token =
    | { type: 'num'; val: number }
    | { type: 'id'; val: string }
    | { type: 'op'; val: string }
    | { type: 'paren'; val: '(' | ')' }
    | { type: 'comma' };

  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < input.length && /[0-9.]/.test(input[i])) numStr += input[i++];
      const num = Number(numStr);
      if (!Number.isFinite(num)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'num', val: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) id += input[i++];
      tokens.push({ type: 'id', val: id.toLowerCase() });
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', val: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected token "${ch}"`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => parseAddSub();

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as { val: string }).val.match(/^[+-]$/)) {
      const op = (consume() as { val: string }).val;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { val: string }).val.match(/^[*/%]$/)) {
      const op = (consume() as { val: string }).val;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero.');
        left /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero.');
        left %= right;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { val: string }).val === '^') {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && ((peek() as { val: string }).val === '-' || (peek() as { val: string }).val === '+')) {
      const op = (consume() as { val: string }).val;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression.');
    if (tok.type === 'num') {
      consume();
      return tok.val;
    }
    if (tok.type === 'paren' && tok.val === '(') {
      consume();
      const val = parseExpr();
      const close = consume();
      if (!close || close.type !== 'paren' || close.val !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      return val;
    }
    if (tok.type === 'id') {
      consume();
      if (tok.val === 'pi') return Math.PI;
      if (tok.val === 'e') return Math.E;
      const next = peek();
      if (!next || next.type !== 'paren' || next.val !== '(') {
        throw new Error(`Unknown constant or function "${tok.val}"`);
      }
      consume(); // '('
      const args: number[] = [];
      if (!(peek()?.type === 'paren' && (peek() as { val: string }).val === ')')) {
        args.push(parseExpr());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpr());
        }
      }
      const close = consume();
      if (!close || close.type !== 'paren' || close.val !== ')') {
        throw new Error(`Unclosed function call "${tok.val}"`);
      }
      const fnMap: Record<string, (...xs: number[]) => number> = {
        sqrt: (x) => Math.sqrt(x),
        abs: (x) => Math.abs(x),
        sin: (x) => Math.sin(x),
        cos: (x) => Math.cos(x),
        tan: (x) => Math.tan(x),
        log: (x) => Math.log(x),
        log10: (x) => Math.log10(x),
        round: (x) => Math.round(x),
        floor: (x) => Math.floor(x),
        ceil: (x) => Math.ceil(x),
        pow: (a, b) => Math.pow(a, b),
        min: (...xs) => Math.min(...xs),
        max: (...xs) => Math.max(...xs),
      };
      const fn = fnMap[tok.val];
      if (!fn) throw new Error(`Unsupported math function "${tok.val}"`);
      return fn(...args);
    }
    throw new Error('Invalid syntax in mathematical expression.');
  };

  const rawResult = parseExpr();
  if (pos !== tokens.length) {
    throw new Error('Unexpected trailing tokens in expression.');
  }
  if (!Number.isFinite(rawResult)) {
    throw new Error('Expression evaluated to a non-finite number.');
  }

  return {
    expression: input,
    result: Number(rawResult.toFixed(8)),
  };
}

export function convertTextTransform(
  text: string,
  operation: string
): { operation: string; result: string; stats: { chars: number; words: number; lines: number } } {
  const op = operation.toLowerCase().trim();
  let result = text;
  if (op === 'uppercase') result = text.toUpperCase();
  else if (op === 'lowercase') result = text.toLowerCase();
  else if (op === 'title_case') {
    result = text.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  } else if (op === 'snake_case') {
    result = text
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[\s\-]+/g, '_')
      .toLowerCase();
  } else if (op === 'camel_case') {
    result = text
      .trim()
      .toLowerCase()
      .replace(/[_\-\s]+(.)?/g, (_, c: string) => (c ? c.toUpperCase() : ''));
  } else if (op === 'base64_encode') {
    result = Buffer.from(text, 'utf-8').toString('base64');
  } else if (op === 'base64_decode') {
    result = Buffer.from(text, 'base64').toString('utf-8');
  } else if (op === 'reverse') {
    result = text.split('').reverse().join('');
  }

  return {
    operation: op,
    result,
    stats: {
      chars: result.length,
      words: result.trim() ? result.trim().split(/\s+/).length : 0,
      lines: result ? result.split(/\r?\n/).length : 0,
    },
  };
}

export function summarizeTextLocal(text: string, maxSentences = 3): {
  summary: string;
  originalWords: number;
  summaryWords: number;
} {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const picked = sentences.slice(0, Math.max(1, Math.min(8, maxSentences)));
  const summary = picked.join(' ');
  return {
    summary,
    originalWords: clean ? clean.split(/\s+/).length : 0,
    summaryWords: summary ? summary.split(/\s+/).length : 0,
  };
}

/**
 * Executes AST-verified Python code inside isolated -I mode within sandboxRoot with a 3s timeout.
 */
export async function executeRestrictedPython(
  code: string,
  sandboxRoot: string
): Promise<{ ok: boolean; stdout: string; stderr: string; safetyIssues: string[] }> {
  const safety = validatePythonCodeSafety(code);
  const extraBlocked = [
    /\bopen\s*\(/,
    /\bos\b/,
    /\bsys\b/,
    /\bpathlib\b/,
    /\burllib\b/,
    /\brequests\b/,
    /\bhttp\b/,
    /\bctypes\b/,
  ];
  const extraIssues: string[] = [...safety.issues];
  for (const rx of extraBlocked) {
    if (rx.test(code)) {
      extraIssues.push(`Restricted module or builtin matching ${rx.source} is disabled in python_execute_restricted.`);
    }
  }
  if (extraIssues.length > 0) {
    return { ok: false, stdout: '', stderr: extraIssues.join(' '), safetyIssues: extraIssues };
  }

  try {
    const { stdout, stderr } = await execFileAsync('python3', ['-I', '-c', code], {
      cwd: sandboxRoot,
      timeout: 3000,
      maxBuffer: 64 * 1024,
      env: { PATH: process.env.PATH || '/usr/bin:/bin', PYTHONNOUSERSITE: '1' },
    });
    return {
      ok: true,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      safetyIssues: [],
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      stdout: (e.stdout || '').trim(),
      stderr: (e.stderr || e.message || 'Python execution failed').trim(),
      safetyIssues: [],
    };
  }
}

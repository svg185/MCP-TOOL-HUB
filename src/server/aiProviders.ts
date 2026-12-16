import type { AiProviderConfig } from '../types/hub';
import {
  generateGeminiText,
  isGeminiConfigured,
  verifyGeminiConnection,
} from './geminiClient';

export function isOpenAiConfigured(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith('MY_'));
}

export function getOllamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
}

export function isSafeLocalOllamaUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url.trim());
}

export async function probeOptionalOllama(baseUrl: string): Promise<{
  reachable: boolean;
  models: string[];
  message: string;
}> {
  if (!isSafeLocalOllamaUrl(baseUrl)) {
    return {
      reachable: false,
      models: [],
      message: 'Ollama URL must point to localhost or 127.0.0.1.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        reachable: false,
        models: [],
        message: `Local Ollama returned HTTP ${res.status}. Optional provider remains inactive.`,
      };
    }
    const payload = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = (payload.models || []).map((m) => m.name).filter((n): n is string => Boolean(n));
    return {
      reachable: true,
      models,
      message: `Local Ollama reachable (${models.length} local model(s) detected).`,
    };
  } catch {
    return {
      reachable: false,
      models: [],
      message: 'Local Ollama service is not running (optional — Gemini remains primary).',
    };
  }
}

export async function generateWithConfiguredProvider(options: {
  config: AiProviderConfig;
  prompt: string;
  systemInstruction?: string;
}): Promise<{ text: string; modelUsed: string; providerUsed: string }> {
  const { config, prompt, systemInstruction } = options;

  if (config.activeProvider === 'openai') {
    if (!isOpenAiConfigured()) {
      throw new Error(
        'OpenAI is optional and OPENAI_API_KEY is not configured on the server. Switch active provider to Google Gemini.'
      );
    }
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: config.openaiModel || 'gpt-4.1-mini',
        messages: [
          ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
          { role: 'user', content: prompt },
        ],
      }),
    });
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `OpenAI API returned ${res.status}`);
    }
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('OpenAI returned an empty response.');
    return { text, modelUsed: config.openaiModel, providerUsed: 'openai' };
  }

  if (config.activeProvider === 'ollama') {
    if (!isSafeLocalOllamaUrl(config.ollamaBaseUrl)) {
      throw new Error('Ollama base URL must be a local loopback address (127.0.0.1 or localhost).');
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${config.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.ollamaModel || 'llama3.1:8b',
          prompt: systemInstruction ? `${systemInstruction}\n\n${prompt}` : prompt,
          stream: false,
        }),
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`Local Ollama responded with HTTP ${res.status}`);
      }
      const data = (await res.json()) as { response?: string };
      const text = data.response?.trim();
      if (!text) throw new Error('Ollama returned an empty response.');
      return { text, modelUsed: config.ollamaModel, providerUsed: 'ollama' };
    } catch (err) {
      throw new Error(
        `Optional local Ollama (${config.ollamaBaseUrl}) is unreachable: ${
          err instanceof Error ? err.message : 'connection refused'
        }. Switch active provider to Google Gemini for live cloud inference.`
      );
    }
  }

  // Primary provider: Google Gemini
  const res = await generateGeminiText({
    prompt,
    systemInstruction,
    model: config.activeModel,
    thinkingLevel: config.thinkingLevel,
  });
  return { ...res, providerUsed: 'gemini' };
}

export async function getProvidersStatus(config: AiProviderConfig) {
  const gemini = await verifyGeminiConnection();
  return {
    primaryProvider: 'gemini',
    gemini,
    openai: {
      optional: true,
      configured: isOpenAiConfigured(),
      model: config.openaiModel,
      message: isOpenAiConfigured()
        ? 'Optional OPENAI_API_KEY detected on server.'
        : 'Optional (OPENAI_API_KEY not set; not required).',
    },
    ollama: {
      optional: true,
      baseUrl: config.ollamaBaseUrl,
      model: config.ollamaModel,
      message: 'Optional local runtime for Windows 11 / localhost connectivity.',
    },
  };
}

export { isGeminiConfigured };

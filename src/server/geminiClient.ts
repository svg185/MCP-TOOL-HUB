import { GoogleGenAI } from '@google/genai';

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to run live Gemini generation.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function isTransientApiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED)\b/i.test(msg);
}

async function withBackoff<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isTransientApiError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function generateGeminiText(options: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  thinkingLevel?: 'low' | 'medium' | 'high';
}): Promise<{ text: string; modelUsed: string }> {
  const ai = getClient();
  const requestedModel = options.model || 'gemini-4-hydrogen';
  const model = ALLOWED_GEMINI_MODELS.has(requestedModel)
    ? requestedModel
    : 'gemini-4-hydrogen';

  const callModel = async (targetModel: string) => {
    const interaction = await ai.interactions.create({
      model: targetModel,
      input: options.prompt,
      system_instruction: options.systemInstruction,
      ...(targetModel === 'gemini-4-hydrogen' && options.thinkingLevel
        ? { generation_config: { thinking_level: options.thinkingLevel } }
        : {}),
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Gemini returned an empty response payload.');
    }
    return { text, modelUsed: targetModel };
  };

  try {
    return await callModel(model);
  } catch (err) {
    if (model === 'gemini-4-hydrogen' && isTransientApiError(err)) {
      return await withBackoff(() => callModel('gemini-3.5-flash-lite'), 2);
    }
    throw err;
  }
}

export async function computeGeminiEmbedding(text: string): Promise<number[] | null> {
  if (!isGeminiConfigured()) return null;
  try {
    const ai = getClient();
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text.slice(0, 4000)],
    });
    const values = res.embeddings?.[0]?.values;
    return Array.isArray(values) && values.length > 0 ? values : null;
  } catch {
    return null;
  }
}

export async function computeGeminiEmbeddingsBatch(texts: string[]): Promise<(number[] | null)[]> {
  if (!isGeminiConfigured() || texts.length === 0) {
    return texts.map(() => null);
  }
  const results: (number[] | null)[] = new Array(texts.length).fill(null);
  let cursor = 0;
  const concurrency = Math.min(5, texts.length);

  const worker = async () => {
    while (cursor < texts.length) {
      const idx = cursor++;
      results[idx] = await computeGeminiEmbedding(texts[idx]);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}

export async function verifyGeminiConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  model: string;
  embeddingReady: boolean;
  embeddingDimensions?: number;
  latencyMs: number;
  message: string;
}> {
  const started = performance.now();
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      connected: false,
      model: 'gemini-4-hydrogen',
      embeddingReady: false,
      latencyMs: Number((performance.now() - started).toFixed(1)),
      message: 'GEMINI_API_KEY is not set in the server environment.',
    };
  }

  try {
    // Prefer lightweight embedding probe first (higher free-tier RPM) + generation check
    const emb = await computeGeminiEmbedding('ML-MCP HUB Gemini connection verification');
    if (emb && emb.length > 0) {
      return {
        configured: true,
        connected: true,
        model: 'gemini-4-hydrogen',
        embeddingReady: true,
        embeddingDimensions: emb.length,
        latencyMs: Number((performance.now() - started).toFixed(1)),
        message: `Connected to Google Gemini API (gemini-embedding-2 verified at ${emb.length} dimensions; gemini-4-hydrogen primary).`,
      };
    }

    const gen = await generateGeminiText({
      prompt: 'Respond with OK.',
      model: 'gemini-3.5-flash-lite',
    });
    return {
      configured: true,
      connected: Boolean(gen.text),
      model: gen.modelUsed,
      embeddingReady: false,
      latencyMs: Number((performance.now() - started).toFixed(1)),
      message: `Connected to Google Gemini API via ${gen.modelUsed}.`,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      model: 'gemini-4-hydrogen',
      embeddingReady: false,
      latencyMs: Number((performance.now() - started).toFixed(1)),
      message: err instanceof Error ? err.message : 'Gemini verification failed.',
    };
  }
}

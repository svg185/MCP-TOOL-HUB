import type {
  AiProviderConfig,
  AutoMlRunResult,
  DatasetSummary,
  DatasetValidationReport,
  ExecutionLogEntry,
  McpToolDefinition,
  MlAlgorithm,
  MlTaskType,
  PredictionHistoryEntry,
  RagChunkDistribution,
  RagCitation,
  RagCollectionStat,
  RagDocument,
  RagEmbeddingProjection,
  RagEmbeddingStats,
  RagQueryResponse,
  SystemMetricsSnapshot,
  SystemSettingsConfig,
  TaskDetectionResult,
  TrainedMlModel,
} from '../types/hub';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export interface OverviewResponse {
  serverStatus: string;
  mcpProtocolVersion: string;
  totalTools: number;
  categoriesCount: number;
  ragDocumentsCount: number;
  ragChunksCount: number;
  trainedModelsCount: number;
  datasetsCount?: number;
  activeProvider: string;
  activeModel: string;
  geminiConfigured: boolean;
  automationKillSwitch: boolean;
  system: SystemMetricsSnapshot;
  telemetryHistory?: { time: string; cpu: number; memory: number }[];
  recentLogs: ExecutionLogEntry[];
}

export const hubApi = {
  getOverview: () => requestJson<OverviewResponse>('/api/overview'),

  getTools: () =>
    requestJson<{ tools: McpToolDefinition[]; automationKillSwitch: boolean }>('/api/tools'),

  callMcpTool: (name: string, args: Record<string, unknown>, explicitApproval = false) =>
    requestJson<{
      jsonrpc: string;
      id: number;
      result: {
        content: { type: string; text: string }[];
        isError: boolean;
        meta: { ok: boolean; tool: string; durationMs: number; data?: unknown; error?: string };
      };
    }>('/api/mcp', {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name, arguments: args, explicitApproval },
      }),
    }),

  setKillSwitch: (enabled: boolean) =>
    requestJson<{ automationKillSwitch: boolean }>('/api/security/kill-switch', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  testSandboxPath: (path: string) =>
    requestJson<{ allowed: boolean; sandboxRoot: string; resolvedPath?: string; reason?: string }>(
      '/api/security/test-path',
      { method: 'POST', body: JSON.stringify({ path }) }
    ),

  getRagDocuments: () =>
    requestJson<{
      documents: RagDocument[];
      totalChunks: number;
      collections: string[];
      collectionStats: RagCollectionStat[];
      embeddingStats: RagEmbeddingStats;
      chunkDistribution: RagChunkDistribution;
      embeddingProjection: RagEmbeddingProjection;
    }>('/api/rag/documents'),

  reembedRagGemini: () =>
    requestJson<{
      updatedCount: number;
      latencyMs: number;
      collectionStats: RagCollectionStat[];
      embeddingStats: RagEmbeddingStats;
      chunkDistribution: RagChunkDistribution;
      embeddingProjection: RagEmbeddingProjection;
    }>('/api/rag/reembed', { method: 'POST' }),

  addRagDocument: (payload: {
    title: string;
    filename: string;
    collection: string;
    content: string;
    chunkSize: number;
    chunkOverlap: number;
    allowDuplicate?: boolean;
  }) =>
    requestJson<{ document: RagDocument; chunksAdded: number }>('/api/rag/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteRagDocument: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/rag/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  queryRag: (payload: {
    query: string;
    collection: string;
    topK: number;
    mode: 'hybrid' | 'semantic' | 'bm25';
  }) =>
    requestJson<RagQueryResponse>('/api/rag/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMlWorkspace: () =>
    requestJson<{
      datasets: DatasetSummary[];
      models: TrainedMlModel[];
      predictionHistory: PredictionHistoryEntry[];
    }>('/api/ml/datasets'),

  uploadDataset: (payload: {
    name: string;
    csvText: string;
    format?: 'csv' | 'json';
    taskType: MlTaskType;
    targetColumn?: string;
  }) =>
    requestJson<{
      dataset: DatasetSummary;
      validation?: DatasetValidationReport;
      taskDetection?: TaskDetectionResult;
    }>('/api/ml/datasets/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  validateDataset: (id: string, targetColumn?: string) =>
    requestJson<DatasetValidationReport>(`/api/ml/datasets/${encodeURIComponent(id)}/validate`, {
      method: 'POST',
      body: JSON.stringify({ targetColumn }),
    }),

  detectMlTask: (id: string, targetColumn?: string, userConfirmedTarget = false) =>
    requestJson<TaskDetectionResult>(`/api/ml/datasets/${encodeURIComponent(id)}/detect-task`, {
      method: 'POST',
      body: JSON.stringify({ targetColumn, userConfirmedTarget }),
    }),

  engineerFeatures: (
    id: string,
    targetColumn?: string,
    operations: ('interactions' | 'ratios' | 'squared' | 'log1p')[] = ['interactions', 'squared']
  ) =>
    requestJson<{ dataset: DatasetSummary; createdColumns: string[] }>(
      `/api/ml/datasets/${encodeURIComponent(id)}/engineer`,
      {
        method: 'POST',
        body: JSON.stringify({ targetColumn, operations }),
      }
    ),

  deleteDataset: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/ml/datasets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  cleanDataset: (
    id: string,
    strategy: 'mean' | 'median' | 'drop',
    options?: {
      dropDuplicates?: boolean;
      clipOutliers?: boolean;
      scaleNumeric?: boolean;
      dropColumns?: string[];
    }
  ) =>
    requestJson<{
      dataset: DatasetSummary;
      valuesImputed: number;
      rowsRemoved: number;
      duplicatesRemoved?: number;
      outliersClipped?: number;
    }>(`/api/ml/datasets/${encodeURIComponent(id)}/clean`, {
      method: 'POST',
      body: JSON.stringify({ strategy, ...options }),
    }),

  trainModel: (payload: {
    datasetId: string;
    algorithm: MlAlgorithm;
    targetColumn: string;
    featureColumns?: string[];
    contamination?: number;
  }) =>
    requestJson<{ model: TrainedMlModel }>('/api/ml/train', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runAutoMl: (payload: {
    datasetId: string;
    targetColumn?: string;
    featureColumns?: string[];
    userConfirmedTarget: boolean;
  }) =>
    requestJson<AutoMlRunResult>('/api/ml/automl', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  detectAnomalies: (payload: {
    datasetId: string;
    contamination?: number;
    featureColumns?: string[];
  }) =>
    requestJson<{ model: TrainedMlModel }>('/api/ml/anomalies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteModel: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/ml/models/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  predictModel: (id: string, features: Record<string, string | number>) =>
    requestJson<{
      prediction: string | number;
      confidence: number;
      normalizedInput: Record<string, number>;
      anomalyScore?: number;
      isAnomaly?: boolean;
      historyEntry?: PredictionHistoryEntry;
    }>(`/api/ml/models/${encodeURIComponent(id)}/predict`, {
      method: 'POST',
      body: JSON.stringify({ features }),
    }),

  explainModel: (id: string) =>
    requestJson<{ explanation: string; modelUsed: string; citations: RagCitation[] }>(
      `/api/ml/models/${encodeURIComponent(id)}/explain`,
      { method: 'POST' }
    ),

  getPredictionHistory: () =>
    requestJson<{ predictionHistory: PredictionHistoryEntry[] }>('/api/ml/predictions'),

  runStudentPerformanceDemo: (sampleInput?: Record<string, number>) =>
    requestJson<{
      dataset: DatasetSummary;
      decisionTree: TrainedMlModel;
      randomForest: TrainedMlModel;
      winnerId: string;
      sampleInput: Record<string, number>;
      samplePrediction: { prediction: string | number; confidence: number };
      explanation: { explanation: string; modelUsed: string; citations: RagCitation[] };
    }>('/api/ml/demo/student-performance/run', {
      method: 'POST',
      body: JSON.stringify({ sampleInput }),
    }),

  getAiConfig: () => requestJson<AiProviderConfig>('/api/ai/config'),

  updateAiConfig: (payload: Partial<AiProviderConfig>) =>
    requestJson<AiProviderConfig>('/api/ai/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyAiProviders: () =>
    requestJson<{
      primaryProvider: string;
      gemini: {
        configured: boolean;
        connected: boolean;
        model: string;
        embeddingReady: boolean;
        embeddingDimensions?: number;
        latencyMs: number;
        message: string;
      };
      openai: {
        optional: boolean;
        configured: boolean;
        model: string;
        message: string;
      };
      ollama: {
        optional: boolean;
        baseUrl: string;
        model: string;
        message: string;
      };
    }>('/api/ai/verify'),

  probeOllama: () =>
    requestJson<{ reachable: boolean; models: string[]; message: string }>(
      '/api/ai/ollama/status',
      { method: 'POST' }
    ),

  generateAi: (payload: { prompt: string; systemInstruction?: string }) =>
    requestJson<{ text: string; modelUsed: string; providerUsed?: string; latencyMs: number }>(
      '/api/ai/generate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  chatAi: (payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    useRag?: boolean;
    collection?: string;
    systemInstruction?: string;
  }) =>
    requestJson<{
      reply: string;
      modelUsed: string;
      providerUsed: string;
      citations: RagCitation[];
      insufficientContext?: boolean;
      latencyMs: number;
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSettings: () => requestJson<SystemSettingsConfig>('/api/settings'),

  updateSettings: (payload: Partial<SystemSettingsConfig>) =>
    requestJson<SystemSettingsConfig>('/api/settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSystemMetrics: () => requestJson<SystemMetricsSnapshot>('/api/system/metrics'),

  getLogs: () => requestJson<{ logs: ExecutionLogEntry[] }>('/api/logs'),

  clearLogs: () => requestJson<{ cleared: boolean }>('/api/logs', { method: 'DELETE' }),
};

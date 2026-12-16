export type ToolCategory =
  | 'system'
  | 'files'
  | 'automation'
  | 'python'
  | 'ml'
  | 'data_science'
  | 'ai'
  | 'rag'
  | 'advanced';

export type PermissionLevel =
  | 'read_only'
  | 'workspace_write'
  | 'automation_restricted'
  | 'elevated_destructive';

export interface ToolParamSchema {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description: string;
  required?: boolean;
  default?: unknown;
  enum?: string[];
}

export interface McpToolDefinition {
  name: string;
  category: ToolCategory;
  description: string;
  permission: PermissionLevel;
  timeoutMs: number;
  inputSchema: {
    type: 'object';
    properties: Record<string, ToolParamSchema>;
    required: string[];
  };
  outputSchema: {
    type: 'object';
    description: string;
  };
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: string;
  toolName: string;
  category: ToolCategory;
  permission: PermissionLevel;
  status: 'success' | 'error' | 'blocked';
  durationMs: number;
  inputSummary: string;
  outputPreview?: string;
  errorMessage?: string;
}

export interface RagChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  collection: string;
  chunkIndex: number;
  pageNumber: number;
  text: string;
  tokenCount: number;
  embedding?: number[];
  geminiEmbedding?: number[];
  embeddingProvider?: 'gemini-embedding-2' | 'local-hash';
  injectionFlagged: boolean;
}

export interface RagDocument {
  id: string;
  title: string;
  filename: string;
  format: 'md' | 'txt' | 'csv' | 'pdf' | 'docx' | 'json';
  collection: string;
  uploadedAt: string;
  charCount: number;
  chunkCount: number;
  chunkSize: number;
  chunkOverlap: number;
  content: string;
  contentHash?: string;
  injectionWarnings: number;
}

export interface RagRetrievedChunk {
  chunk: RagChunk;
  semanticScore: number;
  bm25Score: number;
  hybridScore: number;
  rerankScore: number;
}

export interface RagCitation {
  citationIndex: number;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  pageNumber: number;
  rerankScore: number;
  excerpt: string;
}

export interface RagQueryResponse {
  query: string;
  rewrittenQuery: string;
  answer: string;
  confidence: number;
  retrievalMode: 'hybrid' | 'semantic' | 'bm25';
  modelUsed: string;
  embeddingModelUsed: string;
  retrievedChunks: RagRetrievedChunk[];
  citations: RagCitation[];
  injectionBlockedCount: number;
  insufficientContext?: boolean;
  latencyMs: number;
}

export interface RagCollectionStat {
  collection: string;
  documentCount: number;
  chunkCount: number;
  totalTokens: number;
  totalChars: number;
  avgChunkTokens: number;
  geminiEmbeddedChunks: number;
  localHashChunks: number;
  injectionWarnings: number;
}

export interface RagEmbeddingStats {
  geminiChunkCount: number;
  geminiDimensions: number;
  localHashChunkCount: number;
  localHashDimensions: number;
  activeEmbeddingModel: 'gemini-embedding-2' | 'local-hybrid-hash';
  vectorStoreBackend: string;
}

export interface RagChunkDistribution {
  byDocument: {
    documentId: string;
    title: string;
    shortTitle: string;
    collection: string;
    chunks: number;
    avgTokens: number;
    geminiChunks: number;
  }[];
  tokenLengthBuckets: {
    range: string;
    count: number;
  }[];
}

export interface RagEmbeddingCluster {
  clusterId: number;
  label: string;
  color: string;
  dominantCollection: string;
  embeddingDimensions: number[];
  chunkCount: number;
  avgTokens: number;
  minTokens: number;
  maxTokens: number;
  topKeywords: string[];
  tokenDistribution: { range: string; count: number }[];
}

export interface RagEmbeddingPoint {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  collection: string;
  chunkIndex: number;
  clusterId: number;
  clusterLabel: string;
  x: number;
  y: number;
  dimensions: number;
  embeddingProvider: 'gemini-embedding-2' | 'local-hash';
  tokenCount: number;
  charCount: number;
  text: string;
}

export interface RagEmbeddingProjection {
  clusters: RagEmbeddingCluster[];
  points: RagEmbeddingPoint[];
  projectionMethod: string;
}

export type MlTaskType =
  | 'classification'
  | 'regression'
  | 'clustering'
  | 'anomaly_detection'
  | 'text_classification';

export interface ParsedDataset {
  id: string;
  name: string;
  description: string;
  taskType: MlTaskType;
  defaultTarget: string;
  isDemo?: boolean;
  headers: string[];
  rows: Record<string, string | number | null>[];
}

export interface DatasetColumnStats {
  name: string;
  dtype: 'numeric' | 'categorical' | 'text';
  missingCount: number;
  uniqueCount: number;
  mean?: number;
  std?: number;
  min?: number;
  max?: number;
  median?: number;
}

export interface DatasetOutlierReport {
  column: string;
  outlierCount: number;
  q1: number;
  q3: number;
  lowerBound: number;
  upperBound: number;
}

export interface DatasetSummary {
  id: string;
  name: string;
  description: string;
  rowCount: number;
  columnCount: number;
  missingTotal: number;
  duplicateCount: number;
  columns: DatasetColumnStats[];
  outliers: DatasetOutlierReport[];
  sampleRows: Record<string, string | number | null>[];
  correlations: { colA: string; colB: string; value: number }[];
  distributions?: {
    column: string;
    bins: { range: string; count: number }[];
  }[];
  taskType: MlTaskType;
  defaultTarget: string;
  isDemo?: boolean;
}

export interface DatasetValidationReport {
  valid: boolean;
  rowCount: number;
  columnCount: number;
  targetColumn?: string;
  targetValid: boolean;
  issues: string[];
  warnings: string[];
  missingRatio: number;
  duplicateCount: number;
  numericColumns: string[];
  categoricalColumns: string[];
  textColumns: string[];
}

export interface TaskDetectionResult {
  detectedTask: MlTaskType;
  targetColumn: string;
  confidence: number;
  ambiguous: boolean;
  requiresConfirmation: boolean;
  reasons: string[];
  candidateAlgorithms: MlAlgorithm[];
  numericFeatureCount: number;
  categoricalFeatureCount: number;
  textFeatureCount: number;
}

export type MlAlgorithm =
  | 'logistic_regression'
  | 'decision_tree_classifier'
  | 'random_forest_classifier'
  | 'knn_classifier'
  | 'svm_classifier'
  | 'linear_regression'
  | 'decision_tree_regressor'
  | 'random_forest_regressor'
  | 'kmeans_clustering'
  | 'dbscan_clustering'
  | 'hierarchical_clustering'
  | 'isolation_forest'
  | 'tfidf_naive_bayes';

export interface TrainedMlModel {
  id: string;
  name: string;
  version?: number;
  datasetId: string;
  datasetName: string;
  algorithm: MlAlgorithm;
  taskType: MlTaskType;
  targetColumn: string;
  featureColumns: string[];
  trainedAt: string;
  trainingTimeMs: number;
  trainSamples: number;
  testSamples: number;
  cvScore?: number;
  classImbalanceHandled?: boolean;
  trainingConfig?: Record<string, unknown>;
  metrics: {
    accuracy?: number;
    precision?: number;
    recall?: number;
    f1Score?: number;
    cvScore?: number;
    r2?: number;
    rmse?: number;
    mse?: number;
    mae?: number;
    inertia?: number;
    silhouetteScore?: number;
    clusterCount?: number;
    noisePoints?: number;
    anomalyCount?: number;
    anomalyRate?: number;
    contamination?: number;
  };
  featureImportance: { feature: string; importance: number }[];
  evaluationSeries: { label: string; actual: number; predicted: number }[];
  confusionMatrix?: { labels: string[]; matrix: number[][] };
  anomalyRecords?: { rowIndex: number; score: number; isAnomaly: boolean; preview: Record<string, string | number | null> }[];
  modelState: Record<string, unknown>;
}

export interface AutoMlCandidateSummary {
  modelId: string;
  algorithm: MlAlgorithm;
  label: string;
  primaryMetricName: string;
  primaryScore: number;
  cvScore?: number;
  trainingTimeMs: number;
  metrics: TrainedMlModel['metrics'];
}

export interface AutoMlRunResult {
  datasetId: string;
  datasetName: string;
  detectedTask: MlTaskType;
  targetColumn: string;
  bestModel: TrainedMlModel;
  leaderboard: AutoMlCandidateSummary[];
  totalTimeMs: number;
}

export interface PredictionHistoryEntry {
  id: string;
  timestamp: string;
  modelId: string;
  modelName: string;
  algorithm: MlAlgorithm;
  taskType: MlTaskType;
  inputSummary: string;
  prediction: string | number;
  confidence: number;
  isAnomaly?: boolean;
}

export interface AiProviderConfig {
  activeProvider: 'gemini' | 'ollama' | 'openai';
  activeModel: string;
  thinkingLevel: 'low' | 'medium' | 'high';
  maxOutputTokens: number;
  ollamaBaseUrl: string;
  ollamaModel: string;
  openaiModel: string;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  ollamaOptional: boolean;
  sandboxRoot: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  modelUsed?: string;
  providerUsed?: string;
  latencyMs?: number;
  citations?: RagCitation[];
}

export interface SystemSettingsConfig {
  chunkSizeDefault: number;
  chunkOverlapDefault: number;
  toolTimeoutMs: number;
  maxUploadSizeMb: number;
  allowedFileTypes: string[];
  requireApprovalForDestructive: boolean;
  storagePaths: {
    root: string;
    documents: string;
    chromaDb: string;
    models: string;
    datasets: string;
    logs: string;
    sandbox: string;
  };
}

export interface HubWebSocketEvent {
  type: 'connected' | 'telemetry' | 'log' | 'security' | 'rag' | 'ml' | 'ai';
  payload: unknown;
  timestamp: string;
}

export interface SystemMetricsSnapshot {
  timestamp: string;
  hostname: string;
  platform: string;
  release: string;
  arch: string;
  uptimeSeconds: number;
  nodeVersion: string;
  cpuModel: string;
  cpuCores: number;
  cpuUsagePercent: number;
  loadAverage: [number, number, number];
  memoryTotalGb: number;
  memoryUsedGb: number;
  memoryFreeGb: number;
  memoryUsagePercent: number;
  diskTotalGb: number;
  diskUsedGb: number;
  diskUsagePercent: number;
  networkInterfaces: {
    name: string;
    address: string;
    family: string;
    internal: boolean;
  }[];
  processes: {
    pid: number;
    name: string;
    cpuPercent: number;
    memoryMb: number;
    status: string;
  }[];
}

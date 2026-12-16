import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AiProviderConfig,
  ExecutionLogEntry,
  ParsedDataset,
  PredictionHistoryEntry,
  SystemSettingsConfig,
  TrainedMlModel,
} from '../types/hub';
import { resolveConfinedPath } from '../lib/security';
import { getSandboxRoot } from './sandbox';

export interface HubStoragePaths {
  root: string;
  documents: string;
  chromaDb: string;
  models: string;
  datasets: string;
  logs: string;
  sandbox: string;
  sqliteDb: string;
}

export function getStoragePaths(): HubStoragePaths {
  const root = path.resolve(process.cwd(), 'storage');
  return {
    root,
    documents: path.join(root, 'documents'),
    chromaDb: path.join(root, 'chroma_db'),
    models: path.join(root, 'models'),
    datasets: path.join(root, 'datasets'),
    logs: path.join(root, 'logs'),
    sandbox: getSandboxRoot(),
    sqliteDb: path.join(root, 'hub_metadata.db'),
  };
}

export function ensureStorageDirectories(): HubStoragePaths {
  const paths = getStoragePaths();
  for (const dir of [
    paths.root,
    paths.documents,
    paths.chromaDb,
    paths.models,
    paths.datasets,
    paths.logs,
    paths.sandbox,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  return paths;
}

export class HubDatabaseStore {
  private db: DatabaseSync;
  public readonly paths: HubStoragePaths;

  constructor() {
    this.paths = ensureStorageDirectories();
    this.db = new DatabaseSync(this.paths.sqliteDb);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS execution_logs (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        category TEXT NOT NULL,
        permission TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms REAL NOT NULL,
        input_summary TEXT NOT NULL,
        output_preview TEXT,
        error_message TEXT
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        task_type TEXT NOT NULL,
        default_target TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        headers_json TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ml_models (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        dataset_id TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        task_type TEXT NOT NULL,
        trained_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS prediction_history (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        model_id TEXT NOT NULL,
        model_name TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        task_type TEXT NOT NULL,
        input_summary TEXT NOT NULL,
        prediction TEXT NOT NULL,
        confidence REAL NOT NULL,
        is_anomaly INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS kv_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    try {
      this.db.exec('ALTER TABLE datasets ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
    } catch {
      // Column already exists on fresh or migrated DB
    }
  }

  // --- Execution Logs ---
  loadLogs(limit = 200): ExecutionLogEntry[] {
    const stmt = this.db.prepare(
      `SELECT id, timestamp, tool_name, category, permission, status, duration_ms, input_summary, output_preview, error_message
       FROM execution_logs ORDER BY timestamp DESC LIMIT ?`
    );
    const rows = stmt.all(limit) as Array<{
      id: string;
      timestamp: string;
      tool_name: string;
      category: ExecutionLogEntry['category'];
      permission: ExecutionLogEntry['permission'];
      status: ExecutionLogEntry['status'];
      duration_ms: number;
      input_summary: string;
      output_preview: string | null;
      error_message: string | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      timestamp: r.timestamp,
      toolName: r.tool_name,
      category: r.category,
      permission: r.permission,
      status: r.status,
      durationMs: r.duration_ms,
      inputSummary: r.input_summary,
      outputPreview: r.output_preview ?? undefined,
      errorMessage: r.error_message ?? undefined,
    }));
  }

  insertLog(entry: ExecutionLogEntry): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO execution_logs
      (id, timestamp, tool_name, category, permission, status, duration_ms, input_summary, output_preview, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      entry.id,
      entry.timestamp,
      entry.toolName,
      entry.category,
      entry.permission,
      entry.status,
      entry.durationMs,
      entry.inputSummary,
      entry.outputPreview ?? null,
      entry.errorMessage ?? null
    );
  }

  clearLogs(): void {
    this.db.exec('DELETE FROM execution_logs');
  }

  // --- Datasets ---
  loadDatasets(): ParsedDataset[] {
    const stmt = this.db.prepare(
      'SELECT id, name, description, task_type, default_target, is_demo, headers_json, rows_json FROM datasets ORDER BY updated_at DESC'
    );
    const rows = stmt.all() as Array<{
      id: string;
      name: string;
      description: string;
      task_type: ParsedDataset['taskType'];
      default_target: string;
      is_demo?: number;
      headers_json: string;
      rows_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      taskType: r.task_type,
      defaultTarget: r.default_target,
      isDemo: Boolean(r.is_demo) || r.id === 'student_performance',
      headers: JSON.parse(r.headers_json) as string[],
      rows: JSON.parse(r.rows_json) as ParsedDataset['rows'],
    }));
  }

  saveDataset(dataset: ParsedDataset): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO datasets
      (id, name, description, task_type, default_target, is_demo, headers_json, rows_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      dataset.id,
      dataset.name,
      dataset.description,
      dataset.taskType,
      dataset.defaultTarget,
      dataset.isDemo ? 1 : 0,
      JSON.stringify(dataset.headers),
      JSON.stringify(dataset.rows),
      new Date().toISOString()
    );
    try {
      const safeName = `${dataset.id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
      const dest = resolveConfinedPath(this.paths.datasets, safeName);
      fs.writeFileSync(dest, JSON.stringify(dataset, null, 2), 'utf-8');
    } catch {
      // Non-fatal
    }
  }

  deleteDataset(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM datasets WHERE id = ?');
    const info = stmt.run(id);
    try {
      const safeName = `${id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
      const artifact = resolveConfinedPath(this.paths.datasets, safeName);
      if (fs.existsSync(artifact)) fs.unlinkSync(artifact);
    } catch {
      // Non-fatal
    }
    return Number(info.changes) > 0;
  }

  // --- Trained ML Models ---
  loadModels(): TrainedMlModel[] {
    const stmt = this.db.prepare(
      'SELECT payload_json FROM ml_models ORDER BY trained_at DESC'
    );
    const rows = stmt.all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as TrainedMlModel);
  }

  saveModel(model: TrainedMlModel): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO ml_models
      (id, name, dataset_id, dataset_name, algorithm, task_type, trained_at, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      model.id,
      model.name,
      model.datasetId,
      model.datasetName,
      model.algorithm,
      model.taskType,
      model.trainedAt,
      JSON.stringify(model)
    );
    try {
      const safeName = `${model.id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
      const dest = resolveConfinedPath(this.paths.models, safeName);
      fs.writeFileSync(dest, JSON.stringify(model, null, 2), 'utf-8');
    } catch {
      // Non-fatal
    }
  }

  deleteModel(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM ml_models WHERE id = ?');
    const info = stmt.run(id);
    try {
      const safeName = `${id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
      const artifact = resolveConfinedPath(this.paths.models, safeName);
      if (fs.existsSync(artifact)) fs.unlinkSync(artifact);
    } catch {
      // Non-fatal
    }
    return Number(info.changes) > 0;
  }

  // --- Prediction History ---
  insertPredictionHistory(entry: PredictionHistoryEntry): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO prediction_history
      (id, timestamp, model_id, model_name, algorithm, task_type, input_summary, prediction, confidence, is_anomaly)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      entry.id,
      entry.timestamp,
      entry.modelId,
      entry.modelName,
      entry.algorithm,
      entry.taskType,
      entry.inputSummary,
      String(entry.prediction),
      entry.confidence,
      entry.isAnomaly ? 1 : 0
    );
  }

  loadPredictionHistory(limit = 60): PredictionHistoryEntry[] {
    const stmt = this.db.prepare(
      `SELECT id, timestamp, model_id, model_name, algorithm, task_type, input_summary, prediction, confidence, is_anomaly
       FROM prediction_history ORDER BY timestamp DESC LIMIT ?`
    );
    const rows = stmt.all(limit) as Array<{
      id: string;
      timestamp: string;
      model_id: string;
      model_name: string;
      algorithm: PredictionHistoryEntry['algorithm'];
      task_type: PredictionHistoryEntry['taskType'];
      input_summary: string;
      prediction: string;
      confidence: number;
      is_anomaly: number;
    }>;
    return rows.map((r) => {
      const num = Number(r.prediction);
      const parsedPred =
        r.prediction.trim() !== '' && Number.isFinite(num) && (r.task_type === 'regression')
          ? num
          : r.prediction;
      return {
        id: r.id,
        timestamp: r.timestamp,
        modelId: r.model_id,
        modelName: r.model_name,
        algorithm: r.algorithm,
        taskType: r.task_type,
        inputSummary: r.input_summary,
        prediction: parsedPred,
        confidence: r.confidence,
        isAnomaly: Boolean(r.is_anomaly),
      };
    });
  }

  // --- Settings & Config ---
  getSetting<T>(key: string): T | null {
    const stmt = this.db.prepare('SELECT value_json FROM kv_settings WHERE key = ?');
    const row = stmt.get(key) as { value_json: string } | undefined;
    return row ? (JSON.parse(row.value_json) as T) : null;
  }

  setSetting(key: string, value: unknown): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO kv_settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    );
    stmt.run(key, JSON.stringify(value), new Date().toISOString());
  }

  loadAiConfig(defaults: AiProviderConfig): AiProviderConfig {
    const saved = this.getSetting<Partial<AiProviderConfig>>('ai_config');
    return saved ? { ...defaults, ...saved } : defaults;
  }

  loadSystemSettings(): SystemSettingsConfig {
    const saved = this.getSetting<Partial<SystemSettingsConfig>>('system_settings');
    return {
      chunkSizeDefault: saved?.chunkSizeDefault ?? 520,
      chunkOverlapDefault: saved?.chunkOverlapDefault ?? 80,
      toolTimeoutMs: saved?.toolTimeoutMs ?? 15000,
      maxUploadSizeMb: saved?.maxUploadSizeMb ?? 10,
      allowedFileTypes: saved?.allowedFileTypes ?? ['pdf', 'docx', 'txt', 'md', 'csv', 'json'],
      requireApprovalForDestructive: saved?.requireApprovalForDestructive ?? true,
      storagePaths: {
        root: this.paths.root,
        documents: this.paths.documents,
        chromaDb: this.paths.chromaDb,
        models: this.paths.models,
        datasets: this.paths.datasets,
        logs: this.paths.logs,
        sandbox: this.paths.sandbox,
      },
    };
  }
}

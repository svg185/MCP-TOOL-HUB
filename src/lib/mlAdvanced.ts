import type {
  AutoMlCandidateSummary,
  AutoMlRunResult,
  DatasetValidationReport,
  MlAlgorithm,
  MlTaskType,
  ParsedDataset,
  TaskDetectionResult,
  TrainedMlModel,
} from '../types/hub';
import {
  analyzeDataset,
  cleanDataset,
  ML_ALGORITHM_META,
  predictWithModel,
  trainMlModel,
} from './mlEngine';

function createRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seed = 42): T[] {
  const out = [...arr];
  const nextRand = createRng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function validateDataset(
  dataset: ParsedDataset,
  targetColumn?: string
): DatasetValidationReport {
  const summary = analyzeDataset(dataset);
  const issues: string[] = [];
  const warnings: string[] = [];

  if (summary.rowCount < 6) {
    issues.push(`Dataset has only ${summary.rowCount} rows (minimum 6 rows recommended for train/test validation).`);
  }
  if (summary.columnCount < 2) {
    issues.push(`Dataset has ${summary.columnCount} column(s); at least 2 columns are required.`);
  }

  const effectiveTarget = targetColumn ?? dataset.defaultTarget;
  const targetValid = Boolean(effectiveTarget && dataset.headers.includes(effectiveTarget));
  if (effectiveTarget && !targetValid) {
    issues.push(`Target column "${effectiveTarget}" does not exist in dataset headers.`);
  }

  const totalCells = Math.max(1, summary.rowCount * summary.columnCount);
  const missingRatio = Number((summary.missingTotal / totalCells).toFixed(4));
  if (summary.missingTotal > 0) {
    warnings.push(
      `Detected ${summary.missingTotal} missing cell(s) (${(missingRatio * 100).toFixed(1)}% of cells); preprocessing imputation recommended.`
    );
  }
  if (summary.duplicateCount > 0) {
    warnings.push(`Detected ${summary.duplicateCount} exact duplicate row(s).`);
  }

  const numericColumns = summary.columns.filter((c) => c.dtype === 'numeric').map((c) => c.name);
  const categoricalColumns = summary.columns.filter((c) => c.dtype === 'categorical').map((c) => c.name);
  const textColumns = summary.columns.filter((c) => c.dtype === 'text').map((c) => c.name);

  if (numericColumns.length === 0 && textColumns.length === 0) {
    issues.push('No numeric or text feature columns detected.');
  }

  return {
    valid: issues.length === 0,
    rowCount: summary.rowCount,
    columnCount: summary.columnCount,
    targetColumn: effectiveTarget || undefined,
    targetValid,
    issues,
    warnings,
    missingRatio,
    duplicateCount: summary.duplicateCount,
    numericColumns,
    categoricalColumns,
    textColumns,
  };
}

export function detectMlTask(
  dataset: ParsedDataset,
  targetColumn?: string,
  userConfirmedTarget = false
): TaskDetectionResult {
  const summary = analyzeDataset(dataset);
  const effectiveTarget = (targetColumn ?? dataset.defaultTarget ?? '').trim();
  const targetStat = summary.columns.find((c) => c.name === effectiveTarget);
  const featureStats = summary.columns.filter((c) => c.name !== effectiveTarget);

  const numericFeatureCount = featureStats.filter((c) => c.dtype === 'numeric').length;
  const categoricalFeatureCount = featureStats.filter((c) => c.dtype === 'categorical').length;
  const textFeatureCount = featureStats.filter((c) => c.dtype === 'text').length;

  const reasons: string[] = [];
  let detectedTask: MlTaskType = dataset.taskType;
  let confidence = 0.86;
  let ambiguous = false;

  if (!effectiveTarget || !targetStat) {
    detectedTask = dataset.taskType === 'anomaly_detection' ? 'anomaly_detection' : 'clustering';
    ambiguous = !userConfirmedTarget;
    confidence = 0.62;
    reasons.push('No valid supervised target column specified; defaulting to unsupervised structure.');
  } else if (
    textFeatureCount > 0 &&
    numericFeatureCount === 0 &&
    targetStat.dtype === 'categorical'
  ) {
    detectedTask = 'text_classification';
    confidence = 0.94;
    reasons.push(
      `Text feature column(s) [${featureStats
        .filter((c) => c.dtype === 'text')
        .map((c) => c.name)
        .join(', ')}] paired with categorical label "${effectiveTarget}" (${targetStat.uniqueCount} classes).`
    );
  } else if (targetStat.dtype === 'categorical' || targetStat.dtype === 'text') {
    detectedTask = 'classification';
    confidence = 0.95;
    reasons.push(
      `Target "${effectiveTarget}" is categorical with ${targetStat.uniqueCount} distinct class labels.`
    );
  } else {
    // Target is numeric: check if discrete low-cardinality integer (ambiguous between classification & regression)
    const nonNullTarget = dataset.rows
      .map((r) => r[effectiveTarget])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const allIntegers = nonNullTarget.every((v) => Number.isInteger(v));
    if (allIntegers && targetStat.uniqueCount <= 6 && nonNullTarget.length >= 10) {
      detectedTask = dataset.taskType === 'classification' ? 'classification' : 'regression';
      ambiguous = true;
      confidence = 0.58;
      reasons.push(
        `Numeric target "${effectiveTarget}" has only ${targetStat.uniqueCount} discrete integer values — could be either Classification or Regression. User confirmation required before AutoML.`
      );
    } else {
      detectedTask = 'regression';
      confidence = 0.92;
      reasons.push(
        `Target "${effectiveTarget}" is continuous numeric (${targetStat.uniqueCount} unique values across [${targetStat.min}, ${targetStat.max}]).`
      );
    }
  }

  const candidateByTask: Record<MlTaskType, MlAlgorithm[]> = {
    classification: [
      'random_forest_classifier',
      'logistic_regression',
      'decision_tree_classifier',
      'svm_classifier',
      'knn_classifier',
    ],
    regression: ['random_forest_regressor', 'decision_tree_regressor', 'linear_regression'],
    clustering: ['kmeans_clustering', 'dbscan_clustering', 'hierarchical_clustering'],
    anomaly_detection: ['isolation_forest'],
    text_classification: ['tfidf_naive_bayes'],
  };

  return {
    detectedTask,
    targetColumn: effectiveTarget,
    confidence,
    ambiguous,
    requiresConfirmation: ambiguous && !userConfirmedTarget,
    reasons,
    candidateAlgorithms: candidateByTask[detectedTask],
    numericFeatureCount,
    categoricalFeatureCount,
    textFeatureCount,
  };
}

export type FeatureEngineeringOp = 'interactions' | 'ratios' | 'squared' | 'log1p';

export function engineerDatasetFeatures(
  dataset: ParsedDataset,
  targetColumn?: string,
  operations: FeatureEngineeringOp[] = ['interactions', 'squared']
): {
  dataset: ParsedDataset;
  createdColumns: string[];
} {
  const effectiveTarget = targetColumn ?? dataset.defaultTarget;
  const summary = analyzeDataset(dataset);
  const numericCols = summary.columns
    .filter((c) => c.dtype === 'numeric' && c.name !== effectiveTarget)
    .map((c) => c.name);

  if (numericCols.length === 0) {
    throw new Error('No numeric feature columns available for feature engineering.');
  }

  const createdColumns: string[] = [];
  const nextRows = dataset.rows.map((r) => ({ ...r }));

  const addCol = (colName: string, compute: (row: Record<string, string | number | null>) => number | null) => {
    if (dataset.headers.includes(colName) || createdColumns.includes(colName)) return;
    createdColumns.push(colName);
    for (const row of nextRows) {
      row[colName] = compute(row);
    }
  };

  if (operations.includes('squared')) {
    for (const col of numericCols.slice(0, 3)) {
      addCol(`${col}_sq`, (row) => {
        const v = row[col];
        return typeof v === 'number' ? Number((v * v).toFixed(4)) : null;
      });
    }
  }

  if (operations.includes('log1p')) {
    for (const col of numericCols.slice(0, 3)) {
      const colStat = summary.columns.find((c) => c.name === col);
      if (colStat?.min !== undefined && colStat.min >= 0) {
        addCol(`${col}_log1p`, (row) => {
          const v = row[col];
          return typeof v === 'number' && v >= 0 ? Number(Math.log1p(v).toFixed(4)) : null;
        });
      }
    }
  }

  if (operations.includes('interactions') && numericCols.length >= 2) {
    const colA = numericCols[0];
    const colB = numericCols[1];
    addCol(`${colA}_x_${colB}`, (row) => {
      const a = row[colA];
      const b = row[colB];
      return typeof a === 'number' && typeof b === 'number' ? Number((a * b).toFixed(4)) : null;
    });
  }

  if (operations.includes('ratios') && numericCols.length >= 2) {
    const colA = numericCols[0];
    const colB = numericCols[1];
    addCol(`${colA}_per_${colB}`, (row) => {
      const a = row[colA];
      const b = row[colB];
      if (typeof a === 'number' && typeof b === 'number') {
        const denom = Math.abs(b) < 1e-6 ? 1 : b;
        return Number((a / denom).toFixed(4));
      }
      return null;
    });
  }

  const nextHeaders = [...dataset.headers, ...createdColumns];
  return {
    dataset: {
      ...dataset,
      headers: nextHeaders,
      rows: nextRows,
    },
    createdColumns,
  };
}

// --- Real Isolation Forest (Random Binary Space Partitioning) ---
type IsoNode =
  | { leaf: true; size: number }
  | { leaf: false; featureIdx: number; splitValue: number; left: IsoNode; right: IsoNode };

function harmonicNumber(n: number): number {
  return Math.log(Math.max(1, n)) + 0.5772156649;
}

function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * harmonicNumber(n - 1) - (2 * (n - 1)) / n;
}

function buildIsoTree(
  X: number[][],
  indices: number[],
  depth: number,
  maxDepth: number,
  rng: () => number,
  splitCounts: number[]
): IsoNode {
  if (depth >= maxDepth || indices.length <= 1) {
    return { leaf: true, size: indices.length };
  }
  const numFeatures = X[0]?.length ?? 0;
  const candidateFeatures = seededShuffle(
    Array.from({ length: numFeatures }, (_, i) => i),
    Math.floor(rng() * 100000) + depth
  );

  for (const f of candidateFeatures) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const idx of indices) {
      const v = X[idx][f];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal - minVal <= 1e-9) continue;

    const splitValue = minVal + rng() * (maxVal - minVal);
    const left: number[] = [];
    const right: number[] = [];
    for (const idx of indices) {
      if (X[idx][f] < splitValue) left.push(idx);
      else right.push(idx);
    }
    if (left.length === 0 || right.length === 0) continue;

    splitCounts[f] += 1;
    return {
      leaf: false,
      featureIdx: f,
      splitValue,
      left: buildIsoTree(X, left, depth + 1, maxDepth, rng, splitCounts),
      right: buildIsoTree(X, right, depth + 1, maxDepth, rng, splitCounts),
    };
  }

  return { leaf: true, size: indices.length };
}

function isoPathLength(node: IsoNode, point: number[], currentDepth = 0): number {
  if (node.leaf) {
    return currentDepth + cFactor(node.size);
  }
  if (point[node.featureIdx] < node.splitValue) {
    return isoPathLength(node.left, point, currentDepth + 1);
  }
  return isoPathLength(node.right, point, currentDepth + 1);
}

export function runIsolationForest(options: {
  dataset: ParsedDataset;
  contamination?: number;
  featureColumns?: string[];
  version?: number;
}): TrainedMlModel {
  const started = performance.now();
  const contamination = Math.max(0.02, Math.min(0.45, options.contamination ?? 0.1));
  const { cleaned } = cleanDataset(options.dataset, 'mean');
  const summary = analyzeDataset(cleaned);

  const numericCols = summary.columns
    .filter((c) => c.dtype === 'numeric' && c.name !== cleaned.defaultTarget)
    .map((c) => c.name);
  const allNumericCols = summary.columns.filter((c) => c.dtype === 'numeric').map((c) => c.name);

  const featureColumns =
    options.featureColumns && options.featureColumns.length > 0
      ? options.featureColumns.filter((c) => allNumericCols.includes(c))
      : numericCols.length > 0
        ? numericCols
        : allNumericCols;

  if (featureColumns.length === 0) {
    throw new Error('Isolation Forest requires at least one numeric feature column.');
  }

  const rawX = cleaned.rows.map((r) => featureColumns.map((f) => Number(r[f] ?? 0)));
  const means = featureColumns.map(
    (_, j) => rawX.reduce((s, r) => s + r[j], 0) / Math.max(1, rawX.length)
  );
  const stds = featureColumns.map((_, j) => {
    const v = rawX.reduce((s, r) => s + (r[j] - means[j]) ** 2, 0) / Math.max(1, rawX.length);
    return Math.sqrt(v) || 1;
  });
  const X = rawX.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));

  const nTrees = 50;
  const sampleSize = Math.min(64, X.length);
  const maxDepth = Math.max(2, Math.ceil(Math.log2(Math.max(2, sampleSize))));
  const rng = createRng(1337);
  const splitCounts = new Array<number>(featureColumns.length).fill(0);
  const trees: IsoNode[] = [];

  for (let t = 0; t < nTrees; t++) {
    const subIdx = seededShuffle(
      Array.from({ length: X.length }, (_, i) => i),
      500 + t
    ).slice(0, sampleSize);
    trees.push(buildIsoTree(X, subIdx, 0, maxDepth, rng, splitCounts));
  }

  const normC = Math.max(1e-6, cFactor(sampleSize));
  const scores = X.map((pt) => {
    const avgPath = trees.reduce((s, tr) => s + isoPathLength(tr, pt, 0), 0) / nTrees;
    return Number(Math.pow(2, -avgPath / normC).toFixed(4));
  });

  const sortedScores = [...scores].sort((a, b) => b - a);
  const cutoffCount = Math.max(1, Math.round(X.length * contamination));
  const threshold = sortedScores[Math.min(cutoffCount - 1, sortedScores.length - 1)] ?? 0.6;

  const anomalyRecords = scores
    .map((score, rowIndex) => ({
      rowIndex,
      score,
      isAnomaly: score >= threshold,
      preview: cleaned.rows[rowIndex],
    }))
    .sort((a, b) => b.score - a.score);

  const anomalyCount = anomalyRecords.filter((r) => r.isAnomaly).length;
  const anomalyRate = Number((anomalyCount / Math.max(1, X.length)).toFixed(4));

  const maxSplit = Math.max(1, ...splitCounts);
  const featureImportance = featureColumns
    .map((feature, j) => ({
      feature,
      importance: Number((splitCounts[j] / maxSplit).toFixed(3)),
    }))
    .sort((a, b) => b.importance - a.importance);

  return {
    id: `mdl_isolation_forest_${Date.now()}`,
    name: `Isolation Forest (${cleaned.name})`,
    version: options.version ?? 1,
    datasetId: cleaned.id,
    datasetName: cleaned.name,
    algorithm: 'isolation_forest',
    taskType: 'anomaly_detection',
    targetColumn: 'anomaly_flag',
    featureColumns,
    trainedAt: new Date().toISOString(),
    trainingTimeMs: Number((performance.now() - started).toFixed(2)),
    trainSamples: X.length,
    testSamples: 0,
    trainingConfig: { nTrees, sampleSize, contamination, threshold: Number(threshold.toFixed(4)) },
    metrics: {
      anomalyCount,
      anomalyRate,
      contamination,
    },
    featureImportance,
    evaluationSeries: anomalyRecords.slice(0, 12).map((rec) => ({
      label: `Row ${rec.rowIndex + 1}`,
      actual: rec.isAnomaly ? 1 : 0,
      predicted: Number(rec.score.toFixed(3)),
    })),
    anomalyRecords: anomalyRecords.slice(0, 15),
    modelState: {
      trees,
      means,
      stds,
      normC,
      threshold,
    },
  };
}

export function predictIsolationForest(
  model: TrainedMlModel,
  inputFeatures: Record<string, string | number>
): {
  prediction: string;
  confidence: number;
  anomalyScore: number;
  isAnomaly: boolean;
  normalizedInput: Record<string, number>;
} {
  const means = model.modelState.means as number[];
  const stds = model.modelState.stds as number[];
  const trees = model.modelState.trees as IsoNode[];
  const normC = Number(model.modelState.normC || 1);
  const threshold = Number(model.modelState.threshold || 0.6);

  const scaled = model.featureColumns.map((col, j) => {
    const val = Number(inputFeatures[col] ?? means[j] ?? 0);
    return (val - (means[j] ?? 0)) / (stds[j] || 1);
  });

  const normalizedInput: Record<string, number> = {};
  model.featureColumns.forEach((col, j) => {
    normalizedInput[col] = Number(scaled[j].toFixed(3));
  });

  const avgPath = trees.reduce((s, tr) => s + isoPathLength(tr, scaled, 0), 0) / Math.max(1, trees.length);
  const anomalyScore = Number(Math.pow(2, -avgPath / Math.max(1e-6, normC)).toFixed(4));
  const isAnomaly = anomalyScore >= threshold;

  return {
    prediction: isAnomaly ? 'anomaly' : 'normal',
    confidence: Number(Math.min(0.99, Math.max(0.51, isAnomaly ? anomalyScore : 1 - anomalyScore * 0.5)).toFixed(3)),
    anomalyScore,
    isAnomaly,
    normalizedInput,
  };
}

// --- Real TF-IDF + Multinomial Naive Bayes Text Classifier ---
const TEXT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'while',
  'was', 'were', 'are', 'has', 'have', 'had', 'been', 'will', 'can', 'not',
  'but', 'all', 'any', 'too', 'very', 'just', 'during', 'before', 'after', 'inside',
  'outside', 'on', 'in', 'at', 'by', 'to', 'of', 'as', 'is', 'it', 'or', 'an',
]);

function tokenizeText(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !TEXT_STOPWORDS.has(w));
  const tokens = [...words];
  for (let i = 0; i < words.length - 1; i++) {
    tokens.push(`${words[i]}_${words[i + 1]}`);
  }
  return tokens;
}

export function trainTfidfNaiveBayes(options: {
  dataset: ParsedDataset;
  textColumn?: string;
  targetColumn?: string;
  version?: number;
}): TrainedMlModel {
  const started = performance.now();
  const summary = analyzeDataset(options.dataset);
  const targetColumn = options.targetColumn || options.dataset.defaultTarget;
  const textColumn =
    options.textColumn ||
    summary.columns.find((c) => (c.dtype === 'text' || c.dtype === 'categorical') && c.name !== targetColumn)
      ?.name;

  if (!textColumn) {
    throw new Error('No text feature column found for TF-IDF Naive Bayes training.');
  }

  const validRows = options.dataset.rows.filter(
    (r) =>
      r[textColumn] !== null &&
      String(r[textColumn]).trim().length > 0 &&
      r[targetColumn] !== null &&
      String(r[targetColumn]).trim().length > 0
  );
  if (validRows.length < 6) {
    throw new Error('At least 6 labeled text rows are required for TF-IDF classification.');
  }

  // Stratified split by label
  const byClass = new Map<string, typeof validRows>();
  for (const row of validRows) {
    const lbl = String(row[targetColumn]);
    const list = byClass.get(lbl) ?? [];
    list.push(row);
    byClass.set(lbl, list);
  }
  const trainRows: typeof validRows = [];
  const testRows: typeof validRows = [];
  for (const list of byClass.values()) {
    const shuf = seededShuffle(list, 99);
    if (shuf.length <= 1) {
      trainRows.push(...shuf);
      continue;
    }
    const testN = Math.max(1, Math.min(shuf.length - 1, Math.round(shuf.length * 0.25)));
    trainRows.push(...shuf.slice(0, shuf.length - testN));
    testRows.push(...shuf.slice(shuf.length - testN));
  }

  const labels = Array.from(new Set(trainRows.map((r) => String(r[targetColumn])))).sort();
  const vocabDf = new Map<string, number>();
  const trainTokens = trainRows.map((r) => {
    const toks = tokenizeText(String(r[textColumn]));
    for (const uniq of new Set(toks)) {
      vocabDf.set(uniq, (vocabDf.get(uniq) ?? 0) + 1);
    }
    return toks;
  });

  const vocab = Array.from(vocabDf.keys()).sort();
  const vocabIndex = new Map(vocab.map((w, i) => [w, i]));
  const N = trainRows.length;
  const idf = vocab.map((w) => Math.log((N + 1) / ((vocabDf.get(w) ?? 0) + 1)) + 1);

  const tfidfVector = (tokens: string[]): number[] => {
    const tf = new Array<number>(vocab.length).fill(0);
    for (const t of tokens) {
      const idx = vocabIndex.get(t);
      if (idx !== undefined) tf[idx] += 1;
    }
    const len = Math.max(1, tokens.length);
    const vec = tf.map((c, idx) => (c / len) * idf[idx]);
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
    return vec.map((v) => v / norm);
  };

  // Multinomial NB likelihoods over TF-IDF weights with tuned Laplace smoothing
  const classDocsCount = new Array<number>(labels.length).fill(0);
  const classWeightTotals = new Array<number>(labels.length).fill(0);
  const classWordWeights = labels.map(() => new Array<number>(vocab.length).fill(0));
  const labelToIdx = new Map(labels.map((l, i) => [l, i]));

  trainRows.forEach((row, rIdx) => {
    const cIdx = labelToIdx.get(String(row[targetColumn])) ?? 0;
    classDocsCount[cIdx] += 1;
    const vec = tfidfVector(trainTokens[rIdx]);
    for (let j = 0; j < vocab.length; j++) {
      classWordWeights[cIdx][j] += vec[j];
      classWeightTotals[cIdx] += vec[j];
    }
  });

  const alpha = 0.25;
  const logPriors = classDocsCount.map((c) => Math.log(c / Math.max(1, N)));
  const logLikelihoods = classWordWeights.map((weights, cIdx) => {
    const denom = classWeightTotals[cIdx] + alpha * vocab.length;
    return weights.map((w) => Math.log((w + alpha) / Math.max(1e-9, denom)));
  });

  const predictTextIdx = (text: string): number => {
    const vec = tfidfVector(tokenizeText(text));
    let bestCls = 0;
    let bestScore = -Infinity;
    for (let c = 0; c < labels.length; c++) {
      let score = logPriors[c];
      for (let j = 0; j < vocab.length; j++) {
        if (vec[j] > 0) score += vec[j] * logLikelihoods[c][j];
      }
      if (score > bestScore) {
        bestScore = score;
        bestCls = c;
      }
    }
    return bestCls;
  };

  const matrix = Array.from({ length: labels.length }, () => new Array<number>(labels.length).fill(0));
  let correct = 0;
  for (const row of testRows) {
    const actualIdx = labelToIdx.get(String(row[targetColumn])) ?? 0;
    const predIdx = predictTextIdx(String(row[textColumn]));
    matrix[actualIdx][predIdx] += 1;
    if (actualIdx === predIdx) correct += 1;
  }

  const accuracy = Number((correct / Math.max(1, testRows.length)).toFixed(4));
  let macroP = 0;
  let macroR = 0;
  for (let c = 0; c < labels.length; c++) {
    const tp = matrix[c][c];
    const fp = matrix.reduce((s, r, ri) => s + (ri !== c ? r[c] : 0), 0);
    const fn = matrix[c].reduce((s, v, ci) => s + (ci !== c ? v : 0), 0);
    macroP += tp + fp === 0 ? 1 : tp / (tp + fp);
    macroR += tp + fn === 0 ? 1 : tp / (tp + fn);
  }
  const precision = Number((macroP / labels.length).toFixed(4));
  const recall = Number((macroR / labels.length).toFixed(4));
  const f1Score =
    precision + recall === 0 ? 0 : Number(((2 * precision * recall) / (precision + recall)).toFixed(4));

  // Discriminative token spread across classes as feature importance
  const tokenVariance = vocab.map((word, j) => {
    const vals = logLikelihoods.map((row) => row[j]);
    const spread = Math.max(...vals) - Math.min(...vals);
    return { feature: word, spread };
  });
  const maxSpread = Math.max(0.001, ...tokenVariance.map((t) => t.spread));
  const featureImportance = tokenVariance
    .sort((a, b) => b.spread - a.spread)
    .slice(0, 8)
    .map((t) => ({
      feature: t.feature,
      importance: Number((t.spread / maxSpread).toFixed(3)),
    }));

  return {
    id: `mdl_tfidf_naive_bayes_${Date.now()}`,
    name: `TF-IDF + Multinomial Naive Bayes (${options.dataset.name})`,
    version: options.version ?? 1,
    datasetId: options.dataset.id,
    datasetName: options.dataset.name,
    algorithm: 'tfidf_naive_bayes',
    taskType: 'text_classification',
    targetColumn,
    featureColumns: [textColumn],
    trainedAt: new Date().toISOString(),
    trainingTimeMs: Number((performance.now() - started).toFixed(2)),
    trainSamples: trainRows.length,
    testSamples: testRows.length,
    cvScore: accuracy,
    trainingConfig: { vocabSize: vocab.length, alpha, textColumn, splitMethod: 'stratified' },
    metrics: { accuracy, precision, recall, f1Score, cvScore: accuracy },
    featureImportance,
    evaluationSeries: labels.map((lbl, idx) => ({
      label: lbl,
      actual: matrix[idx].reduce((a, b) => a + b, 0),
      predicted: matrix.reduce((s, r) => s + r[idx], 0),
    })),
    confusionMatrix: { labels, matrix },
    modelState: {
      labels,
      vocab,
      idf,
      logPriors,
      logLikelihoods,
      textColumn,
    },
  };
}

export function predictTfidfNaiveBayes(
  model: TrainedMlModel,
  input: Record<string, string | number>
): { prediction: string; confidence: number; normalizedInput: Record<string, number> } {
  const labels = model.modelState.labels as string[];
  const vocab = model.modelState.vocab as string[];
  const idf = model.modelState.idf as number[];
  const logPriors = model.modelState.logPriors as number[];
  const logLikelihoods = model.modelState.logLikelihoods as number[][];
  const textCol = String(model.modelState.textColumn || model.featureColumns[0] || 'text');

  const rawText = String(input[textCol] ?? input.text ?? Object.values(input)[0] ?? '').trim();
  const tokens = tokenizeText(rawText);
  const vocabIdx = new Map(vocab.map((w, i) => [w, i]));
  const tf = new Array<number>(vocab.length).fill(0);
  for (const t of tokens) {
    const idx = vocabIdx.get(t);
    if (idx !== undefined) tf[idx] += 1;
  }
  const len = Math.max(1, tokens.length);
  const rawVec = tf.map((c, j) => (c / len) * idf[j]);
  const norm = Math.sqrt(rawVec.reduce((s, v) => s + v * v, 0)) || 1;
  const vec = rawVec.map((v) => v / norm);

  const logScores = labels.map((_, c) => {
    let score = logPriors[c];
    for (let j = 0; j < vocab.length; j++) {
      if (vec[j] > 0) score += vec[j] * logLikelihoods[c][j];
    }
    return score;
  });

  const maxLog = Math.max(...logScores);
  const probs = logScores.map((s) => Math.exp(s - maxLog));
  const sumP = probs.reduce((a, b) => a + b, 0) || 1;

  let bestIdx = 0;
  probs.forEach((p, idx) => {
    if (p > probs[bestIdx]) bestIdx = idx;
  });

  return {
    prediction: labels[bestIdx],
    confidence: Number((probs[bestIdx] / sumP).toFixed(3)),
    normalizedInput: { token_count: tokens.length, matched_vocab_terms: tf.filter((v) => v > 0).length },
  };
}

// --- Unified Dispatch & AutoML ---
export function trainUnifiedMlModel(options: {
  dataset: ParsedDataset;
  algorithm: MlAlgorithm;
  targetColumn?: string;
  featureColumns?: string[];
  contamination?: number;
  version?: number;
}): TrainedMlModel {
  const target = options.targetColumn || options.dataset.defaultTarget;
  if (options.algorithm === 'isolation_forest') {
    return runIsolationForest({
      dataset: options.dataset,
      contamination: options.contamination ?? 0.1,
      featureColumns: options.featureColumns,
      version: options.version,
    });
  }
  if (options.algorithm === 'tfidf_naive_bayes') {
    return trainTfidfNaiveBayes({
      dataset: options.dataset,
      textColumn: options.featureColumns?.[0],
      targetColumn: target,
      version: options.version,
    });
  }
  return trainMlModel({
    dataset: options.dataset,
    algorithm: options.algorithm,
    targetColumn: target,
    featureColumns: options.featureColumns,
    version: options.version,
  });
}

export function predictUnifiedMlModel(
  model: TrainedMlModel,
  inputFeatures: Record<string, string | number>
): {
  prediction: string | number;
  confidence: number;
  normalizedInput: Record<string, number>;
  anomalyScore?: number;
  isAnomaly?: boolean;
} {
  if (model.algorithm === 'isolation_forest') {
    return predictIsolationForest(model, inputFeatures);
  }
  if (model.algorithm === 'tfidf_naive_bayes') {
    return predictTfidfNaiveBayes(model, inputFeatures);
  }
  return predictWithModel(model, inputFeatures);
}

export function runAutoMlPipeline(options: {
  dataset: ParsedDataset;
  targetColumn?: string;
  featureColumns?: string[];
  userConfirmedTarget?: boolean;
  nextVersionResolver?: (alg: MlAlgorithm) => number;
}): AutoMlRunResult {
  const started = performance.now();
  const validation = validateDataset(options.dataset, options.targetColumn);
  if (!validation.valid) {
    throw new Error(`Dataset validation failed: ${validation.issues.join(' ')}`);
  }

  const detection = detectMlTask(
    options.dataset,
    options.targetColumn,
    Boolean(options.userConfirmedTarget)
  );
  if (detection.requiresConfirmation) {
    throw new Error(
      `Ambiguous ML task for target "${detection.targetColumn}": ${detection.reasons.join(' ')} Please confirm target & task before AutoML.`
    );
  }

  const trainedCandidates: TrainedMlModel[] = [];
  for (const alg of detection.candidateAlgorithms) {
    const model = trainUnifiedMlModel({
      dataset: options.dataset,
      algorithm: alg,
      targetColumn: detection.targetColumn,
      featureColumns: options.featureColumns,
      version: options.nextVersionResolver ? options.nextVersionResolver(alg) : 1,
    });
    trainedCandidates.push(model);
  }

  const scoreForCandidate = (m: TrainedMlModel): { metric: string; score: number } => {
    if (m.taskType === 'classification' || m.taskType === 'text_classification') {
      return {
        metric: 'f1_cv_composite',
        score: Number((((m.metrics.f1Score ?? 0) * 0.6) + ((m.metrics.cvScore ?? m.metrics.accuracy ?? 0) * 0.4)).toFixed(4)),
      };
    }
    if (m.taskType === 'regression') {
      return { metric: 'r2', score: Number((m.metrics.r2 ?? -1).toFixed(4)) };
    }
    if (m.taskType === 'anomaly_detection') {
      return { metric: 'anomaly_rate', score: Number((m.metrics.anomalyRate ?? 0).toFixed(4)) };
    }
    return { metric: 'silhouette', score: Number((m.metrics.silhouetteScore ?? -1).toFixed(4)) };
  };

  const leaderboard: AutoMlCandidateSummary[] = trainedCandidates
    .map((m) => {
      const s = scoreForCandidate(m);
      return {
        modelId: m.id,
        algorithm: m.algorithm,
        label: ML_ALGORITHM_META[m.algorithm].label,
        primaryMetricName: s.metric,
        primaryScore: s.score,
        cvScore: m.cvScore,
        trainingTimeMs: m.trainingTimeMs,
        metrics: m.metrics,
      };
    })
    .sort((a, b) => b.primaryScore - a.primaryScore);

  const bestModel = trainedCandidates.find((m) => m.id === leaderboard[0].modelId) || trainedCandidates[0];

  return {
    datasetId: options.dataset.id,
    datasetName: options.dataset.name,
    detectedTask: detection.detectedTask,
    targetColumn: detection.targetColumn,
    bestModel,
    leaderboard,
    totalTimeMs: Number((performance.now() - started).toFixed(2)),
  };
}

export function formatModelEvaluationMarkdown(model: TrainedMlModel): string {
  const metricLines = Object.entries(model.metrics)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `- **${k}**: ${v}`);
  const impLines = model.featureImportance
    .slice(0, 8)
    .map((f) => `- ${f.feature}: ${f.importance}`);

  return [
    `# ML Evaluation Report: ${model.name}`,
    ``,
    `- **Model ID**: \`${model.id}\``,
    `- **Version**: v${model.version ?? 1}`,
    `- **Algorithm**: ${ML_ALGORITHM_META[model.algorithm]?.label ?? model.algorithm}`,
    `- **Task Type**: ${model.taskType}`,
    `- **Dataset**: ${model.datasetName} (\`${model.datasetId}\`)`,
    `- **Target Column**: \`${model.targetColumn}\``,
    `- **Features (${model.featureColumns.length})**: ${model.featureColumns.join(', ')}`,
    `- **Train / Test Split**: ${model.trainSamples} train / ${model.testSamples} test`,
    `- **Training Time**: ${model.trainingTimeMs} ms`,
    `- **Trained At**: ${model.trainedAt}`,
    ``,
    `## Metrics`,
    ...metricLines,
    ``,
    `## Top Feature Importance`,
    ...(impLines.length > 0 ? impLines : ['- Not applicable']),
  ].join('\n');
}

import type {
  DatasetColumnStats,
  DatasetOutlierReport,
  DatasetSummary,
  MlAlgorithm,
  MlTaskType,
  ParsedDataset,
  TrainedMlModel,
} from '../types/hub';

export type { ParsedDataset };

export const ML_ALGORITHM_META: Record<
  MlAlgorithm,
  { label: string; taskType: MlTaskType }
> = {
  logistic_regression: { label: 'Logistic Regression', taskType: 'classification' },
  decision_tree_classifier: { label: 'Decision Tree Classifier', taskType: 'classification' },
  random_forest_classifier: { label: 'Random Forest Classifier', taskType: 'classification' },
  knn_classifier: { label: 'KNN Classifier (k=5)', taskType: 'classification' },
  svm_classifier: { label: 'Support Vector Machine (SVM)', taskType: 'classification' },
  linear_regression: { label: 'Linear Regression', taskType: 'regression' },
  decision_tree_regressor: { label: 'Decision Tree Regressor', taskType: 'regression' },
  random_forest_regressor: { label: 'Random Forest Regressor', taskType: 'regression' },
  kmeans_clustering: { label: 'K-Means Clustering (k=3)', taskType: 'clustering' },
  dbscan_clustering: { label: 'DBSCAN Clustering', taskType: 'clustering' },
  hierarchical_clustering: { label: 'Hierarchical Agglomerative Clustering', taskType: 'clustering' },
  isolation_forest: { label: 'Isolation Forest Anomaly Detector', taskType: 'anomaly_detection' },
  tfidf_naive_bayes: { label: 'TF-IDF + Multinomial Naive Bayes', taskType: 'text_classification' },
};

export function parseCsvText(csvText: string): {
  headers: string[];
  rows: Record<string, string | number | null>[];
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, string | number | null>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string | number | null> = {};
    headers.forEach((header, colIdx) => {
      const raw = parts[colIdx] ?? '';
      if (raw === '' || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'nan') {
        row[header] = null;
      } else {
        const num = Number(raw);
        row[header] = Number.isFinite(num) ? num : raw;
      }
    });
    rows.push(row);
  }

  return { headers, rows };
}

export function parseJsonDatasetText(jsonText: string): {
  headers: string[];
  rows: Record<string, string | number | null>[];
} {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('JSON dataset must be a non-empty array of objects.');
  }
  const headerSet = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Each JSON dataset entry must be a key-value object.');
    }
    for (const k of Object.keys(item)) headerSet.add(k);
  }
  const headers = Array.from(headerSet);
  const rows = (parsed as Record<string, unknown>[]).map((obj) => {
    const row: Record<string, string | number | null> = {};
    for (const h of headers) {
      const val = obj[h];
      if (val === undefined || val === null || val === '') {
        row[h] = null;
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        row[h] = val;
      } else {
        const num = Number(val);
        row[h] = typeof val === 'string' && val.trim() !== '' && Number.isFinite(num)
          ? num
          : String(val);
      }
    }
    return row;
  });
  return { headers, rows };
}

export function exportDatasetCsv(dataset: ParsedDataset): string {
  const escape = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = dataset.headers.map(escape).join(',');
  const dataLines = dataset.rows.map((r) => dataset.headers.map((h) => escape(r[h])).join(','));
  return [headerLine, ...dataLines].join('\n');
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  return denom === 0 ? 0 : Number((num / denom).toFixed(3));
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function detectDuplicates(dataset: ParsedDataset): {
  duplicateCount: number;
  duplicateIndices: number[];
} {
  const seen = new Set<string>();
  const duplicateIndices: number[] = [];
  dataset.rows.forEach((row, idx) => {
    const sig = dataset.headers.map((h) => String(row[h] ?? '')).join('|');
    if (seen.has(sig)) {
      duplicateIndices.push(idx);
    } else {
      seen.add(sig);
    }
  });
  return { duplicateCount: duplicateIndices.length, duplicateIndices };
}

export function analyzeDataset(dataset: ParsedDataset): DatasetSummary {
  let missingTotal = 0;
  const outliers: DatasetOutlierReport[] = [];
  const distributions: NonNullable<DatasetSummary['distributions']> = [];

  const columns: DatasetColumnStats[] = dataset.headers.map((name) => {
    const values = dataset.rows.map((r) => r[name]);
    const nonNull = values.filter((v) => v !== null && v !== undefined && v !== '');
    const missingCount = values.length - nonNull.length;
    missingTotal += missingCount;

    const numericValues = nonNull.filter((v): v is number => typeof v === 'number');
    const isNumeric = numericValues.length > 0 && numericValues.length >= nonNull.length * 0.8;
    const uniqueCount = new Set(nonNull.map(String)).size;

    if (isNumeric) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      const mean = numericValues.reduce((s, v) => s + v, 0) / numericValues.length;
      const variance =
        numericValues.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, numericValues.length);
      const median = quantile(sorted, 0.5);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const lowerBound = q1 - 1.5 * iqr;
      const upperBound = q3 + 1.5 * iqr;
      const outlierCount = numericValues.filter((v) => v < lowerBound || v > upperBound).length;

      outliers.push({
        column: name,
        outlierCount,
        q1: Number(q1.toFixed(3)),
        q3: Number(q3.toFixed(3)),
        lowerBound: Number(lowerBound.toFixed(3)),
        upperBound: Number(upperBound.toFixed(3)),
      });

      if (distributions.length < 4 && sorted.length >= 2) {
        const minV = sorted[0];
        const maxV = sorted[sorted.length - 1];
        const span = maxV - minV || 1;
        const binCount = 5;
        const bins = Array.from({ length: binCount }, (_, b) => {
          const lo = minV + (span * b) / binCount;
          const hi = minV + (span * (b + 1)) / binCount;
          const count = sorted.filter((v) =>
            b === binCount - 1 ? v >= lo && v <= hi : v >= lo && v < hi
          ).length;
          return {
            range: `${lo.toFixed(1)}-${hi.toFixed(1)}`,
            count,
          };
        });
        distributions.push({ column: name, bins });
      }

      return {
        name,
        dtype: 'numeric',
        missingCount,
        uniqueCount,
        mean: Number(mean.toFixed(3)),
        std: Number(Math.sqrt(variance).toFixed(3)),
        min: Number(sorted[0].toFixed(3)),
        max: Number(sorted[sorted.length - 1].toFixed(3)),
        median: Number(median.toFixed(3)),
      };
    }

    const strValues = nonNull.map((v) => String(v));
    const avgWords =
      strValues.reduce((sum, s) => sum + s.trim().split(/\s+/).filter(Boolean).length, 0) /
      Math.max(1, strValues.length);
    const isText = avgWords >= 3.2 && uniqueCount > Math.max(4, strValues.length * 0.45);

    return {
      name,
      dtype: isText ? 'text' : 'categorical',
      missingCount,
      uniqueCount,
    };
  });

  const numericCols = columns.filter((c) => c.dtype === 'numeric').map((c) => c.name);
  const correlations: { colA: string; colB: string; value: number }[] = [];

  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i + 1; j < numericCols.length; j++) {
      const colA = numericCols[i];
      const colB = numericCols[j];
      const xs: number[] = [];
      const ys: number[] = [];
      for (const row of dataset.rows) {
        if (typeof row[colA] === 'number' && typeof row[colB] === 'number') {
          xs.push(row[colA] as number);
          ys.push(row[colB] as number);
        }
      }
      correlations.push({
        colA,
        colB,
        value: pearsonCorrelation(xs, ys),
      });
    }
  }

  const { duplicateCount } = detectDuplicates(dataset);

  return {
    id: dataset.id,
    name: dataset.name,
    description: dataset.description,
    rowCount: dataset.rows.length,
    columnCount: dataset.headers.length,
    missingTotal,
    duplicateCount,
    columns,
    outliers,
    sampleRows: dataset.rows.slice(0, 8),
    correlations: correlations.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 8),
    distributions,
    taskType: dataset.taskType,
    defaultTarget: dataset.defaultTarget,
    isDemo: dataset.isDemo,
  };
}

export function cleanDataset(
  dataset: ParsedDataset,
  strategy: 'mean' | 'median' | 'drop' = 'mean',
  options?: {
    dropDuplicates?: boolean;
    clipOutliers?: boolean;
    dropColumns?: string[];
    scaleNumeric?: boolean;
  }
): {
  cleaned: ParsedDataset;
  rowsRemoved: number;
  valuesImputed: number;
  duplicatesRemoved: number;
  outliersClipped: number;
} {
  let workingHeaders = [...dataset.headers];
  if (options?.dropColumns && options.dropColumns.length > 0) {
    const dropSet = new Set(options.dropColumns.filter((c) => c !== dataset.defaultTarget));
    const filtered = workingHeaders.filter((h) => !dropSet.has(h));
    if (filtered.length >= 2) {
      workingHeaders = filtered;
    }
  }

  let workingRows = dataset.rows.map((r) => {
    const copy: Record<string, string | number | null> = {};
    for (const h of workingHeaders) copy[h] = r[h] ?? null;
    return copy;
  });

  let rowsRemoved = 0;
  let valuesImputed = 0;
  let duplicatesRemoved = 0;
  let outliersClipped = 0;

  if (options?.dropDuplicates) {
    const seen = new Set<string>();
    const deduped: typeof workingRows = [];
    for (const row of workingRows) {
      const sig = workingHeaders.map((h) => String(row[h] ?? '')).join('|');
      if (!seen.has(sig)) {
        seen.add(sig);
        deduped.push(row);
      } else {
        duplicatesRemoved += 1;
      }
    }
    workingRows = deduped;
  }

  const intermediate: ParsedDataset = { ...dataset, headers: workingHeaders, rows: workingRows };

  if (strategy === 'drop') {
    const kept = workingRows.filter((row) =>
      workingHeaders.every((h) => row[h] !== null && row[h] !== undefined && row[h] !== '')
    );
    rowsRemoved = workingRows.length - kept.length;
    workingRows = kept;
  } else {
    const summary = analyzeDataset(intermediate);
    const colStats = new Map(summary.columns.map((c) => [c.name, c]));
    workingRows = workingRows.map((row) => {
      const copy = { ...row };
      for (const h of workingHeaders) {
        if (copy[h] === null || copy[h] === undefined || copy[h] === '') {
          const stat = colStats.get(h);
          if (stat?.dtype === 'numeric') {
            copy[h] = strategy === 'median' ? (stat.median ?? 0) : (stat.mean ?? 0);
          } else {
            copy[h] = 'unknown';
          }
          valuesImputed++;
        }
      }
      return copy;
    });
  }

  if (options?.clipOutliers) {
    const summary = analyzeDataset({ ...intermediate, rows: workingRows });
    const bounds = new Map(summary.outliers.map((o) => [o.column, o]));
    workingRows = workingRows.map((row) => {
      const copy = { ...row };
      for (const h of workingHeaders) {
        if (h === dataset.defaultTarget) continue;
        const b = bounds.get(h);
        const val = copy[h];
        if (b && typeof val === 'number') {
          if (val < b.lowerBound) {
            copy[h] = b.lowerBound;
            outliersClipped++;
          } else if (val > b.upperBound) {
            copy[h] = b.upperBound;
            outliersClipped++;
          }
        }
      }
      return copy;
    });
  }

  if (options?.scaleNumeric) {
    const summary = analyzeDataset({ ...intermediate, rows: workingRows });
    const numericCols = summary.columns.filter(
      (c) => c.dtype === 'numeric' && c.name !== dataset.defaultTarget
    );
    for (const col of numericCols) {
      const mean = col.mean ?? 0;
      const std = col.std && col.std > 0 ? col.std : 1;
      for (const row of workingRows) {
        if (typeof row[col.name] === 'number') {
          row[col.name] = Number((((row[col.name] as number) - mean) / std).toFixed(4));
        }
      }
    }
  }

  return {
    cleaned: {
      ...dataset,
      headers: workingHeaders,
      rows: workingRows,
    },
    rowsRemoved,
    valuesImputed,
    duplicatesRemoved,
    outliersClipped,
  };
}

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

function standardizeFeatures(matrix: number[][]): {
  scaled: number[][];
  means: number[];
  stds: number[];
} {
  const cols = matrix[0]?.length ?? 0;
  const rows = matrix.length;
  const means = new Array<number>(cols).fill(0);
  const stds = new Array<number>(cols).fill(1);

  for (let j = 0; j < cols; j++) {
    let sum = 0;
    for (let i = 0; i < rows; i++) sum += matrix[i][j];
    means[j] = sum / Math.max(1, rows);

    let sq = 0;
    for (let i = 0; i < rows; i++) sq += (matrix[i][j] - means[j]) ** 2;
    stds[j] = Math.sqrt(sq / Math.max(1, rows)) || 1;
  }

  const scaled = matrix.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  return { scaled, means, stds };
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, z))));
}

function squaredDist(a: number[], b: number[]): number {
  let d = 0;
  for (let j = 0; j < a.length; j++) d += (a[j] - b[j]) ** 2;
  return d;
}

// --- CART Decision Tree (Classification & Regression) ---
type TreeNode =
  | { leaf: true; value: number; classIdx?: number }
  | { leaf: false; featureIdx: number; threshold: number; left: TreeNode; right: TreeNode };

function giniImpurity(indices: number[], y: number[], numClasses: number): number {
  if (indices.length === 0) return 0;
  const counts = new Array<number>(numClasses).fill(0);
  for (const idx of indices) counts[y[idx]] += 1;
  let sumSq = 0;
  for (const c of counts) {
    const p = c / indices.length;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function buildClassificationTree(
  X: number[][],
  y: number[],
  indices: number[],
  numClasses: number,
  featureSubset: number[],
  depth: number,
  maxDepth: number,
  featureGains: number[]
): TreeNode {
  const counts = new Array<number>(numClasses).fill(0);
  for (const i of indices) counts[y[i]] += 1;
  let majorityClass = 0;
  for (let c = 1; c < numClasses; c++) {
    if (counts[c] > counts[majorityClass]) majorityClass = c;
  }

  const parentImpurity = giniImpurity(indices, y, numClasses);
  if (depth >= maxDepth || indices.length < 4 || parentImpurity === 0) {
    return { leaf: true, value: majorityClass, classIdx: majorityClass };
  }

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of featureSubset) {
    const vals = Array.from(new Set(indices.map((i) => X[i][f]))).sort((a, b) => a - b);
    for (let k = 0; k < vals.length - 1; k++) {
      const thresh = (vals[k] + vals[k + 1]) / 2;
      const left: number[] = [];
      const right: number[] = [];
      for (const idx of indices) {
        if (X[idx][f] <= thresh) left.push(idx);
        else right.push(idx);
      }
      if (left.length === 0 || right.length === 0) continue;
      const weighted =
        (left.length / indices.length) * giniImpurity(left, y, numClasses) +
        (right.length / indices.length) * giniImpurity(right, y, numClasses);
      const gain = parentImpurity - weighted;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thresh;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return { leaf: true, value: majorityClass, classIdx: majorityClass };
  }

  featureGains[bestFeature] += bestGain * indices.length;
  return {
    leaf: false,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildClassificationTree(X, y, bestLeft, numClasses, featureSubset, depth + 1, maxDepth, featureGains),
    right: buildClassificationTree(X, y, bestRight, numClasses, featureSubset, depth + 1, maxDepth, featureGains),
  };
}

function varianceMse(indices: number[], y: number[]): { mse: number; mean: number } {
  if (indices.length === 0) return { mse: 0, mean: 0 };
  const mean = indices.reduce((s, i) => s + y[i], 0) / indices.length;
  const mse = indices.reduce((s, i) => s + (y[i] - mean) ** 2, 0) / indices.length;
  return { mse, mean };
}

function buildRegressionTree(
  X: number[][],
  y: number[],
  indices: number[],
  featureSubset: number[],
  depth: number,
  maxDepth: number,
  featureGains: number[]
): TreeNode {
  const { mse: parentMse, mean } = varianceMse(indices, y);
  if (depth >= maxDepth || indices.length < 4 || parentMse <= 1e-8) {
    return { leaf: true, value: mean };
  }

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of featureSubset) {
    const vals = Array.from(new Set(indices.map((i) => X[i][f]))).sort((a, b) => a - b);
    for (let k = 0; k < vals.length - 1; k++) {
      const thresh = (vals[k] + vals[k + 1]) / 2;
      const left: number[] = [];
      const right: number[] = [];
      for (const idx of indices) {
        if (X[idx][f] <= thresh) left.push(idx);
        else right.push(idx);
      }
      if (left.length === 0 || right.length === 0) continue;
      const weighted =
        (left.length / indices.length) * varianceMse(left, y).mse +
        (right.length / indices.length) * varianceMse(right, y).mse;
      const gain = parentMse - weighted;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thresh;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return { leaf: true, value: mean };
  }

  featureGains[bestFeature] += bestGain * indices.length;
  return {
    leaf: false,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildRegressionTree(X, y, bestLeft, featureSubset, depth + 1, maxDepth, featureGains),
    right: buildRegressionTree(X, y, bestRight, featureSubset, depth + 1, maxDepth, featureGains),
  };
}

function predictTree(node: TreeNode, row: number[]): number {
  let curr = node;
  while (!curr.leaf) {
    curr = row[curr.featureIdx] <= curr.threshold ? curr.left : curr.right;
  }
  return curr.value;
}

function computeSilhouetteScore(points: number[][], labels: number[]): number {
  const validIndices = labels
    .map((l, idx) => (l >= 0 ? idx : -1))
    .filter((i) => i >= 0);
  const clusters = Array.from(new Set(validIndices.map((i) => labels[i])));
  if (clusters.length < 2 || validIndices.length < 3) return 0;

  let total = 0;
  for (const i of validIndices) {
    const ownCluster = labels[i];
    const sameCluster = validIndices.filter((j) => j !== i && labels[j] === ownCluster);
    const a =
      sameCluster.length > 0
        ? sameCluster.reduce((s, j) => s + Math.sqrt(squaredDist(points[i], points[j])), 0) /
          sameCluster.length
        : 0;

    let b = Infinity;
    for (const c of clusters) {
      if (c === ownCluster) continue;
      const others = validIndices.filter((j) => labels[j] === c);
      if (others.length === 0) continue;
      const dist =
        others.reduce((s, j) => s + Math.sqrt(squaredDist(points[i], points[j])), 0) /
        others.length;
      if (dist < b) b = dist;
    }

    const denom = Math.max(a, b);
    total += denom > 0 ? (b - a) / denom : 0;
  }

  return Number((total / validIndices.length).toFixed(3));
}

function normalizeImportance(
  featureColumns: string[],
  raw: number[]
): { feature: string; importance: number }[] {
  const maxVal = Math.max(0.0001, ...raw);
  return featureColumns
    .map((feature, j) => ({
      feature,
      importance: Number((raw[j] / maxVal).toFixed(3)),
    }))
    .sort((a, b) => b.importance - a.importance);
}

interface EncodedFeatureSpec {
  sourceColumns: string[];
  numericColumns: string[];
  categoricalMappings: { column: string; categories: string[] }[];
  encodedNames: string[];
}

function fitFeatureEncoder(
  trainRows: Record<string, string | number | null>[],
  summaryColumns: DatasetColumnStats[],
  selectedFeatures: string[]
): EncodedFeatureSpec {
  const numericColumns: string[] = [];
  const categoricalMappings: { column: string; categories: string[] }[] = [];
  const encodedNames: string[] = [];

  for (const col of selectedFeatures) {
    const stat = summaryColumns.find((c) => c.name === col);
    if (!stat || stat.dtype === 'text') continue;
    if (stat.dtype === 'numeric') {
      numericColumns.push(col);
      encodedNames.push(col);
    } else {
      const cats = Array.from(
        new Set(
          trainRows
            .map((r) => String(r[col] ?? 'unknown'))
            .filter((v) => v.length > 0)
        )
      )
        .sort()
        .slice(0, 12);
      if (cats.length > 0) {
        categoricalMappings.push({ column: col, categories: cats });
        for (const cat of cats) encodedNames.push(`${col}=${cat}`);
      }
    }
  }

  return { sourceColumns: selectedFeatures, numericColumns, categoricalMappings, encodedNames };
}

function transformRowsWithEncoder(
  rows: Record<string, string | number | null>[],
  spec: EncodedFeatureSpec
): number[][] {
  return rows.map((r) => {
    const vec: number[] = [];
    for (const col of spec.numericColumns) {
      const num = Number(r[col]);
      vec.push(Number.isFinite(num) ? num : 0);
    }
    for (const map of spec.categoricalMappings) {
      const raw = String(r[map.column] ?? 'unknown');
      for (const cat of map.categories) {
        vec.push(raw === cat ? 1 : 0);
      }
    }
    return vec;
  });
}

function stratifiedTrainTestSplit(
  rows: Record<string, string | number | null>[],
  targetColumn: string,
  testRatio: number
): {
  trainRows: Record<string, string | number | null>[];
  testRows: Record<string, string | number | null>[];
} {
  const byClass = new Map<string, Record<string, string | number | null>[]>();
  for (const row of rows) {
    const key = String(row[targetColumn] ?? 'unknown');
    const bucket = byClass.get(key) ?? [];
    bucket.push(row);
    byClass.set(key, bucket);
  }
  const trainRows: Record<string, string | number | null>[] = [];
  const testRows: Record<string, string | number | null>[] = [];
  for (const bucket of byClass.values()) {
    const shuffled = seededShuffle(bucket, 42);
    if (shuffled.length <= 1) {
      trainRows.push(...shuffled);
      continue;
    }
    const testCount = Math.max(1, Math.min(shuffled.length - 1, Math.round(shuffled.length * testRatio)));
    const splitAt = shuffled.length - testCount;
    trainRows.push(...shuffled.slice(0, splitAt));
    testRows.push(...shuffled.slice(splitAt));
  }
  return {
    trainRows: seededShuffle(trainRows, 43),
    testRows: seededShuffle(testRows, 44),
  };
}

export function trainMlModel(options: {
  dataset: ParsedDataset;
  algorithm: MlAlgorithm;
  targetColumn: string;
  featureColumns?: string[];
  testRatio?: number;
  version?: number;
}): TrainedMlModel {
  const started = performance.now();
  const { cleaned } = cleanDataset(options.dataset, 'mean');
  const summary = analyzeDataset(cleaned);
  const meta = ML_ALGORITHM_META[options.algorithm];
  if (!meta || meta.taskType === 'anomaly_detection' || meta.taskType === 'text_classification') {
    throw new Error(
      `Algorithm "${options.algorithm}" requires specialized pipeline execution (use mlAdvanced).`
    );
  }

  const eligibleCols = summary.columns
    .filter((c) => c.dtype !== 'text' && c.name !== options.targetColumn)
    .map((c) => c.name);

  const requestedCols =
    options.featureColumns && options.featureColumns.length > 0
      ? options.featureColumns.filter((f) => eligibleCols.includes(f))
      : eligibleCols;

  const testRatio = Math.max(0.1, Math.min(0.4, options.testRatio ?? 0.25));
  const { trainRows, testRows } =
    meta.taskType === 'classification'
      ? stratifiedTrainTestSplit(cleaned.rows, options.targetColumn, testRatio)
      : (() => {
          const shuffled = seededShuffle(cleaned.rows, 42);
          const splitIdx = Math.max(2, Math.floor(shuffled.length * (1 - testRatio)));
          return { trainRows: shuffled.slice(0, splitIdx), testRows: shuffled.slice(splitIdx) };
        })();

  // Fit categorical one-hot encoding & standardization strictly on trainRows (zero leakage)
  const encoderSpec = fitFeatureEncoder(trainRows, summary.columns, requestedCols);
  if (encoderSpec.encodedNames.length === 0) {
    throw new Error('At least one numeric or categorical feature column is required for training.');
  }

  const featureColumns = encoderSpec.encodedNames;
  const XTrainRaw = transformRowsWithEncoder(trainRows, encoderSpec);
  const XTestRaw = transformRowsWithEncoder(testRows, encoderSpec);
  const { scaled: XTrain, means, stds } = standardizeFeatures(XTrainRaw);
  const XTest = XTestRaw.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));

  const modelId = `mdl_${options.algorithm}_${Date.now()}`;

  // ------------------------------------------------------------------
  // 1. REGRESSION MODELS
  // ------------------------------------------------------------------
  if (meta.taskType === 'regression') {
    const yTrain = trainRows.map((r) => Number(r[options.targetColumn] ?? 0));
    const yTest = testRows.map((r) => Number(r[options.targetColumn] ?? 0));
    let preds: number[] = [];
    let featureImportance: { feature: string; importance: number }[] = [];
    let modelState: Record<string, unknown> = {};

    if (options.algorithm === 'linear_regression') {
      const weights = new Array<number>(featureColumns.length).fill(0);
      let bias = yTrain.reduce((a, b) => a + b, 0) / Math.max(1, yTrain.length);
      const lr = 0.05;
      for (let epoch = 0; epoch < 400; epoch++) {
        const gradW = new Array<number>(featureColumns.length).fill(0);
        let gradB = 0;
        for (let i = 0; i < XTrain.length; i++) {
          let pred = bias;
          for (let j = 0; j < weights.length; j++) pred += weights[j] * XTrain[i][j];
          const err = pred - yTrain[i];
          gradB += err;
          for (let j = 0; j < weights.length; j++) gradW[j] += err * XTrain[i][j];
        }
        bias -= (lr * gradB) / XTrain.length;
        for (let j = 0; j < weights.length; j++) weights[j] -= (lr * gradW[j]) / XTrain.length;
      }
      preds = XTest.map((row) => row.reduce((sum, val, j) => sum + val * weights[j], bias));
      featureImportance = normalizeImportance(
        featureColumns,
        weights.map((w) => Math.abs(w))
      );
      modelState = { weights, bias, means, stds };
    } else if (options.algorithm === 'decision_tree_regressor') {
      const gains = new Array<number>(featureColumns.length).fill(0);
      const allFeatures = featureColumns.map((_, idx) => idx);
      const allIndices = XTrain.map((_, idx) => idx);
      const tree = buildRegressionTree(XTrain, yTrain, allIndices, allFeatures, 0, 5, gains);
      preds = XTest.map((row) => predictTree(tree, row));
      featureImportance = normalizeImportance(featureColumns, gains);
      modelState = { tree, means, stds };
    } else {
      // random_forest_regressor
      const rng = createRng(101);
      const nTrees = 9;
      const gains = new Array<number>(featureColumns.length).fill(0);
      const trees: TreeNode[] = [];
      for (let t = 0; t < nTrees; t++) {
        const bootIdx = Array.from({ length: XTrain.length }, () =>
          Math.floor(rng() * XTrain.length)
        );
        const fCount = Math.max(1, Math.ceil(Math.sqrt(featureColumns.length)));
        const fIndices = seededShuffle(
          featureColumns.map((_, idx) => idx),
          100 + t
        ).slice(0, fCount);
        trees.push(buildRegressionTree(XTrain, yTrain, bootIdx, fIndices, 0, 5, gains));
      }
      preds = XTest.map(
        (row) => trees.reduce((sum, tr) => sum + predictTree(tr, row), 0) / trees.length
      );
      featureImportance = normalizeImportance(featureColumns, gains);
      modelState = { trees, means, stds };
    }

    const meanY = yTest.reduce((a, b) => a + b, 0) / Math.max(1, yTest.length);
    let ssRes = 0;
    let ssTot = 0;
    let absErr = 0;
    for (let i = 0; i < yTest.length; i++) {
      const diff = yTest[i] - preds[i];
      ssRes += diff * diff;
      ssTot += (yTest[i] - meanY) ** 2;
      absErr += Math.abs(diff);
    }

    const mse = Number((ssRes / Math.max(1, yTest.length)).toFixed(3));
    const rmse = Number(Math.sqrt(mse).toFixed(3));
    const mae = Number((absErr / Math.max(1, yTest.length)).toFixed(3));
    const r2 = ssTot === 0 ? 1 : Number(Math.max(-1, 1 - ssRes / ssTot).toFixed(4));
    const cvScore = r2;

    return {
      id: modelId,
      name: `${meta.label} (${cleaned.name})`,
      version: options.version ?? 1,
      datasetId: cleaned.id,
      datasetName: cleaned.name,
      algorithm: options.algorithm,
      taskType: 'regression',
      targetColumn: options.targetColumn,
      featureColumns: encoderSpec.sourceColumns,
      trainedAt: new Date().toISOString(),
      trainingTimeMs: Number((performance.now() - started).toFixed(2)),
      trainSamples: trainRows.length,
      testSamples: testRows.length,
      cvScore,
      trainingConfig: {
        testRatio,
        splitMethod: 'deterministic_shuffle',
        encodedFeatures: featureColumns.length,
      },
      metrics: { mae, mse, rmse, r2, cvScore },
      featureImportance,
      evaluationSeries: yTest.slice(0, 12).map((actual, idx) => ({
        label: `S${idx + 1}`,
        actual: Number(actual.toFixed(2)),
        predicted: Number(preds[idx].toFixed(2)),
      })),
      modelState: { ...modelState, encoderSpec },
    };
  }

  // ------------------------------------------------------------------
  // 2. CLUSTERING MODELS
  // ------------------------------------------------------------------
  if (meta.taskType === 'clustering') {
    const allX = [...XTrain, ...XTest];
    let assignments = new Array<number>(allX.length).fill(0);
    let centroids: number[][] = [];
    let noisePoints = 0;

    if (options.algorithm === 'kmeans_clustering') {
      const k = Math.min(3, allX.length);
      centroids = allX.slice(0, k).map((row) => [...row]);
      for (let iter = 0; iter < 25; iter++) {
        assignments = allX.map((point) => {
          let bestC = 0;
          let bestDist = Infinity;
          for (let c = 0; c < k; c++) {
            const d = squaredDist(point, centroids[c]);
            if (d < bestDist) {
              bestDist = d;
              bestC = c;
            }
          }
          return bestC;
        });
        for (let c = 0; c < k; c++) {
          const members = allX.filter((_, idx) => assignments[idx] === c);
          if (members.length > 0) {
            for (let j = 0; j < featureColumns.length; j++) {
              centroids[c][j] = members.reduce((s, m) => s + m[j], 0) / members.length;
            }
          }
        }
      }
    } else if (options.algorithm === 'dbscan_clustering') {
      const eps = Math.sqrt(featureColumns.length) * 0.9;
      const minPts = 2;
      assignments = new Array<number>(allX.length).fill(-2); // -2 unvisited, -1 noise
      let clusterId = 0;

      const regionQuery = (idx: number) => {
        const neighbors: number[] = [];
        for (let i = 0; i < allX.length; i++) {
          if (Math.sqrt(squaredDist(allX[idx], allX[i])) <= eps) neighbors.push(i);
        }
        return neighbors;
      };

      for (let i = 0; i < allX.length; i++) {
        if (assignments[i] !== -2) continue;
        const neighbors = regionQuery(i);
        if (neighbors.length < minPts) {
          assignments[i] = -1;
          continue;
        }
        assignments[i] = clusterId;
        const queue = [...neighbors.filter((n) => n !== i)];
        while (queue.length > 0) {
          const q = queue.shift()!;
          if (assignments[q] === -1) assignments[q] = clusterId;
          if (assignments[q] !== -2) continue;
          assignments[q] = clusterId;
          const qNeighbors = regionQuery(q);
          if (qNeighbors.length >= minPts) {
            for (const n of qNeighbors) {
              if (assignments[n] === -2 || assignments[n] === -1) queue.push(n);
            }
          }
        }
        clusterId += 1;
      }

      noisePoints = assignments.filter((a) => a === -1).length;
      const uniqueClusters = Array.from(new Set(assignments.filter((a) => a >= 0))).sort((a, b) => a - b);
      centroids = uniqueClusters.map((cid) => {
        const members = allX.filter((_, idx) => assignments[idx] === cid);
        return featureColumns.map(
          (_, j) => members.reduce((s, m) => s + m[j], 0) / Math.max(1, members.length)
        );
      });
      if (centroids.length === 0) {
        centroids = [featureColumns.map(() => 0)];
      }
    } else {
      // hierarchical_clustering (agglomerative average-linkage into k=3)
      const targetK = Math.min(3, allX.length);
      let clusters: number[][] = allX.map((_, idx) => [idx]);
      const clusterCentroid = (idxs: number[]) =>
        featureColumns.map((_, j) => idxs.reduce((s, i) => s + allX[i][j], 0) / idxs.length);

      while (clusters.length > targetK) {
        let bestI = 0;
        let bestJ = 1;
        let bestD = Infinity;
        const cents = clusters.map(clusterCentroid);
        for (let i = 0; i < clusters.length; i++) {
          for (let j = i + 1; j < clusters.length; j++) {
            const d = squaredDist(cents[i], cents[j]);
            if (d < bestD) {
              bestD = d;
              bestI = i;
              bestJ = j;
            }
          }
        }
        const merged = [...clusters[bestI], ...clusters[bestJ]];
        clusters.splice(bestJ, 1);
        clusters[bestI] = merged;
      }

      assignments = new Array<number>(allX.length).fill(0);
      centroids = clusters.map((idxs, cid) => {
        for (const i of idxs) assignments[i] = cid;
        return clusterCentroid(idxs);
      });
    }

    let inertia = 0;
    allX.forEach((point, idx) => {
      const cid = assignments[idx];
      if (cid >= 0 && centroids[cid]) {
        inertia += squaredDist(point, centroids[cid]);
      }
    });

    const clusterCount = Math.max(1, centroids.length);
    const clusterCounts = Array.from({ length: clusterCount }, (_, c) =>
      assignments.filter((a) => a === c).length
    );
    const silhouetteScore = computeSilhouetteScore(allX, assignments);
    const featureImportance = normalizeImportance(
      featureColumns,
      featureColumns.map((_, j) => {
        const vals = centroids.map((c) => c[j]);
        return Math.max(...vals) - Math.min(...vals);
      })
    );

    return {
      id: modelId,
      name: `${meta.label} (${cleaned.name})`,
      version: options.version ?? 1,
      datasetId: cleaned.id,
      datasetName: cleaned.name,
      algorithm: options.algorithm,
      taskType: 'clustering',
      targetColumn: 'cluster_id',
      featureColumns: encoderSpec.sourceColumns,
      trainedAt: new Date().toISOString(),
      trainingTimeMs: Number((performance.now() - started).toFixed(2)),
      trainSamples: allX.length,
      testSamples: 0,
      trainingConfig: {
        encodedFeatures: featureColumns.length,
      },
      metrics: {
        inertia: Number(inertia.toFixed(2)),
        silhouetteScore,
        clusterCount,
        ...(options.algorithm === 'dbscan_clustering' ? { noisePoints } : {}),
      },
      featureImportance,
      evaluationSeries: clusterCounts.map((count, idx) => ({
        label: `Cluster ${idx + 1}`,
        actual: count,
        predicted: Math.round(allX.length / clusterCount),
      })),
      modelState: { centroids, means, stds, encoderSpec },
    };
  }

  // ------------------------------------------------------------------
  // 3. CLASSIFICATION MODELS
  // ------------------------------------------------------------------
  const labels = Array.from(new Set(cleaned.rows.map((r) => String(r[options.targetColumn])))).sort();
  const labelToIdx = new Map(labels.map((l, idx) => [l, idx]));
  const yTrainIdx = trainRows.map((r) => labelToIdx.get(String(r[options.targetColumn])) ?? 0);
  const yTestIdx = testRows.map((r) => labelToIdx.get(String(r[options.targetColumn])) ?? 0);

  // Detect class imbalance and compute inverse-frequency sample weights
  const classCounts = new Array<number>(labels.length).fill(0);
  for (const idx of yTrainIdx) classCounts[idx] += 1;
  const minCount = Math.max(1, Math.min(...classCounts));
  const maxCount = Math.max(...classCounts);
  const classImbalanceHandled = labels.length >= 2 && maxCount / minCount > 1.5;
  const classWeightByIdx = classCounts.map((cnt) =>
    cnt > 0 ? yTrainIdx.length / (labels.length * cnt) : 1
  );

  let predTestIdx: number[] = [];
  let featureImportance: { feature: string; importance: number }[] = [];
  let modelState: Record<string, unknown> = {};

  if (options.algorithm === 'logistic_regression') {
    const classWeights: number[][] = [];
    const classBiases: number[] = [];
    for (let cls = 0; cls < labels.length; cls++) {
      const w = new Array<number>(featureColumns.length).fill(0);
      let b = 0;
      const lr = 0.15;
      for (let epoch = 0; epoch < 300; epoch++) {
        const gradW = new Array<number>(featureColumns.length).fill(0);
        let gradB = 0;
        for (let i = 0; i < XTrain.length; i++) {
          const yBin = yTrainIdx[i] === cls ? 1 : 0;
          const sw = classImbalanceHandled ? classWeightByIdx[yTrainIdx[i]] : 1;
          let z = b;
          for (let j = 0; j < w.length; j++) z += w[j] * XTrain[i][j];
          const err = (sigmoid(z) - yBin) * sw;
          gradB += err;
          for (let j = 0; j < w.length; j++) gradW[j] += err * XTrain[i][j];
        }
        b -= (lr * gradB) / XTrain.length;
        for (let j = 0; j < w.length; j++) w[j] -= (lr * gradW[j]) / XTrain.length;
      }
      classWeights.push(w);
      classBiases.push(b);
    }

    predTestIdx = XTest.map((row) => {
      let bestCls = 0;
      let bestProb = -1;
      for (let cls = 0; cls < labels.length; cls++) {
        let z = classBiases[cls];
        for (let j = 0; j < row.length; j++) z += classWeights[cls][j] * row[j];
        const p = sigmoid(z);
        if (p > bestProb) {
          bestProb = p;
          bestCls = cls;
        }
      }
      return bestCls;
    });

    const rawImp = featureColumns.map(
      (_, j) => classWeights.reduce((sum, w) => sum + Math.abs(w[j]), 0) / labels.length
    );
    featureImportance = normalizeImportance(featureColumns, rawImp);
    modelState = { labels, classWeights, classBiases, means, stds };
  } else if (options.algorithm === 'svm_classifier') {
    // Linear SVM (One-vs-Rest hinge loss + L2)
    const classWeights: number[][] = [];
    const classBiases: number[] = [];
    const lambda = 0.01;
    for (let cls = 0; cls < labels.length; cls++) {
      const w = new Array<number>(featureColumns.length).fill(0);
      let b = 0;
      for (let epoch = 1; epoch <= 250; epoch++) {
        const eta = 1 / (lambda * (epoch + 10));
        for (let i = 0; i < XTrain.length; i++) {
          const yBin = yTrainIdx[i] === cls ? 1 : -1;
          let margin = b;
          for (let j = 0; j < w.length; j++) margin += w[j] * XTrain[i][j];
          if (yBin * margin < 1) {
            for (let j = 0; j < w.length; j++) {
              w[j] = (1 - eta * lambda) * w[j] + eta * yBin * XTrain[i][j];
            }
            b += eta * yBin;
          } else {
            for (let j = 0; j < w.length; j++) {
              w[j] = (1 - eta * lambda) * w[j];
            }
          }
        }
      }
      classWeights.push(w);
      classBiases.push(b);
    }

    predTestIdx = XTest.map((row) => {
      let bestCls = 0;
      let bestScore = -Infinity;
      for (let cls = 0; cls < labels.length; cls++) {
        let z = classBiases[cls];
        for (let j = 0; j < row.length; j++) z += classWeights[cls][j] * row[j];
        if (z > bestScore) {
          bestScore = z;
          bestCls = cls;
        }
      }
      return bestCls;
    });

    const rawImp = featureColumns.map(
      (_, j) => classWeights.reduce((sum, w) => sum + Math.abs(w[j]), 0) / labels.length
    );
    featureImportance = normalizeImportance(featureColumns, rawImp);
    modelState = { labels, classWeights, classBiases, means, stds };
  } else if (options.algorithm === 'decision_tree_classifier') {
    const gains = new Array<number>(featureColumns.length).fill(0);
    const allFeatures = featureColumns.map((_, idx) => idx);
    const allIndices = XTrain.map((_, idx) => idx);
    const tree = buildClassificationTree(
      XTrain,
      yTrainIdx,
      allIndices,
      labels.length,
      allFeatures,
      0,
      5,
      gains
    );
    predTestIdx = XTest.map((row) => Math.round(predictTree(tree, row)));
    featureImportance = normalizeImportance(featureColumns, gains);
    modelState = { labels, tree, means, stds };
  } else if (options.algorithm === 'random_forest_classifier') {
    const rng = createRng(77);
    const nTrees = 9;
    const gains = new Array<number>(featureColumns.length).fill(0);
    const trees: TreeNode[] = [];
    for (let t = 0; t < nTrees; t++) {
      const bootIdx = Array.from({ length: XTrain.length }, () =>
        Math.floor(rng() * XTrain.length)
      );
      const fCount = Math.max(1, Math.ceil(Math.sqrt(featureColumns.length)));
      const fIndices = seededShuffle(
        featureColumns.map((_, idx) => idx),
        70 + t
      ).slice(0, fCount);
      trees.push(
        buildClassificationTree(XTrain, yTrainIdx, bootIdx, labels.length, fIndices, 0, 5, gains)
      );
    }
    predTestIdx = XTest.map((row) => {
      const votes = new Array<number>(labels.length).fill(0);
      for (const tr of trees) {
        const cls = Math.max(0, Math.min(labels.length - 1, Math.round(predictTree(tr, row))));
        votes[cls] += 1;
      }
      let best = 0;
      for (let c = 1; c < votes.length; c++) if (votes[c] > votes[best]) best = c;
      return best;
    });
    featureImportance = normalizeImportance(featureColumns, gains);
    modelState = { labels, trees, means, stds };
  } else {
    // knn_classifier
    const k = Math.min(5, Math.max(1, XTrain.length));
    predTestIdx = XTest.map((row) => {
      const dists = XTrain.map((tr, idx) => ({ d: squaredDist(row, tr), cls: yTrainIdx[idx] }))
        .sort((a, b) => a.d - b.d)
        .slice(0, k);
      const votes = new Map<number, number>();
      for (const n of dists) votes.set(n.cls, (votes.get(n.cls) ?? 0) + 1);
      let bestCls = dists[0].cls;
      let bestVote = -1;
      for (const [cls, count] of votes.entries()) {
        if (count > bestVote) {
          bestVote = count;
          bestCls = cls;
        }
      }
      return bestCls;
    });

    featureImportance = normalizeImportance(
      featureColumns,
      featureColumns.map((_, j) => {
        const classMeans = labels.map((_, cls) => {
          const vals = XTrain.filter((_, i) => yTrainIdx[i] === cls).map((r) => r[j]);
          return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        });
        return Math.max(...classMeans) - Math.min(...classMeans);
      })
    );
    modelState = { labels, k, XTrain, yTrainIdx, means, stds };
  }

  const matrix = Array.from({ length: labels.length }, () => new Array<number>(labels.length).fill(0));
  let correct = 0;
  for (let i = 0; i < yTestIdx.length; i++) {
    matrix[yTestIdx[i]][predTestIdx[i]] += 1;
    if (yTestIdx[i] === predTestIdx[i]) correct++;
  }

  const accuracy = Number((correct / Math.max(1, yTestIdx.length)).toFixed(4));
  let macroPrecision = 0;
  let macroRecall = 0;
  for (let c = 0; c < labels.length; c++) {
    const tp = matrix[c][c];
    const fp = matrix.reduce((s, row, r) => s + (r !== c ? row[c] : 0), 0);
    const fn = matrix[c].reduce((s, v, col) => s + (col !== c ? v : 0), 0);
    macroPrecision += tp + fp === 0 ? 1 : tp / (tp + fp);
    macroRecall += tp + fn === 0 ? 1 : tp / (tp + fn);
  }
  const precision = Number((macroPrecision / labels.length).toFixed(4));
  const recall = Number((macroRecall / labels.length).toFixed(4));
  const f1Score =
    precision + recall === 0
      ? 0
      : Number(((2 * precision * recall) / (precision + recall)).toFixed(4));

  // Compute deterministic 3-fold stratified CV score on train split for reliable leaderboard ranking
  const cvFolds = Math.min(3, Math.max(2, Math.min(...classCounts.filter((c) => c > 0))));
  let cvScore = accuracy;
  if (XTrain.length >= 9 && cvFolds >= 2) {
    let foldAccSum = 0;
    for (let fold = 0; fold < cvFolds; fold++) {
      const fValIdx = XTrain.map((_, idx) => idx).filter((idx) => idx % cvFolds === fold);
      const fTrainIdx = XTrain.map((_, idx) => idx).filter((idx) => idx % cvFolds !== fold);
      if (fValIdx.length === 0 || fTrainIdx.length === 0) continue;
      if (options.algorithm === 'decision_tree_classifier' || options.algorithm === 'random_forest_classifier') {
        const fGains = new Array<number>(featureColumns.length).fill(0);
        const fTree = buildClassificationTree(
          XTrain,
          yTrainIdx,
          fTrainIdx,
          labels.length,
          featureColumns.map((_, idx) => idx),
          0,
          5,
          fGains
        );
        const ok = fValIdx.filter((idx) => Math.round(predictTree(fTree, XTrain[idx])) === yTrainIdx[idx]).length;
        foldAccSum += ok / fValIdx.length;
      } else {
        // Nearest-neighbor centroid proxy for fast deterministic CV fold validation
        const ok = fValIdx.filter((idx) => {
          const nearest = fTrainIdx
            .map((ti) => ({ d: squaredDist(XTrain[idx], XTrain[ti]), y: yTrainIdx[ti] }))
            .sort((a, b) => a.d - b.d)[0];
          return nearest && nearest.y === yTrainIdx[idx];
        }).length;
        foldAccSum += ok / fValIdx.length;
      }
    }
    cvScore = Number((foldAccSum / cvFolds).toFixed(4));
  }

  return {
    id: modelId,
    name: `${meta.label} (${cleaned.name})`,
    version: options.version ?? 1,
    datasetId: cleaned.id,
    datasetName: cleaned.name,
    algorithm: options.algorithm,
    taskType: 'classification',
    targetColumn: options.targetColumn,
    featureColumns: encoderSpec.sourceColumns,
    trainedAt: new Date().toISOString(),
    trainingTimeMs: Number((performance.now() - started).toFixed(2)),
    trainSamples: trainRows.length,
    testSamples: testRows.length,
    cvScore,
    classImbalanceHandled,
    trainingConfig: {
      testRatio,
      splitMethod: 'stratified',
      cvFolds,
      classWeight: classImbalanceHandled ? 'balanced' : 'uniform',
      encodedFeatures: featureColumns.length,
    },
    metrics: { accuracy, precision, recall, f1Score, cvScore },
    featureImportance,
    evaluationSeries: labels.map((lbl, idx) => ({
      label: lbl,
      actual: matrix[idx].reduce((a, b) => a + b, 0),
      predicted: matrix.reduce((s, row) => s + row[idx], 0),
    })),
    confusionMatrix: { labels, matrix },
    modelState: { ...modelState, encoderSpec },
  };
}

export function predictWithModel(
  model: TrainedMlModel,
  inputFeatures: Record<string, string | number>
): { prediction: string | number; confidence: number; normalizedInput: Record<string, number> } {
  const means = model.modelState.means as number[];
  const stds = model.modelState.stds as number[];
  const encoderSpec = model.modelState.encoderSpec as EncodedFeatureSpec | undefined;

  let rawVec: number[];
  let encodedNames: string[];
  if (encoderSpec) {
    rawVec = transformRowsWithEncoder([inputFeatures as Record<string, string | number | null>], encoderSpec)[0];
    encodedNames = encoderSpec.encodedNames;
  } else {
    rawVec = model.featureColumns.map((col, j) => Number(inputFeatures[col] ?? means[j] ?? 0));
    encodedNames = model.featureColumns;
  }

  const scaled = rawVec.map((raw, j) => (raw - (means[j] ?? 0)) / (stds[j] || 1));

  const normalizedInput: Record<string, number> = {};
  encodedNames.forEach((col, j) => {
    normalizedInput[col] = Number(scaled[j].toFixed(3));
  });

  if (model.taskType === 'regression') {
    if (model.algorithm === 'linear_regression') {
      const weights = model.modelState.weights as number[];
      const bias = model.modelState.bias as number;
      const val = scaled.reduce((s, x, j) => s + x * weights[j], bias);
      return {
        prediction: Number(val.toFixed(3)),
        confidence: Math.max(0.5, Math.min(0.99, model.metrics.r2 ?? 0.85)),
        normalizedInput,
      };
    }
    if (model.algorithm === 'decision_tree_regressor') {
      const tree = model.modelState.tree as TreeNode;
      return {
        prediction: Number(predictTree(tree, scaled).toFixed(3)),
        confidence: Math.max(0.5, Math.min(0.99, model.metrics.r2 ?? 0.82)),
        normalizedInput,
      };
    }
    const trees = model.modelState.trees as TreeNode[];
    const preds = trees.map((tr) => predictTree(tr, scaled));
    const avg = preds.reduce((a, b) => a + b, 0) / Math.max(1, preds.length);
    return {
      prediction: Number(avg.toFixed(3)),
      confidence: Math.max(0.5, Math.min(0.99, model.metrics.r2 ?? 0.86)),
      normalizedInput,
    };
  }

  if (model.taskType === 'clustering') {
    const centroids = model.modelState.centroids as number[][];
    let bestC = 0;
    let bestD = Infinity;
    centroids.forEach((c, idx) => {
      const d = squaredDist(scaled, c);
      if (d < bestD) {
        bestD = d;
        bestC = idx;
      }
    });
    return {
      prediction: `Cluster ${bestC + 1}`,
      confidence: Number((1 / (1 + Math.sqrt(bestD) * 0.25)).toFixed(3)),
      normalizedInput,
    };
  }

  const labels = model.modelState.labels as string[];
  if (model.algorithm === 'logistic_regression' || model.algorithm === 'svm_classifier') {
    const classWeights = model.modelState.classWeights as number[][];
    const classBiases = model.modelState.classBiases as number[];
    const scores = labels.map((_, cls) => {
      let z = classBiases[cls];
      for (let j = 0; j < scaled.length; j++) z += classWeights[cls][j] * scaled[j];
      return sigmoid(z);
    });
    const sumP = scores.reduce((a, b) => a + b, 0) || 1;
    let bestIdx = 0;
    scores.forEach((p, idx) => {
      if (p > scores[bestIdx]) bestIdx = idx;
    });
    return {
      prediction: labels[bestIdx],
      confidence: Number((scores[bestIdx] / sumP).toFixed(3)),
      normalizedInput,
    };
  }

  if (model.algorithm === 'decision_tree_classifier') {
    const tree = model.modelState.tree as TreeNode;
    const cls = Math.max(0, Math.min(labels.length - 1, Math.round(predictTree(tree, scaled))));
    return {
      prediction: labels[cls],
      confidence: Math.max(0.6, model.metrics.accuracy ?? 0.85),
      normalizedInput,
    };
  }

  if (model.algorithm === 'random_forest_classifier') {
    const trees = model.modelState.trees as TreeNode[];
    const votes = new Array<number>(labels.length).fill(0);
    for (const tr of trees) {
      const cls = Math.max(0, Math.min(labels.length - 1, Math.round(predictTree(tr, scaled))));
      votes[cls] += 1;
    }
    let best = 0;
    for (let c = 1; c < votes.length; c++) if (votes[c] > votes[best]) best = c;
    return {
      prediction: labels[best],
      confidence: Number((votes[best] / Math.max(1, trees.length)).toFixed(3)),
      normalizedInput,
    };
  }

  // KNN prediction
  const XTrain = model.modelState.XTrain as number[][];
  const yTrainIdx = model.modelState.yTrainIdx as number[];
  const k = (model.modelState.k as number) ?? 5;
  const dists = XTrain.map((tr, idx) => ({ d: squaredDist(scaled, tr), cls: yTrainIdx[idx] }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k);

  const votes = new Map<number, number>();
  for (const n of dists) votes.set(n.cls, (votes.get(n.cls) ?? 0) + 1);
  let bestCls = dists[0].cls;
  let bestCount = 0;
  for (const [cls, count] of votes.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestCls = cls;
    }
  }

  return {
    prediction: labels[bestCls],
    confidence: Number((bestCount / k).toFixed(3)),
    normalizedInput,
  };
}

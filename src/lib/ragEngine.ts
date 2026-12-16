import type {
  RagChunk,
  RagChunkDistribution,
  RagCitation,
  RagCollectionStat,
  RagDocument,
  RagEmbeddingCluster,
  RagEmbeddingPoint,
  RagEmbeddingProjection,
  RagEmbeddingStats,
  RagRetrievedChunk,
} from '../types/hub';
import { inspectAndSanitizeRagText } from './security';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'how', 'when', 'where', 'who', 'why', 'which', 'this',
  'these', 'those', 'can', 'does', 'do', 'or', 'not', 'but', 'if', 'into',
]);

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_.\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

/**
 * Sentence-aware recursive character chunker with configurable chunkSize and overlap.
 */
export function chunkDocumentText(options: {
  documentId: string;
  documentTitle: string;
  collection: string;
  content: string;
  chunkSize?: number;
  chunkOverlap?: number;
}): { chunks: RagChunk[]; injectionWarnings: number } {
  const chunkSize = Math.max(150, Math.min(2000, options.chunkSize ?? 520));
  const chunkOverlap = Math.max(0, Math.min(Math.floor(chunkSize / 2), options.chunkOverlap ?? 80));
  const cleaned = normalizeText(options.content);

  if (!cleaned) {
    return { chunks: [], injectionWarnings: 0 };
  }

  // Split by paragraph boundaries first, then fall back to sentences/windows
  const paragraphs = cleaned.split(/\n\n+/);
  const rawSegments: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    if ((buffer + '\n\n' + para).trim().length <= chunkSize) {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    } else {
      if (buffer) {
        rawSegments.push(buffer.trim());
      }
      if (para.length <= chunkSize) {
        buffer = para;
      } else {
        // Slice long paragraphs cleanly on sentence or space boundaries
        let start = 0;
        while (start < para.length) {
          let end = Math.min(start + chunkSize, para.length);
          if (end < para.length) {
            const lastPeriod = para.lastIndexOf('. ', end);
            const lastSpace = para.lastIndexOf(' ', end);
            if (lastPeriod > start + chunkSize * 0.5) {
              end = lastPeriod + 1;
            } else if (lastSpace > start + chunkSize * 0.5) {
              end = lastSpace;
            }
          }
          rawSegments.push(para.slice(start, end).trim());
          if (end >= para.length) {
            break;
          }
          const step = Math.max(1, end - start - chunkOverlap);
          start += step;
        }
        buffer = '';
      }
    }
  }
  if (buffer.trim()) {
    rawSegments.push(buffer.trim());
  }

  // Add overlap prefix from previous chunk when paragraph splitting jumped cleanly
  const chunks: RagChunk[] = [];
  let injectionWarnings = 0;

  for (let i = 0; i < rawSegments.length; i++) {
    let segmentText = rawSegments[i];
    if (i > 0 && chunkOverlap > 0 && !segmentText.startsWith(rawSegments[i - 1].slice(-Math.min(25, chunkOverlap)))) {
      const prevTail = rawSegments[i - 1].slice(-chunkOverlap).trim();
      if (prevTail && segmentText.length + prevTail.length < chunkSize + chunkOverlap + 40) {
        segmentText = `${prevTail} ${segmentText}`;
      }
    }

    const safety = inspectAndSanitizeRagText(segmentText);
    if (safety.flagged) {
      injectionWarnings += safety.matchedCount;
    }

    chunks.push({
      id: `${options.documentId}_chunk_${i}`,
      documentId: options.documentId,
      documentTitle: options.documentTitle,
      collection: options.collection,
      chunkIndex: i,
      pageNumber: Math.floor(i / 2) + 1,
      text: safety.sanitizedText,
      tokenCount: Math.max(1, Math.round(safety.sanitizedText.split(/\s+/).length * 1.3)),
      embedding: computeDeterministicEmbedding(safety.sanitizedText),
      embeddingProvider: 'local-hash',
      injectionFlagged: safety.flagged,
    });
  }

  return { chunks, injectionWarnings };
}

/**
 * Lightweight 64-dim deterministic semantic hash-embedding fallback for offline/unit-test use
 * when live Gemini embeddings are unavailable. Preserves lexical & bigram cosine geometry.
 */
export function computeDeterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenize(text);
  if (tokens.length === 0) return vec;

  const features: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    features.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  // Add character 4-grams for morphological similarity (e.g. "embed" vs "embedding")
  for (const token of tokens) {
    if (token.length >= 5) {
      features.push(token.slice(0, 5));
    }
  }

  for (const feat of features) {
    let hash = 2166136261;
    for (let i = 0; i < feat.length; i++) {
      hash ^= feat.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (norm === 0) return vec;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * BM25 okapi scoring over candidate chunks.
 */
export function computeBm25Scores(query: string, chunks: RagChunk[]): Map<string, number> {
  const scores = new Map<string, number>();
  if (chunks.length === 0) return scores;

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    for (const c of chunks) scores.set(c.id, 0);
    return scores;
  }

  const k1 = 1.5;
  const b = 0.75;
  const docTokensList = chunks.map((c) => tokenize(c.text));
  const avgDocLen =
    docTokensList.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, chunks.length);

  // Document frequency per query token
  const df = new Map<string, number>();
  for (const qt of new Set(queryTokens)) {
    let count = 0;
    for (const docToks of docTokensList) {
      if (docToks.includes(qt)) count++;
    }
    df.set(qt, count);
  }

  const N = chunks.length;
  chunks.forEach((chunk, idx) => {
    const docToks = docTokensList[idx];
    const docLen = docToks.length || 1;
    const tfMap = new Map<string, number>();
    for (const t of docToks) {
      tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    }

    let score = 0;
    for (const qt of queryTokens) {
      const freq = tfMap.get(qt) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const num = freq * (k1 + 1);
      const den = freq + k1 * (1 - b + (b * docLen) / Math.max(1, avgDocLen));
      score += idf * (num / den);
    }
    scores.set(chunk.id, score);
  });

  // Normalize BM25 scores into [0, 1]
  const maxScore = Math.max(0.0001, ...Array.from(scores.values()));
  for (const [id, val] of scores.entries()) {
    scores.set(id, Number((val / maxScore).toFixed(4)));
  }

  return scores;
}

/**
 * Lightweight query rewriter expanding common ML/MCP/RAG acronyms for improved recall.
 */
export function rewriteRagQuery(query: string): string {
  const expansions: Record<string, string> = {
    rag: 'Retrieval-Augmented Generation',
    bm25: 'BM25 lexical search',
    rbac: 'permission access control',
  };
  let rewritten = query.trim();
  for (const [key, phrase] of Object.entries(expansions)) {
    const regex = new RegExp(`(?<![-\\w])${key}(?![-\\w])`, 'i');
    if (regex.test(rewritten) && !rewritten.toLowerCase().includes(phrase.toLowerCase())) {
      rewritten = `${rewritten} (${phrase})`;
    }
  }
  return rewritten;
}

/**
 * Hybrid retrieval combining Semantic Vector Similarity + BM25 via Reciprocal Rank Fusion (RRF),
 * followed by Cross-Encoder style pairwise query-chunk coverage reranking.
 */
export function hybridRetrieveAndRerank(options: {
  query: string;
  chunks: RagChunk[];
  queryEmbedding?: number[];
  queryGeminiEmbedding?: number[] | null;
  collectionFilter?: string;
  topK?: number;
  mode?: 'hybrid' | 'semantic' | 'bm25';
}): RagRetrievedChunk[] {
  const mode = options.mode ?? 'hybrid';
  const topK = Math.max(1, Math.min(12, options.topK ?? 4));
  const candidates =
    options.collectionFilter && options.collectionFilter !== 'all'
      ? options.chunks.filter((c) => c.collection === options.collectionFilter)
      : options.chunks;

  if (candidates.length === 0) return [];

  const rewritten = rewriteRagQuery(options.query);
  const originalQueryTokens = new Set(tokenize(options.query));
  const localQueryVec =
    options.queryEmbedding && options.queryEmbedding.length > 0
      ? options.queryEmbedding
      : computeDeterministicEmbedding(rewritten);
  const geminiQueryVec =
    options.queryGeminiEmbedding && options.queryGeminiEmbedding.length > 0
      ? options.queryGeminiEmbedding
      : null;

  const bm25Scores = computeBm25Scores(options.query, candidates);

  // Compute semantic cosine score in matching vector space (Gemini Embedding 2 when available, else local hash)
  const scored = candidates.map((chunk) => {
    let rawCosine = 0;
    if (
      geminiQueryVec &&
      chunk.geminiEmbedding &&
      chunk.geminiEmbedding.length === geminiQueryVec.length
    ) {
      rawCosine = cosineSimilarity(geminiQueryVec, chunk.geminiEmbedding);
    } else {
      const chunkVec =
        chunk.embedding && chunk.embedding.length === localQueryVec.length
          ? chunk.embedding
          : computeDeterministicEmbedding(chunk.text, localQueryVec.length);
      rawCosine = cosineSimilarity(localQueryVec, chunkVec);
    }
    const semanticScore = Number(Math.max(0, Math.min(1, (rawCosine + 1) / 2)).toFixed(4));
    const bm25Score = bm25Scores.get(chunk.id) ?? 0;
    return { chunk, semanticScore, bm25Score };
  });

  // Reciprocal Rank Fusion (RRF)
  const semanticRanked = [...scored].sort((a, b) => b.semanticScore - a.semanticScore);
  const bm25Ranked = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);

  const rrfK = 25;
  const rrfMap = new Map<string, number>();

  semanticRanked.forEach((item, rank) => {
    const weight = mode === 'bm25' ? 0 : mode === 'semantic' ? 1 : 0.45;
    rrfMap.set(item.chunk.id, (rrfMap.get(item.chunk.id) ?? 0) + weight / (rrfK + rank + 1));
  });

  bm25Ranked.forEach((item, rank) => {
    const weight = mode === 'semantic' ? 0 : mode === 'bm25' ? 1 : 0.55;
    rrfMap.set(item.chunk.id, (rrfMap.get(item.chunk.id) ?? 0) + weight / (rrfK + rank + 1));
  });

  const maxRrf = Math.max(0.0001, ...Array.from(rrfMap.values()));

  // Cross-encoder style rerank: combines normalized RRF + original query term coverage + BM25 precision
  const results: RagRetrievedChunk[] = scored.map(({ chunk, semanticScore, bm25Score }) => {
    const hybridScore = Number(((rrfMap.get(chunk.id) ?? 0) / maxRrf).toFixed(4));
    const chunkTokens = new Set(tokenize(`${chunk.documentTitle} ${chunk.text}`));
    let matchedTerms = 0;
    for (const qt of originalQueryTokens) {
      if (chunkTokens.has(qt)) matchedTerms++;
    }
    const coverage = originalQueryTokens.size > 0 ? matchedTerms / originalQueryTokens.size : 0;
    const exactPhraseBonus = chunk.text.toLowerCase().includes(options.query.toLowerCase().trim())
      ? 0.14
      : 0;
    const rerankScore = Number(
      Math.min(
        0.99,
        Math.max(
          0.05,
          hybridScore * 0.42 + coverage * 0.34 + bm25Score * 0.14 + semanticScore * 0.1 + exactPhraseBonus
        )
      ).toFixed(4)
    );

    return {
      chunk,
      semanticScore,
      bm25Score,
      hybridScore,
      rerankScore,
    };
  });

  return results.sort((a, b) => b.rerankScore - a.rerankScore).slice(0, topK);
}

export function buildCitations(retrieved: RagRetrievedChunk[]): RagCitation[] {
  return retrieved.map((item, idx) => ({
    citationIndex: idx + 1,
    documentId: item.chunk.documentId,
    documentTitle: item.chunk.documentTitle,
    chunkIndex: item.chunk.chunkIndex,
    pageNumber: item.chunk.pageNumber,
    rerankScore: item.rerankScore,
    excerpt:
      item.chunk.text.length > 220
        ? `${item.chunk.text.slice(0, 220).trim()}...`
        : item.chunk.text,
  }));
}

export function createRagDocumentRecord(options: {
  id: string;
  title: string;
  filename: string;
  format: RagDocument['format'];
  collection: string;
  content: string;
  chunkSize?: number;
  chunkOverlap?: number;
}): { document: RagDocument; chunks: RagChunk[] } {
  const chunkSize = options.chunkSize ?? 520;
  const chunkOverlap = options.chunkOverlap ?? 80;
  const { chunks, injectionWarnings } = chunkDocumentText({
    documentId: options.id,
    documentTitle: options.title,
    collection: options.collection,
    content: options.content,
    chunkSize,
    chunkOverlap,
  });

  const document: RagDocument = {
    id: options.id,
    title: options.title,
    filename: options.filename,
    format: options.format,
    collection: options.collection,
    uploadedAt: new Date().toISOString(),
    charCount: options.content.length,
    chunkCount: chunks.length,
    chunkSize,
    chunkOverlap,
    content: options.content,
    injectionWarnings,
  };

  return { document, chunks };
}

const CLUSTER_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed'];

function projectVectorDeterministic2D(vec: number[]): [number, number] {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < vec.length; i++) {
    sx += vec[i] * Math.cos(i * 0.61803398875);
    sy += vec[i] * Math.sin(i * 1.41421356237);
  }
  return [sx, sy];
}

function powerPca2D(vectors: number[][]): [number, number][] {
  if (vectors.length === 0) return [];
  if (vectors.length === 1) return [[0, 0]];
  const dims = vectors[0].length;
  const mean = new Array<number>(dims).fill(0);
  for (const v of vectors) {
    for (let d = 0; d < dims; d++) mean[d] += v[d];
  }
  for (let d = 0; d < dims; d++) mean[d] /= vectors.length;

  const centered = vectors.map((v) => v.map((val, d) => val - mean[d]));

  const runAxis = (orthogonalTo?: number[]): number[] => {
    const axis = new Array<number>(dims);
    for (let d = 0; d < dims; d++) {
      axis[d] = Math.cos((d + 1) * (orthogonalTo ? 1.732 : 0.618));
    }
    const normalize = (arr: number[]) => {
      const norm = Math.sqrt(arr.reduce((s, x) => s + x * x, 0)) || 1;
      for (let i = 0; i < arr.length; i++) arr[i] /= norm;
    };
    normalize(axis);

    for (let iter = 0; iter < 6; iter++) {
      const next = new Array<number>(dims).fill(0);
      for (const row of centered) {
        let dot = 0;
        for (let d = 0; d < dims; d++) dot += row[d] * axis[d];
        for (let d = 0; d < dims; d++) next[d] += row[d] * dot;
      }
      if (orthogonalTo) {
        let proj = 0;
        for (let d = 0; d < dims; d++) proj += next[d] * orthogonalTo[d];
        for (let d = 0; d < dims; d++) next[d] -= proj * orthogonalTo[d];
      }
      normalize(next);
      for (let d = 0; d < dims; d++) axis[d] = next[d];
    }
    return axis;
  };

  const pc1 = runAxis();
  const pc2 = runAxis(pc1);

  return centered.map((row) => {
    let x = 0;
    let y = 0;
    for (let d = 0; d < dims; d++) {
      x += row[d] * pc1[d];
      y += row[d] * pc2[d];
    }
    return [x, y];
  });
}

export function computeEmbeddingProjection(chunks: RagChunk[]): RagEmbeddingProjection {
  if (chunks.length === 0) {
    return { clusters: [], points: [], projectionMethod: 'PCA-2D + K-Means' };
  }

  const activeItems = chunks.map((chunk) => {
    const hasGemini = Boolean(chunk.geminiEmbedding && chunk.geminiEmbedding.length > 0);
    const vec = hasGemini
      ? chunk.geminiEmbedding!
      : chunk.embedding && chunk.embedding.length > 0
        ? chunk.embedding
        : computeDeterministicEmbedding(chunk.text);
    return {
      chunk,
      vec,
      dimensions: vec.length,
      provider: (hasGemini ? 'gemini-embedding-2' : 'local-hash') as
        | 'gemini-embedding-2'
        | 'local-hash',
    };
  });

  // Use PCA over the majority vector dimension for crisp geometric separation
  const dimCounts = new Map<number, number>();
  for (const item of activeItems) {
    dimCounts.set(item.dimensions, (dimCounts.get(item.dimensions) ?? 0) + 1);
  }
  let primaryDim = activeItems[0].dimensions;
  let bestCount = -1;
  for (const [dim, cnt] of dimCounts.entries()) {
    if (cnt > bestCount) {
      bestCount = cnt;
      primaryDim = dim;
    }
  }

  const primaryIndices: number[] = [];
  const primaryVectors: number[][] = [];
  activeItems.forEach((item, idx) => {
    if (item.dimensions === primaryDim) {
      primaryIndices.push(idx);
      primaryVectors.push(item.vec);
    }
  });

  const coords: [number, number][] = activeItems.map((item) =>
    projectVectorDeterministic2D(item.vec)
  );
  const pcaCoords = powerPca2D(primaryVectors);
  primaryIndices.forEach((origIdx, pcaIdx) => {
    coords[origIdx] = pcaCoords[pcaIdx];
  });

  // Normalize coordinates symmetrically to [-1, 1]
  const maxAbsX = Math.max(0.0001, ...coords.map(([x]) => Math.abs(x)));
  const maxAbsY = Math.max(0.0001, ...coords.map(([, y]) => Math.abs(y)));
  const normCoords: [number, number][] = coords.map(([x, y]) => [
    Number((x / maxAbsX).toFixed(3)),
    Number((y / maxAbsY).toFixed(3)),
  ]);

  // Deterministic K-Means clustering on 2D embedding coordinates
  const uniqueCols = new Set(activeItems.map((i) => i.chunk.collection)).size;
  const k = Math.min(4, Math.max(1, Math.min(activeItems.length, Math.max(2, uniqueCols))));

  const centroids: [number, number][] = [normCoords[0]];
  while (centroids.length < k) {
    let farthestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < normCoords.length; i++) {
      let minD = Infinity;
      for (const c of centroids) {
        const d = (normCoords[i][0] - c[0]) ** 2 + (normCoords[i][1] - c[1]) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        farthestIdx = i;
      }
    }
    centroids.push([...normCoords[farthestIdx]]);
  }

  const assignments = new Array<number>(activeItems.length).fill(0);
  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < normCoords.length; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (normCoords[i][0] - centroids[c][0]) ** 2 + (normCoords[i][1] - centroids[c][1]) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
    }

    for (let c = 0; c < k; c++) {
      let sx = 0;
      let sy = 0;
      let cnt = 0;
      for (let i = 0; i < normCoords.length; i++) {
        if (assignments[i] === c) {
          sx += normCoords[i][0];
          sy += normCoords[i][1];
          cnt++;
        }
      }
      if (cnt > 0) {
        centroids[c] = [sx / cnt, sy / cnt];
      }
    }
  }

  // Build cluster metadata + keywords + per-cluster token length distribution
  const clusters: RagEmbeddingCluster[] = [];
  const clusterLabels = new Map<number, string>();

  for (let c = 0; c < k; c++) {
    const memberIndices = assignments
      .map((cid, idx) => (cid === c ? idx : -1))
      .filter((idx) => idx >= 0);
    if (memberIndices.length === 0) continue;

    const colFreq = new Map<string, number>();
    const kwFreq = new Map<string, number>();
    const dimSet = new Set<number>();
    let sumTok = 0;
    let minTok = Infinity;
    let maxTok = 0;

    const tokenDistribution = [
      { range: '0–39 tok', count: 0 },
      { range: '40–79 tok', count: 0 },
      { range: '80–119 tok', count: 0 },
      { range: '120+ tok', count: 0 },
    ];

    for (const idx of memberIndices) {
      const { chunk, dimensions } = activeItems[idx];
      dimSet.add(dimensions);
      colFreq.set(chunk.collection, (colFreq.get(chunk.collection) ?? 0) + 1);
      sumTok += chunk.tokenCount;
      if (chunk.tokenCount < minTok) minTok = chunk.tokenCount;
      if (chunk.tokenCount > maxTok) maxTok = chunk.tokenCount;

      if (chunk.tokenCount < 40) tokenDistribution[0].count += 1;
      else if (chunk.tokenCount < 80) tokenDistribution[1].count += 1;
      else if (chunk.tokenCount < 120) tokenDistribution[2].count += 1;
      else tokenDistribution[3].count += 1;

      for (const tok of tokenize(chunk.text)) {
        if (tok.length >= 4 && !/^\d+$/.test(tok)) {
          kwFreq.set(tok, (kwFreq.get(tok) ?? 0) + 1);
        }
      }
    }

    let dominantCollection = activeItems[memberIndices[0]].chunk.collection;
    let maxColCnt = -1;
    for (const [col, cnt] of colFreq.entries()) {
      if (cnt > maxColCnt) {
        maxColCnt = cnt;
        dominantCollection = col;
      }
    }

    const topKeywords = Array.from(kwFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([kw]) => kw);

    const displayIdx = clusters.length + 1;
    const label = `Cluster ${displayIdx} (${topKeywords.slice(0, 2).join(' / ') || dominantCollection})`;
    clusterLabels.set(c, label);

    clusters.push({
      clusterId: c,
      label,
      color: CLUSTER_COLORS[(displayIdx - 1) % CLUSTER_COLORS.length],
      dominantCollection,
      embeddingDimensions: Array.from(dimSet).sort((a, b) => b - a),
      chunkCount: memberIndices.length,
      avgTokens: Math.round(sumTok / memberIndices.length),
      minTokens: minTok === Infinity ? 0 : minTok,
      maxTokens: maxTok,
      topKeywords,
      tokenDistribution,
    });
  }

  const points: RagEmbeddingPoint[] = activeItems.map((item, idx) => {
    const cid = assignments[idx];
    return {
      chunkId: item.chunk.id,
      documentId: item.chunk.documentId,
      documentTitle: item.chunk.documentTitle,
      collection: item.chunk.collection,
      chunkIndex: item.chunk.chunkIndex,
      clusterId: cid,
      clusterLabel: clusterLabels.get(cid) || `Cluster ${cid + 1}`,
      x: normCoords[idx][0],
      y: normCoords[idx][1],
      dimensions: item.dimensions,
      embeddingProvider: item.provider,
      tokenCount: item.chunk.tokenCount,
      charCount: item.chunk.text.length,
      text: item.chunk.text,
    };
  });

  return {
    clusters,
    points,
    projectionMethod: `PCA-2D (${primaryDim}d) + K-Means (k=${clusters.length})`,
  };
}

export function computeRagAnalytics(
  documents: RagDocument[],
  chunks: RagChunk[],
  vectorStoreBackend = 'Hybrid JSON + Gemini Vector Index'
): {
  collectionStats: RagCollectionStat[];
  embeddingStats: RagEmbeddingStats;
  chunkDistribution: RagChunkDistribution;
  embeddingProjection: RagEmbeddingProjection;
} {
  const collectionMap = new Map<
    string,
    {
      collection: string;
      documentCount: number;
      chunkCount: number;
      totalTokens: number;
      totalChars: number;
      geminiEmbeddedChunks: number;
      localHashChunks: number;
      injectionWarnings: number;
    }
  >();

  for (const doc of documents) {
    const entry = collectionMap.get(doc.collection) ?? {
      collection: doc.collection,
      documentCount: 0,
      chunkCount: 0,
      totalTokens: 0,
      totalChars: 0,
      geminiEmbeddedChunks: 0,
      localHashChunks: 0,
      injectionWarnings: 0,
    };
    entry.documentCount += 1;
    entry.totalChars += doc.charCount;
    entry.injectionWarnings += doc.injectionWarnings;
    collectionMap.set(doc.collection, entry);
  }

  let geminiChunkCount = 0;
  let geminiDimensions = 3072;
  let geminiDimDetected = false;
  let localHashDimensions = 64;
  let localDimDetected = false;

  const docChunkStats = new Map<
    string,
    { chunks: number; totalTokens: number; geminiChunks: number }
  >();

  const buckets = [
    { range: '0–39 tok', count: 0 },
    { range: '40–79 tok', count: 0 },
    { range: '80–119 tok', count: 0 },
    { range: '120+ tok', count: 0 },
  ];

  for (const chunk of chunks) {
    const hasGemini = Boolean(chunk.geminiEmbedding && chunk.geminiEmbedding.length > 0);
    if (hasGemini) {
      geminiChunkCount += 1;
      if (!geminiDimDetected && chunk.geminiEmbedding) {
        geminiDimensions = chunk.geminiEmbedding.length;
        geminiDimDetected = true;
      }
    } else if (!localDimDetected && chunk.embedding && chunk.embedding.length > 0) {
      localHashDimensions = chunk.embedding.length;
      localDimDetected = true;
    }

    const colEntry = collectionMap.get(chunk.collection) ?? {
      collection: chunk.collection,
      documentCount: 0,
      chunkCount: 0,
      totalTokens: 0,
      totalChars: 0,
      geminiEmbeddedChunks: 0,
      localHashChunks: 0,
      injectionWarnings: 0,
    };
    colEntry.chunkCount += 1;
    colEntry.totalTokens += chunk.tokenCount;
    if (hasGemini) {
      colEntry.geminiEmbeddedChunks += 1;
    } else {
      colEntry.localHashChunks += 1;
    }
    collectionMap.set(chunk.collection, colEntry);

    const dStat = docChunkStats.get(chunk.documentId) ?? {
      chunks: 0,
      totalTokens: 0,
      geminiChunks: 0,
    };
    dStat.chunks += 1;
    dStat.totalTokens += chunk.tokenCount;
    if (hasGemini) dStat.geminiChunks += 1;
    docChunkStats.set(chunk.documentId, dStat);

    if (chunk.tokenCount < 40) buckets[0].count += 1;
    else if (chunk.tokenCount < 80) buckets[1].count += 1;
    else if (chunk.tokenCount < 120) buckets[2].count += 1;
    else buckets[3].count += 1;
  }

  const collectionStats: RagCollectionStat[] = Array.from(collectionMap.values()).map((c) => ({
    ...c,
    avgChunkTokens: c.chunkCount > 0 ? Math.round(c.totalTokens / c.chunkCount) : 0,
  }));

  const localHashChunkCount = Math.max(0, chunks.length - geminiChunkCount);

  const byDocument = documents.map((doc) => {
    const stat = docChunkStats.get(doc.id) ?? { chunks: doc.chunkCount, totalTokens: 0, geminiChunks: 0 };
    const words = doc.title.split(/\s+/);
    const shortTitle =
      words.length > 3 ? `${words.slice(0, 3).join(' ')}…` : doc.title;
    return {
      documentId: doc.id,
      title: doc.title,
      shortTitle,
      collection: doc.collection,
      chunks: stat.chunks,
      avgTokens: stat.chunks > 0 ? Math.round(stat.totalTokens / stat.chunks) : 0,
      geminiChunks: stat.geminiChunks,
    };
  });

  return {
    collectionStats,
    embeddingStats: {
      geminiChunkCount,
      geminiDimensions,
      localHashChunkCount,
      localHashDimensions,
      activeEmbeddingModel: geminiChunkCount > 0 ? 'gemini-embedding-2' : 'local-hybrid-hash',
      vectorStoreBackend,
    },
    chunkDistribution: {
      byDocument,
      tokenLengthBuckets: buckets,
    },
    embeddingProjection: computeEmbeddingProjection(chunks),
  };
}


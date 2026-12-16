import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { FilePlus2, Search, ShieldCheck, Sparkles, Trash2, Upload } from 'lucide-react';
import { hubApi } from '../services/api';
import type {
  RagChunkDistribution,
  RagCollectionStat,
  RagDocument,
  RagEmbeddingPoint,
  RagEmbeddingProjection,
  RagEmbeddingStats,
  RagQueryResponse,
} from '../types/hub';

export function RagKnowledgeCenter() {
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [collections, setCollections] = useState<string[]>([]);
  const [collectionStats, setCollectionStats] = useState<RagCollectionStat[]>([]);
  const [embeddingStats, setEmbeddingStats] = useState<RagEmbeddingStats | null>(null);
  const [chunkDistribution, setChunkDistribution] = useState<RagChunkDistribution | null>(null);
  const [embeddingProjection, setEmbeddingProjection] = useState<RagEmbeddingProjection | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<number | 'all'>('all');
  const [selectedPointChunkId, setSelectedPointChunkId] = useState<string | null>(null);
  const [selectedCollection, setSelectedCollection] = useState('all');
  const [reembedding, setReembedding] = useState(false);

  // Query state
  const [query, setQuery] = useState(
    'How does ML-MCP HUB prevent prompt injection and path traversal?'
  );
  const [retrievalMode, setRetrievalMode] = useState<'hybrid' | 'semantic' | 'bm25'>('hybrid');
  const [topK, setTopK] = useState(4);
  const [querying, setQuerying] = useState(false);
  const [ragResult, setRagResult] = useState<RagQueryResponse | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Ingestion form state
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docFilename, setDocFilename] = useState('');
  const [docCollection, setDocCollection] = useState('custom');
  const [docContent, setDocContent] = useState('');
  const [chunkSize, setChunkSize] = useState(520);
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [ingesting, setIngesting] = useState(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);

  const loadDocuments = async () => {
    const res = await hubApi.getRagDocuments();
    setDocuments(res.documents);
    setTotalChunks(res.totalChunks);
    setCollections(res.collections);
    setCollectionStats(res.collectionStats || []);
    setEmbeddingStats(res.embeddingStats || null);
    setChunkDistribution(res.chunkDistribution || null);
    setEmbeddingProjection(res.embeddingProjection || null);
    if (res.embeddingProjection?.clusters?.[0] && selectedClusterId === 'all') {
      setSelectedClusterId(res.embeddingProjection.clusters[0].clusterId);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const handleReembedGemini = async () => {
    setReembedding(true);
    setIngestMessage(null);
    try {
      const res = await hubApi.reembedRagGemini();
      setCollectionStats(res.collectionStats || []);
      setEmbeddingStats(res.embeddingStats || null);
      setChunkDistribution(res.chunkDistribution || null);
      setEmbeddingProjection(res.embeddingProjection || null);
      if (res.embeddingProjection?.clusters?.[0]) {
        setSelectedClusterId(res.embeddingProjection.clusters[0].clusterId);
      }
      setIngestMessage(
        res.updatedCount > 0
          ? `Generated ${res.updatedCount} live ${res.embeddingStats.geminiDimensions}d Gemini embeddings in ${res.latencyMs} ms.`
          : 'All indexed chunks already have active Gemini embeddings.'
      );
    } catch (err) {
      setIngestMessage(err instanceof Error ? err.message : 'Gemini re-embedding failed.');
    } finally {
      setReembedding(false);
    }
  };

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setDocFilename(file.name);
    if (!docTitle) {
      setDocTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocContent(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleIngest = async (e: FormEvent) => {
    e.preventDefault();
    setIngestMessage(null);
    if (!docTitle.trim() || !docContent.trim()) {
      setIngestMessage('Please provide both a document title and text content.');
      return;
    }
    setIngesting(true);
    try {
      const res = await hubApi.addRagDocument({
        title: docTitle.trim(),
        filename: docFilename.trim() || `${docTitle.trim().toLowerCase().replace(/\s+/g, '_')}.md`,
        collection: docCollection.trim() || 'custom',
        content: docContent.trim(),
        chunkSize,
        chunkOverlap,
      });
      setDocTitle('');
      setDocFilename('');
      setDocContent('');
      setShowUploadForm(false);
      setIngestMessage(`Indexed "${res.document.title}" into ${res.chunksAdded} vector chunks.`);
      await loadDocuments();
    } catch (err) {
      setIngestMessage(err instanceof Error ? err.message : 'Document ingestion failed.');
    } finally {
      setIngesting(false);
    }
  };

  const handleDelete = async (doc: RagDocument) => {
    await hubApi.deleteRagDocument(doc.id);
    await loadDocuments();
  };

  const handleQuery = async (e: FormEvent) => {
    e.preventDefault();
    setQueryError(null);
    if (!query.trim()) {
      setQueryError('Enter a natural-language question to search the knowledge base.');
      return;
    }
    setQuerying(true);
    try {
      const res = await hubApi.queryRag({
        query: query.trim(),
        collection: selectedCollection,
        topK,
        mode: retrievalMode,
      });
      setRagResult(res);
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : 'RAG retrieval failed.');
    } finally {
      setQuerying(false);
    }
  };

  const totalTokens = collectionStats.reduce((sum, c) => sum + c.totalTokens, 0);
  const avgChunkTokens = totalChunks > 0 ? Math.round(totalTokens / totalChunks) : 0;
  const totalInjections = collectionStats.reduce((sum, c) => sum + c.injectionWarnings, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            {documents.length} Indexed Documents · {totalChunks} Vector Chunks · {collections.length} Collections
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            RAG Knowledge Center
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {embeddingStats && embeddingStats.localHashChunkCount > 0 && (
            <button
              type="button"
              onClick={handleReembedGemini}
              disabled={reembedding}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>
                {reembedding
                  ? 'Embedding with Gemini...'
                  : `Embed ${embeddingStats.localHashChunkCount} Chunk(s) with Gemini`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowUploadForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{showUploadForm ? 'Close Ingestion Form' : 'Ingest New Document'}</span>
          </button>
        </div>
      </div>

      {ingestMessage && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-lg text-xs font-medium">
          {ingestMessage}
        </div>
      )}

      {/* Collection & Embedding Dimension KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Active Collections</p>
          <p className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {collections.length}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {documents.length} documents · {collectionStats.reduce((s, c) => s + c.totalChars, 0).toLocaleString()} chars
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Indexed Vector Chunks</p>
          <p className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {totalChunks}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Avg {avgChunkTokens} tokens/chunk · {totalTokens.toLocaleString()} total tokens
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Embedding Dimensions</p>
          <p className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {embeddingStats
              ? embeddingStats.geminiChunkCount > 0
                ? `${embeddingStats.geminiDimensions}d`
                : `${embeddingStats.localHashDimensions}d / ${embeddingStats.geminiDimensions}d`
              : '—'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {embeddingStats
              ? `${embeddingStats.geminiChunkCount} gemini-embedding-2 · ${embeddingStats.localHashChunkCount} local-hash`
              : 'Loading vector metrics...'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Index Backend & Guardrails</p>
          <p className="text-sm font-semibold text-slate-900 pt-1">
            {embeddingStats?.vectorStoreBackend || 'Hybrid Vector Index'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {totalInjections} sanitized injection alerts · RRF + Reranker
          </p>
        </div>
      </div>

      {/* Collapsible Ingestion Panel */}
      {showUploadForm && (
        <form
          onSubmit={handleIngest}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Document Ingestion & Chunking Pipeline
            </h2>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Load .md / .txt / .csv File</span>
              <input
                type="file"
                accept=".md,.txt,.csv,.json"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label htmlFor="rag-doc-title" className="text-xs font-medium text-slate-700">
                Document Title
              </label>
              <input
                id="rag-doc-title"
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g., Phase 2 ChromaDB Runbook"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rag-doc-collection" className="text-xs font-medium text-slate-700">
                Collection
              </label>
              <input
                id="rag-doc-collection"
                type="text"
                value={docCollection}
                onChange={(e) => setDocCollection(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="rag-chunk-size" className="text-xs font-medium text-slate-700">
                  Chunk Size
                </label>
                <input
                  id="rag-chunk-size"
                  type="number"
                  min={150}
                  max={2000}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rag-chunk-overlap" className="text-xs font-medium text-slate-700">
                  Overlap
                </label>
                <input
                  id="rag-chunk-overlap"
                  type="number"
                  min={0}
                  max={400}
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rag-doc-content" className="text-xs font-medium text-slate-700">
              Document Text Content
            </label>
            <textarea
              id="rag-doc-content"
              rows={5}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              placeholder="Paste technical documentation, notes, or CSV text to clean, chunk, scan for prompt injections, and index..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUploadForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={ingesting}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {ingesting ? 'Indexing...' : 'Process & Index Document'}
            </button>
          </div>
        </form>
      )}

      {/* Chunk Distribution & Collection Statistics Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Collection Chunk & Token Distribution
              </h2>
              <p className="text-xs text-slate-500">
                Chunk counts and average tokens per chunk across collections
              </p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collectionStats} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                <XAxis dataKey="collection" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar isAnimationActive={false} dataKey="chunkCount" name="Chunks" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar
                  isAnimationActive={false}
                  dataKey="avgChunkTokens"
                  name="Avg Tokens / Chunk"
                  fill="#6366f1"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Chunk Size & Document Vector Distribution
            </h2>
            <p className="text-xs text-slate-500">
              Token length histogram across all {totalChunks} chunks in the RAG store
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chunkDistribution?.tokenLengthBuckets || []}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                  }}
                />
                <Bar isAnimationActive={false} dataKey="count" name="Chunks" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Interactive Embedding Dimension Cluster Explorer */}
      {embeddingProjection && embeddingProjection.clusters.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Embedding Dimension Cluster Explorer
              </h2>
              <p className="text-xs text-slate-500">
                Click any cluster or point in the {embeddingProjection.projectionMethod} projection to inspect its chunk text distribution
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setSelectedClusterId('all');
                  setSelectedPointChunkId(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  selectedClusterId === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({embeddingProjection.points.length})
              </button>
              {embeddingProjection.clusters.map((cluster) => (
                <button
                  key={cluster.clusterId}
                  type="button"
                  onClick={() => {
                    setSelectedClusterId(cluster.clusterId);
                    setSelectedPointChunkId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    selectedClusterId === cluster.clusterId
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cluster.color }}
                  />
                  <span>
                    {cluster.label} · {cluster.chunkCount}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Interactive 2D PCA Cluster Scatter Chart */}
            <div className="xl:col-span-6 space-y-2">
              <div className="h-72 w-full border border-slate-100 rounded-lg p-2 bg-slate-50/40">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name="PC1"
                      domain={[-1.15, 1.15]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name="PC2"
                      domain={[-1.15, 1.15]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <ZAxis type="number" dataKey="tokenCount" range={[70, 220]} name="Tokens" />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const pt = payload[0].payload as RagEmbeddingPoint;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm max-w-xs space-y-1 text-xs">
                            <p className="font-semibold text-slate-900">{pt.clusterLabel}</p>
                            <p className="text-slate-600">
                              {pt.documentTitle} · Chunk #{pt.chunkIndex}
                            </p>
                            <p className="font-mono tabular-nums text-slate-500">
                              {pt.dimensions}d ({pt.embeddingProvider}) · {pt.tokenCount} tokens
                            </p>
                            <p className="text-slate-600 line-clamp-2">{pt.text}</p>
                          </div>
                        );
                      }}
                    />
                    {embeddingProjection.clusters.map((cluster) => {
                      const clusterPoints = embeddingProjection.points.filter(
                        (p) => p.clusterId === cluster.clusterId
                      );
                      const isDimmed =
                        selectedClusterId !== 'all' && selectedClusterId !== cluster.clusterId;
                      return (
                        <Scatter
                          key={cluster.clusterId}
                          name={cluster.label}
                          data={clusterPoints}
                          fill={cluster.color}
                          fillOpacity={isDimmed ? 0.22 : 0.9}
                          cursor="pointer"
                          onClick={(pointData) => {
                            const pt = (pointData?.payload || pointData) as RagEmbeddingPoint | undefined;
                            if (pt && typeof pt.clusterId === 'number') {
                              setSelectedClusterId(pt.clusterId);
                              setSelectedPointChunkId(pt.chunkId);
                            } else {
                              setSelectedClusterId(cluster.clusterId);
                              setSelectedPointChunkId(null);
                            }
                          }}
                        />
                      );
                    })}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-slate-500">
                Point area scales with chunk token count; click any plotted point or cluster tab above to filter the chunk text distribution.
              </p>
            </div>

            {/* Right: Selected Cluster Chunk Text Distribution */}
            <div className="xl:col-span-6 space-y-4">
              {(() => {
                const activeCluster =
                  selectedClusterId === 'all'
                    ? null
                    : embeddingProjection.clusters.find(
                        (c) => c.clusterId === selectedClusterId
                      ) || null;
                const visiblePoints = embeddingProjection.points
                  .filter((p) =>
                    selectedClusterId === 'all' ? true : p.clusterId === selectedClusterId
                  )
                  .sort((a, b) =>
                    a.chunkId === selectedPointChunkId
                      ? -1
                      : b.chunkId === selectedPointChunkId
                        ? 1
                        : a.chunkIndex - b.chunkIndex
                  );
                const bucketSource = activeCluster
                  ? activeCluster.tokenDistribution
                  : chunkDistribution?.tokenLengthBuckets || [];
                const maxBucket = Math.max(1, ...bucketSource.map((b) => b.count));

                return (
                  <>
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {activeCluster ? activeCluster.label : 'All Embedding Clusters'}
                          </p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {activeCluster
                              ? `${activeCluster.dominantCollection} · ${activeCluster.embeddingDimensions.map((d) => `${d}d`).join(' / ')} · ${activeCluster.chunkCount} chunks · Avg ${activeCluster.avgTokens} tok (${activeCluster.minTokens}–${activeCluster.maxTokens})`
                              : `${embeddingProjection.clusters.length} clusters · ${visiblePoints.length} total chunks`}
                          </p>
                        </div>
                        {activeCluster && activeCluster.topKeywords.length > 0 && (
                          <span className="text-xs text-slate-600 font-mono">
                            Keywords: {activeCluster.topKeywords.join(', ')}
                          </span>
                        )}
                      </div>

                      {/* Mini Token Distribution Bars for Selected Cluster */}
                      <div className="grid grid-cols-4 gap-2 pt-1">
                        {bucketSource.map((bucket) => (
                          <div key={bucket.range} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600">
                              <span>{bucket.range}</span>
                              <span className="font-semibold text-slate-900">{bucket.count}</span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.round((bucket.count / maxBucket) * 100)}%`,
                                  backgroundColor: activeCluster?.color || '#2563eb',
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Chunk Text List for Inspected Cluster */}
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {visiblePoints.map((pt) => {
                        const highlighted = pt.chunkId === selectedPointChunkId;
                        return (
                          <div
                            key={pt.chunkId}
                            className={`p-3 space-y-1 transition-colors ${
                              highlighted ? 'bg-blue-50/70' : 'bg-white'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900">
                                {pt.documentTitle} · Chunk #{pt.chunkIndex}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {pt.collection} · {pt.dimensions}d · {pt.tokenCount} tok · {pt.charCount} chars
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">{pt.text}</p>
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </section>
      )}

      {/* Collection Statistics Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Collection Statistics</h2>
            <p className="text-xs text-slate-500">
              Per-collection document inventory, token totals, and vector embedding coverage
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            gemini-embedding-2: {embeddingStats?.geminiDimensions ?? 3072} dims · local-hash: {embeddingStats?.localHashDimensions ?? 64} dims
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5">Collection</th>
                <th className="py-2.5 px-4 text-right">Docs</th>
                <th className="py-2.5 px-4 text-right">Chunks</th>
                <th className="py-2.5 px-4 text-right">Total Tokens</th>
                <th className="py-2.5 px-4 text-right">Avg Tokens</th>
                <th className="py-2.5 px-4 text-right">Gemini Vectors</th>
                <th className="py-2.5 px-5 text-right">Local Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
              {collectionStats.map((col) => (
                <tr key={col.collection} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-5 font-sans font-semibold text-slate-900">
                    {col.collection}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-700">{col.documentCount}</td>
                  <td className="py-2.5 px-4 text-right text-slate-700">{col.chunkCount}</td>
                  <td className="py-2.5 px-4 text-right text-slate-700">
                    {col.totalTokens.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-700">{col.avgChunkTokens}</td>
                  <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold">
                    {col.geminiEmbeddedChunks}
                  </td>
                  <td className="py-2.5 px-5 text-right text-slate-600">{col.localHashChunks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Grounded Hybrid Query & Citations */}
        <div className="xl:col-span-8 space-y-6">
          <form
            onSubmit={handleQuery}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Grounded Knowledge Query
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="rag-mode" className="sr-only">
                  Retrieval mode
                </label>
                <select
                  id="rag-mode"
                  value={retrievalMode}
                  onChange={(e) =>
                    setRetrievalMode(e.target.value as 'hybrid' | 'semantic' | 'bm25')
                  }
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
                >
                  <option value="hybrid">Hybrid (Vector + BM25 RRF)</option>
                  <option value="semantic">Semantic Vector Only</option>
                  <option value="bm25">BM25 Lexical Only</option>
                </select>

                <label htmlFor="rag-collection-filter" className="sr-only">
                  Collection filter
                </label>
                <select
                  id="rag-collection-filter"
                  value={selectedCollection}
                  onChange={(e) => setSelectedCollection(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
                >
                  <option value="all">All Collections</option>
                  {collections.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <label htmlFor="rag-topk" className="text-xs text-slate-500">
                  Top-K
                </label>
                <input
                  id="rag-topk"
                  type="number"
                  min={1}
                  max={8}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="w-14 px-2 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="rag-query-input" className="sr-only">
                Ask the knowledge base
              </label>
              <input
                id="rag-query-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a question grounded in your indexed documents..."
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={querying}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{querying ? 'Retrieving...' : 'Run Hybrid Query'}</span>
              </button>
            </div>

            {queryError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {queryError}
              </p>
            )}
          </form>

          {ragResult && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                <div className="space-y-0.5">
                  <h3 className="text-base font-semibold text-slate-900">Grounded Response</h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    LLM: {ragResult.modelUsed} · Embeddings: {ragResult.embeddingModelUsed} · Mode: {ragResult.retrievalMode} · Confidence: {(ragResult.confidence * 100).toFixed(1)}% · {ragResult.latencyMs} ms
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    Untrusted Context Framed · {ragResult.injectionBlockedCount} injection alerts
                  </span>
                </div>
              </div>

              <div className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                {ragResult.answer}
              </div>

              {/* Citations */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-700">
                  Source Citations & Reranker Telemetry
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {ragResult.retrievedChunks.map((item, idx) => (
                    <div key={item.chunk.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          [{idx + 1}] {item.chunk.documentTitle} · Page {item.chunk.pageNumber} · Chunk #{item.chunk.chunkIndex}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          Rerank {item.rerankScore.toFixed(2)} · Hybrid {item.hybridScore.toFixed(2)} · BM25 {item.bm25Score.toFixed(2)} · Semantic {item.semanticScore.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.chunk.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Indexed Documents Inventory */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Indexed Documents</h2>
            <p className="text-xs text-slate-500">
              Manage ingested documents across collections
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {documents.map((doc) => (
              <div key={doc.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">{doc.title}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {doc.collection} · {doc.chunkCount} chunks · {doc.charCount} chars
                  </p>
                  {doc.injectionWarnings > 0 && (
                    <p className="text-xs font-medium text-amber-700">
                      {doc.injectionWarnings} prompt-injection directive(s) redacted
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove document ${doc.title}`}
                  onClick={() => handleDelete(doc)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

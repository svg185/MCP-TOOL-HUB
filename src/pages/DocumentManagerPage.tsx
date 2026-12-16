import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { FilePlus2, FileText, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { hubApi } from '../services/api';
import type { RagDocument } from '../types/hub';

export function DocumentManagerPage() {
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [title, setTitle] = useState('');
  const [filename, setFilename] = useState('');
  const [collection, setCollection] = useState('custom');
  const [content, setContent] = useState('');
  const [chunkSize, setChunkSize] = useState(520);
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<RagDocument | null>(null);

  const loadDocs = async () => {
    const res = await hubApi.getRagDocuments();
    setDocuments(res.documents);
    if (!selectedDoc && res.documents.length > 0) {
      setSelectedDoc(res.documents[0]);
    }
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      // Strip binary null bytes gracefully if an unparsed binary file was selected
      setContent(raw.replace(/\u0000/g, '').trim());
    };
    reader.readAsText(file);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!title.trim() || !content.trim()) {
      setNotice('Document title and content are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await hubApi.addRagDocument({
        title: title.trim(),
        filename: filename.trim() || `${title.trim().toLowerCase().replace(/\s+/g, '_')}.md`,
        collection: collection.trim() || 'custom',
        content: content.trim(),
        chunkSize,
        chunkOverlap,
      });
      setTitle('');
      setFilename('');
      setContent('');
      setNotice(`Ingested "${res.document.title}" into ${res.chunksAdded} indexed vector chunks.`);
      await loadDocs();
      setSelectedDoc(res.document);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Document ingestion failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (doc: RagDocument) => {
    await hubApi.deleteRagDocument(doc.id);
    if (selectedDoc?.id === doc.id) setSelectedDoc(null);
    await loadDocs();
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
          {documents.length} Indexed Documents · SHA-256 Duplicate Detection · Prompt-Injection Scanning
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Document Manager & Ingestion Pipeline
        </h1>
      </div>

      {notice && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-lg text-xs font-medium">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleUpload}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-blue-600" />
              <span>Ingest Document</span>
            </h2>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Browse File</span>
              <input
                type="file"
                accept=".md,.txt,.csv,.json,.pdf,.docx"
                onChange={handleFilePick}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-1">
            <label htmlFor="dm-title" className="text-xs font-medium text-slate-700">
              Document Title
            </label>
            <input
              id="dm-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Runbook Incident Guidelines"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="dm-file" className="text-xs font-medium text-slate-700">
                Filename
              </label>
              <input
                id="dm-file"
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="notes.md"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dm-coll" className="text-xs font-medium text-slate-700">
                Collection
              </label>
              <input
                id="dm-coll"
                type="text"
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                placeholder="custom"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="dm-csize" className="text-xs font-medium text-slate-700">
                Chunk Size (chars)
              </label>
              <input
                id="dm-csize"
                type="number"
                min={200}
                max={2000}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dm-coverlap" className="text-xs font-medium text-slate-700">
                Overlap (chars)
              </label>
              <input
                id="dm-coverlap"
                type="number"
                min={0}
                max={400}
                value={chunkOverlap}
                onChange={(e) => setChunkOverlap(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="dm-content" className="text-xs font-medium text-slate-700">
              Text Content
            </label>
            <textarea
              id="dm-content"
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste text or upload .md, .txt, .csv, .json..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Chunking & Indexing...' : 'Chunk, Embed & Store Document'}
          </button>
        </form>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Indexed Corpus Registry
            </h2>
            <span className="text-xs text-slate-500 font-mono">{documents.length} files</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Document</th>
                  <th className="py-2.5 px-3">Collection</th>
                  <th className="py-2.5 px-3 text-right">Chunks</th>
                  <th className="py-2.5 px-3 text-right">Chars</th>
                  <th className="py-2.5 px-3">Safety</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {documents.map((doc) => (
                  <tr
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className={`cursor-pointer ${
                      selectedDoc?.id === doc.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{doc.title}</span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{doc.filename}</p>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700">{doc.collection}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right text-slate-700">
                      {doc.chunkCount}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right text-slate-700">
                      {doc.charCount.toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {doc.injectionWarnings === 0 ? 'Clean' : `${doc.injectionWarnings} sanitized`}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${doc.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(doc);
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedDoc && (
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">{selectedDoc.title}</span>
                <span className="font-mono text-slate-500">
                  Chunk {selectedDoc.chunkSize} / Overlap {selectedDoc.chunkOverlap} · SHA256{' '}
                  {(selectedDoc.contentHash || '').slice(0, 10) || 'indexed'}
                </span>
              </div>
              <pre className="p-3 bg-white border border-slate-200 rounded-md text-xs font-mono text-slate-700 max-h-40 overflow-auto whitespace-pre-wrap">
                {selectedDoc.content}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

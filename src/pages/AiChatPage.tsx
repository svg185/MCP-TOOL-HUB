import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Bot, Send, Trash2, User } from 'lucide-react';
import { hubApi } from '../services/api';
import type { AiChatMessage, AiProviderConfig } from '../types/hub';

export function AiChatPage() {
  const [config, setConfig] = useState<AiProviderConfig | null>(null);
  const [collections, setCollections] = useState<string[]>([]);
  const [selectedCollection, setSelectedCollection] = useState('all');
  const [useRag, setUseRag] = useState(true);
  const [systemInstruction, setSystemInstruction] = useState(
    'You are the ML-MCP HUB assistant. Give accurate, concise engineering answers.'
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome_msg',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      content:
        'Connected to ML-MCP HUB AI Chat. Enable RAG Grounding to answer strictly from indexed documents with citations, or chat directly with the active LLM provider.',
    },
  ]);

  useEffect(() => {
    hubApi.getAiConfig().then(setConfig).catch(() => {});
    hubApi
      .getRagDocuments()
      .then((res) => setCollections(res.collections))
      .catch(() => {});
  }, []);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setSending(true);

    try {
      const res = await hubApi.chatAi({
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        useRag,
        collection: selectedCollection,
        systemInstruction,
      });
      const assistantMsg: AiChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toISOString(),
        modelUsed: res.modelUsed,
        providerUsed: res.providerUsed,
        latencyMs: res.latencyMs,
        citations: res.citations,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setSending(false);
    }
  };

  const handleClear = () => {
    setMessages([
      {
        id: `reset_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        content: 'Conversation cleared. Ready for your next query.',
      },
    ]);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 font-mono tabular-nums">
            Active Provider: {config?.activeProvider || 'gemini'} · Model:{' '}
            {config?.activeModel || 'gemini-4-hydrogen'} · Server-Side Credential Isolation
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            AI Assistant & RAG Chat
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={useRag}
              onChange={(e) => setUseRag(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <BookOpen className="w-3.5 h-3.5 text-blue-600" />
            <span>RAG Knowledge Grounding</span>
          </label>

          {useRag && (
            <select
              aria-label="RAG collection filter"
              value={selectedCollection}
              onChange={(e) => setSelectedCollection(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">All Collections</option>
              {collections.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Thread</span>
          </button>
        </div>
      </div>

      {/* System Instruction */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <label
          htmlFor="chat-sys-inst"
          className="text-xs font-semibold text-slate-700 whitespace-nowrap"
        >
          System Prompt
        </label>
        <input
          id="chat-sys-inst"
          type="text"
          value={systemInstruction}
          onChange={(e) => setSystemInstruction(e.target.value)}
          className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
        />
      </div>

      {/* Chat Transcript */}
      <section className="bg-white border border-slate-200 rounded-lg flex flex-col min-h-[440px] max-h-[580px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-3xl rounded-lg px-4 py-3 text-sm space-y-2 ${
                    isUser
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-600">Grounded Citations</p>
                      {msg.citations.map((cit) => (
                        <p key={`${cit.documentId}_${cit.chunkIndex}`} className="text-xs text-slate-600">
                          [{cit.citationIndex}] <span className="font-semibold">{cit.documentTitle}</span>{' '}
                          (Chunk {cit.chunkIndex}, Score {cit.rerankScore})
                        </p>
                      ))}
                    </div>
                  )}
                  {msg.modelUsed && (
                    <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {msg.providerUsed} · {msg.modelUsed} · {msg.latencyMs} ms
                    </p>
                  )}
                </div>
                {isUser && (
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
          {sending && (
            <div className="text-xs text-slate-500 font-mono animate-pulse">
              Synthesizing response via {config?.activeProvider || 'gemini'}...
            </div>
          )}
        </div>

        {error && (
          <div className="mx-5 mb-3 px-3 py-2 bg-red-50 border border-red-200 text-red-800 text-xs rounded-md">
            {error}
          </div>
        )}

        <form onSubmit={handleSend} className="p-4 border-t border-slate-200 flex gap-2.5">
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              useRag
                ? 'Ask a question grounded in your indexed RAG documents...'
                : 'Send a prompt to the active LLM...'
            }
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}

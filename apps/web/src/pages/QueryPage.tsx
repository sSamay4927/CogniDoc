import React, { useState } from 'react';
import api from '../services/api.js';
import { Terminal, Send, Database, FileSearch, Layers } from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'system';
  content: string;
  route?: string;
  sources?: any[];
  debug?: any;
}

/**
 * Query Page: The Natural Language Interface (NLI).
 * 
 * This acts as a ChatGPT-like terminal where users can ask questions about 
 * their uploaded documents. It handles the display of the Agent's routing 
 * decisions, raw SQL queries (for debugging), and markdown/JSON responses.
 */
export const QueryPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'system', content: 'SYSTEM_READY. Awaiting natural language query.' }
  ]);
  const [loading, setLoading] = useState(false);

  // Submit the natural language query to the multi-agent backend router
  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;

    const userQ = query.trim();
    setQuery('');
    setMessages(prev => [...prev, { role: 'user', content: userQ }]);
    setLoading(true);

    try {
      const res = await api.post('/query', { question: userQ });
      setMessages(prev => [...prev, { 
        role: 'system', 
        content: res.data.answer,
        route: res.data.route,
        sources: res.data.sources,
        debug: res.data._debug
      }]);
    } catch (err: any) {
      setMessages(prev => [...prev, { 
        role: 'system', 
        content: `ERR: ${err.response?.data?.error || 'Failed to execute query'}` 
      }]);
    } finally {
      setLoading(false);
    }
  };

  // Visually indicates which Engine the LLM Router selected
  const getRouteIcon = (route: string) => {
    if (route === 'STRUCTURED') return <Database size={14} className="text-accent" />; // Text-to-SQL
    if (route === 'SEMANTIC') return <FileSearch size={14} className="text-accent" />; // RAG
    if (route === 'HYBRID') return <Layers size={14} className="text-accent" />;       // Both
    return <Terminal size={14} className="text-accent" />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', maxWidth: '1000px', margin: '0 auto' }}>
      
      {/* ── Header ── */}
      <div style={{ padding: 'var(--space-6)', borderBottom: '1px solid var(--border-color)' }}>
        <h1 className="text-display" style={{ fontSize: '2rem' }}>ASK.DOCS // QUERY_ROUTER</h1>
        <p className="text-mono text-muted" style={{ fontSize: '0.875rem' }}>
          Natural language interface. Routes to SQL (Structured) or RAG (Semantic) engines automatically.
        </p>
      </div>

      {/* ── Chat Transcript Area ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
        {messages.map((msg, idx) => (
          <div key={idx} style={{ 
            alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '80%',
            backgroundColor: msg.role === 'user' ? 'var(--bg-base)' : 'var(--bg-surface)',
            border: msg.role === 'user' ? '1px solid var(--border-focus)' : '1px solid var(--border-color)',
            padding: 'var(--space-4)'
          }}>
            {/* Message Header (Role & Engine Route) */}
            <div className="flex items-center gap-2" style={{ marginBottom: 'var(--space-2)' }}>
              {msg.role === 'user' ? (
                <span className="text-mono text-secondary text-sm">USR_INPUT</span>
              ) : (
                <>
                  {msg.route ? getRouteIcon(msg.route) : <Terminal size={14} className="text-accent" />}
                  <span className="text-mono text-secondary text-sm">
                    SYS_OUTPUT {msg.route ? `[ROUTE: ${msg.route}]` : ''}
                  </span>
                </>
              )}
            </div>

            {/* Core Message Content (Text, Markdown, or stringified JSON) */}
            <div className="text-body" style={{ whiteSpace: 'pre-wrap', color: 'var(--text-primary)' }}>
              {msg.content}
            </div>

            {/* ── RAG Citations ── */}
            {/* If the semantic engine was used, display the exact document chunks it referenced */}
            {msg.sources && msg.sources.length > 0 && (
              <div style={{ marginTop: 'var(--space-4)', borderTop: '1px solid var(--border-color)', paddingTop: 'var(--space-4)' }}>
                <span className="text-mono text-muted text-sm">CITATIONS:</span>
                <ul style={{ listStyle: 'none', marginTop: 'var(--space-2)' }} className="flex-col gap-2">
                  {msg.sources.map((s, i) => (
                    <li key={i} className="text-mono text-secondary" style={{ fontSize: '0.75rem', padding: 'var(--space-2)', backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-color)' }}>
                      <strong>[Source {i + 1}]</strong> {s.fileName} (Pg {s.pageNumber || '?'})<br/>
                      <span className="text-muted">{s.excerpt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            
            {/* ── Debug View: Raw SQL ── */}
            {/* If the Text-to-SQL engine was used, allow developers to inspect the generated query */}
            {msg.debug?.sqlQuery && (
              <div style={{ marginTop: 'var(--space-4)' }}>
                <details>
                  <summary className="text-mono text-muted text-sm" style={{ cursor: 'pointer' }}>DEBUG: VIEW_SQL</summary>
                  <pre className="text-mono" style={{ marginTop: 'var(--space-2)', padding: 'var(--space-2)', backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-color)', fontSize: '0.75rem', color: 'var(--accent-secondary)' }}>
                    {msg.debug.sqlQuery}
                  </pre>
                </details>
              </div>
            )}
          </div>
        ))}
        {/* Loading Indicator */}
        {loading && (
          <div style={{ alignSelf: 'flex-start', maxWidth: '80%', padding: 'var(--space-4)', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>
            <span className="text-mono text-accent blink">PROCESSING_QUERY...</span>
          </div>
        )}
      </div>

      {/* ── Input Bar ── */}
      <div style={{ padding: 'var(--space-6)', borderTop: '1px solid var(--border-color)' }}>
        <form onSubmit={handleQuery} className="flex gap-4">
          <input 
            type="text" 
            className="input" 
            placeholder="ENTER_QUERY..." 
            value={query}
            onChange={e => setQuery(e.target.value)}
            disabled={loading}
            style={{ flex: 1, padding: 'var(--space-4)' }}
          />
          <button type="submit" className="btn btn-primary" disabled={loading || !query.trim()} style={{ padding: '0 var(--space-6)' }}>
            <Send size={18} />
          </button>
        </form>
      </div>

      <style>{`
        .blink { animation: blink 1s step-end infinite; }
        @keyframes blink { 50% { opacity: 0; } }
      `}</style>
    </div>
  );
};

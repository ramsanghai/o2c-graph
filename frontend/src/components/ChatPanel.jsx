import React, { useState, useRef, useEffect } from 'react';

const SUGGESTIONS = [
  'Which products are linked to the most billing documents?',
  'Trace the full O2C flow for billing document 90504248',
  'Show all sales orders delivered but not billed',
  'Which customer has the highest total billed amount?',
  'List all cancelled billing documents',
  'Show sales orders with no delivery at all',
  'What is the average order value by customer?',
  'Find billing documents with no journal entry',
];

export default function ChatPanel({ onHighlight, apiUrl }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Hi! I can help you analyze the **Order to Cash** process. I have access to sales orders, deliveries, billing documents, payments, journal entries, and more.\n\nAsk me anything about this dataset.',
      id: 'welcome',
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [sqlExpanded, setSqlExpanded] = useState({});
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const historyRef = useRef([]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function sendMessage(text) {
    const msg = (text || input).trim();
    if (!msg || loading) return;

    setInput('');
    setShowSuggestions(false);
    setLoading(true);

    const userMsg = { role: 'user', content: msg, id: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    historyRef.current.push({ role: 'user', content: msg });

    // Add typing indicator
    const typingId = Date.now() + 1;
    setMessages(prev => [...prev, { role: 'typing', id: typingId }]);

    try {
      const res = await fetch(`${apiUrl}/api/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          history: historyRef.current.slice(-8),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Server error');
      }

      const aiMsg = {
        role: 'assistant',
        content: data.answer,
        sql: data.sql,
        results: data.results,
        tableTitle: data.table_title,
        insight: data.insight,
        highlightNodes: data.highlight_nodes || [],
        guardrail: data.guardrail || false,
        sqlError: data.sql_error,
        id: typingId,
      };

      setMessages(prev => prev.filter(m => m.id !== typingId).concat(aiMsg));
      historyRef.current.push({ role: 'assistant', content: data.answer });

      if (data.highlight_nodes?.length > 0) {
        onHighlight(data.highlight_nodes);
      }

    } catch (err) {
      setMessages(prev => prev.filter(m => m.id !== typingId).concat({
        role: 'error',
        content: err.message.includes('fetch') ? 'Cannot reach backend. Make sure the server is running on port 3001.' : err.message,
        id: typingId,
      }));
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function toggleSql(id) {
    setSqlExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div style={{
      width: 370, flexShrink: 0,
      background: 'var(--surface)',
      borderLeft: '1px solid var(--border)',
      display: 'flex', flexDirection: 'column',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 20, height: 20, background: 'var(--accent)', borderRadius: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: 'white' }}>D</div>
            Chat with Graph
          </div>
          <div style={{ fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
            Order to Cash · Graph Agent
          </div>
        </div>
        <button
          onClick={() => {
            setMessages([messages[0]]);
            historyRef.current = [];
            setShowSuggestions(true);
            onHighlight([]);
          }}
          style={{
            background: 'transparent', border: '1px solid var(--border)',
            color: 'var(--text3)', fontSize: 11, padding: '4px 8px',
            borderRadius: 5, cursor: 'pointer',
            fontFamily: 'var(--font-mono)',
          }}
        >Clear</button>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {messages.map(msg => (
          <Message
            key={msg.id}
            msg={msg}
            sqlExpanded={sqlExpanded[msg.id]}
            onToggleSql={() => toggleSql(msg.id)}
            onHighlight={onHighlight}
          />
        ))}

        {/* Suggestions */}
        {showSuggestions && (
          <div style={{ marginTop: 4 }}>
            <div style={{ fontSize: 10, color: 'var(--text3)', fontFamily: 'var(--font-mono)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Try asking
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {SUGGESTIONS.slice(0, 4).map(s => (
                <button key={s} onClick={() => sendMessage(s)} style={{
                  background: 'var(--surface2)', border: '1px solid var(--border)',
                  color: 'var(--text2)', fontSize: 11, padding: '7px 10px',
                  borderRadius: 6, cursor: 'pointer', textAlign: 'left',
                  transition: 'all 0.15s', lineHeight: 1.4,
                  fontFamily: 'var(--font-sans)',
                }}
                  onMouseEnter={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.color = 'var(--text)'; }}
                  onMouseLeave={e => { e.target.style.borderColor = 'var(--border)'; e.target.style.color = 'var(--text2)'; }}
                >{s}</button>
              ))}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
            placeholder="Ask about the O2C data…"
            disabled={loading}
            rows={2}
            style={{
              flex: 1, background: 'var(--surface2)', border: '1px solid var(--border)',
              color: 'var(--text)', fontSize: 13, padding: '8px 12px',
              borderRadius: 8, outline: 'none', resize: 'none',
              fontFamily: 'var(--font-sans)', transition: 'border-color 0.15s',
            }}
            onFocus={e => e.target.style.borderColor = 'var(--accent)'}
            onBlur={e => e.target.style.borderColor = 'var(--border)'}
          />
          <button
            onClick={() => sendMessage()}
            disabled={loading || !input.trim()}
            style={{
              background: loading ? 'var(--border2)' : 'var(--accent)',
              border: 'none', color: 'white', padding: '0 16px',
              borderRadius: 8, cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: 13, fontWeight: 600, transition: 'all 0.15s',
              flexShrink: 0, opacity: loading || !input.trim() ? 0.5 : 1,
            }}
          >
            {loading ? '…' : 'Send'}
          </button>
        </div>
        <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text3)', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: loading ? 'var(--orange)' : 'var(--green)', animation: 'pulse 2s infinite' }} />
          {loading ? 'Analyzing data…' : 'Graph Agent is awaiting instructions'}
        </div>
      </div>

      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} } @keyframes msgIn { from{opacity:0;transform:translateY(5px)} to{opacity:1;transform:translateY(0)} }`}</style>
    </div>
  );
}

function Message({ msg, sqlExpanded, onToggleSql, onHighlight }) {
  if (msg.role === 'typing') {
    return (
      <div style={{ display: 'flex', gap: 8, animation: 'msgIn 0.2s ease' }}>
        <div style={{ width: 18, height: 18, borderRadius: 4, background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: 'white', fontWeight: 700, flexShrink: 0 }}>D</div>
        <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: '2px 8px 8px 8px', padding: '10px 14px', display: 'flex', gap: 5, alignItems: 'center' }}>
          {[0, 0.2, 0.4].map(d => (
            <span key={d} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text3)', display: 'inline-block', animation: `pulse 1.2s ${d}s infinite` }} />
          ))}
        </div>
      </div>
    );
  }

  const isUser = msg.role === 'user';
  const isError = msg.role === 'error';

  // Format markdown-like content
  const formatContent = (text) => {
    if (!text) return '';
    return text
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, `<code style="background:var(--surface3);padding:1px 5px;border-radius:3px;font-family:var(--font-mono);font-size:11px;color:var(--accent2)">$1</code>`)
      .replace(/\n/g, '<br/>');
  };

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 5,
      alignItems: isUser ? 'flex-end' : 'flex-start',
      animation: 'msgIn 0.2s ease',
    }}>
      {/* Meta */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text3)', flexDirection: isUser ? 'row-reverse' : 'row' }}>
        <div style={{
          width: 18, height: 18, borderRadius: 4, flexShrink: 0,
          background: isUser ? 'var(--border2)' : (isError ? 'var(--red)' : 'var(--accent)'),
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 9, fontWeight: 700, color: 'white',
        }}>
          {isUser ? 'Y' : 'D'}
        </div>
        <span>{isUser ? 'You' : 'Graph Agent'}</span>
      </div>

      {/* Bubble */}
      <div style={{
        padding: '10px 13px',
        borderRadius: isUser ? '8px 2px 8px 8px' : '2px 8px 8px 8px',
        fontSize: 13, lineHeight: 1.55, maxWidth: '100%',
        background: isUser ? 'var(--accent)' : (isError ? 'var(--red-dim)' : 'var(--surface2)'),
        border: `1px solid ${isUser ? 'transparent' : (isError ? 'rgba(239,68,68,0.3)' : 'var(--border)')}`,
        color: isUser ? 'white' : (isError ? '#fca5a5' : 'var(--text)'),
      }}>
        <div dangerouslySetInnerHTML={{ __html: formatContent(msg.content) }} />

        {/* Guardrail badge */}
        {msg.guardrail && (
          <div style={{
            marginTop: 8, padding: '5px 8px', borderRadius: 5,
            background: 'var(--orange-dim)', border: '1px solid var(--orange)',
            fontSize: 11, color: 'var(--orange)', fontFamily: 'var(--font-mono)',
          }}>⚠ Off-topic query rejected</div>
        )}

        {/* Insight */}
        {msg.insight && (
          <div style={{
            marginTop: 10, padding: '8px 10px', borderRadius: 6,
            background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)',
            fontSize: 12, color: 'var(--accent2)',
          }}>
            💡 {msg.insight}
          </div>
        )}

        {/* Result table */}
        {msg.results && msg.results.length > 0 && (
          <ResultTable data={msg.results} title={msg.tableTitle} />
        )}

        {/* Highlight nodes button */}
        {msg.highlightNodes && msg.highlightNodes.length > 0 && (
          <button
            onClick={() => onHighlight(msg.highlightNodes)}
            style={{
              marginTop: 8, background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)',
              color: 'var(--accent2)', fontSize: 11, padding: '5px 10px',
              borderRadius: 5, cursor: 'pointer', display: 'block', width: '100%', textAlign: 'left',
              fontFamily: 'var(--font-mono)',
            }}
          >
            ◈ Highlight {msg.highlightNodes.length} node{msg.highlightNodes.length > 1 ? 's' : ''} in graph
          </button>
        )}

        {/* SQL toggle */}
        {msg.sql && (
          <div style={{ marginTop: 8 }}>
            <button onClick={onToggleSql} style={{
              background: 'transparent', border: 'none', cursor: 'pointer',
              color: 'var(--text3)', fontSize: 11, fontFamily: 'var(--font-mono)',
              padding: 0, display: 'flex', alignItems: 'center', gap: 4,
            }}>
              {sqlExpanded ? '▾' : '▸'} {sqlExpanded ? 'Hide' : 'View'} SQL
            </button>
            {sqlExpanded && (
              <pre style={{
                marginTop: 6, padding: '8px 10px',
                background: 'var(--surface3)', borderRadius: 6,
                fontSize: 11, fontFamily: 'var(--font-mono)',
                color: 'var(--text2)', overflowX: 'auto',
                border: '1px solid var(--border)', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              }}>{msg.sql}</pre>
            )}
            {msg.sqlError && (
              <div style={{ marginTop: 4, fontSize: 11, color: 'var(--red)', fontFamily: 'var(--font-mono)' }}>
                ⚠ SQL Error: {msg.sqlError}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ResultTable({ data, title }) {
  if (!data || data.length === 0) return null;
  const cols = Object.keys(data[0]);
  const rows = data.slice(0, 15);

  return (
    <div style={{ marginTop: 10 }}>
      {title && <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 5, fontFamily: 'var(--font-mono)' }}>{title}</div>}
      <div style={{ overflowX: 'auto', borderRadius: 6, border: '1px solid var(--border)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              {cols.map(c => (
                <th key={c} style={{
                  padding: '5px 8px', background: 'var(--surface)',
                  color: 'var(--text3)', textAlign: 'left',
                  borderBottom: '1px solid var(--border)',
                  fontFamily: 'var(--font-mono)', fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {cols.map(c => (
                  <td key={c} style={{
                    padding: '5px 8px', borderBottom: i < rows.length - 1 ? '1px solid var(--border)' : 'none',
                    color: 'var(--text2)', fontFamily: 'var(--font-mono)',
                    maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }} title={String(row[c] ?? '')}>
                    {String(row[c] ?? '').slice(0, 30)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {data.length > 15 && (
          <div style={{ padding: '5px 8px', fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', background: 'var(--surface)' }}>
            + {data.length - 15} more rows
          </div>
        )}
      </div>
    </div>
  );
}

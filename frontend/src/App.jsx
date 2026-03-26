import React, { useState, useEffect } from 'react';
import GraphView from './components/GraphView';
import ChatPanel from './components/ChatPanel';
import CashflowView from './components/CashflowView';
import StatsBar from './components/StatsBar';

const API = process.env.REACT_APP_API_URL || '';

export default function App() {
  const [activeView, setActiveView] = useState('graph'); // 'graph' | 'cashflow'
  const [stats, setStats] = useState(null);
  const [highlightNodes, setHighlightNodes] = useState([]);
  const [graphFilter, setGraphFilter] = useState('all');

  useEffect(() => {
    fetch(`${API}/api/stats`)
      .then(r => r.json())
      .then(setStats)
      .catch(() => {});
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      {/* HEADER */}
      <header style={{
        height: 48, background: 'var(--surface)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', padding: '0 20px', gap: 16,
        flexShrink: 0, zIndex: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14, letterSpacing: '-0.02em' }}>
          <div style={{
            width: 24, height: 24, background: 'var(--accent)', borderRadius: 6,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 12, fontWeight: 700, color: 'white'
          }}>D</div>
          Dodge AI
        </div>

        <span style={{ color: 'var(--border2)' }}>/</span>
        <span style={{ color: 'var(--text2)', fontSize: 13 }}>Mapping</span>
        <span style={{ color: 'var(--border2)' }}>/</span>
        <span style={{ color: 'var(--text)', fontSize: 13, fontWeight: 500 }}>Order to Cash</span>

        {/* View switcher */}
        <div style={{ display: 'flex', gap: 4, marginLeft: 24, background: 'var(--surface2)', borderRadius: 8, padding: 3, border: '1px solid var(--border)' }}>
          {[['graph', '⬡ Graph'], ['cashflow', '◈ Analytics']].map(([v, label]) => (
            <button key={v} onClick={() => setActiveView(v)} style={{
              padding: '4px 14px', borderRadius: 6, border: 'none', fontSize: 12, fontWeight: 500,
              background: activeView === v ? 'var(--accent)' : 'transparent',
              color: activeView === v ? 'white' : 'var(--text2)',
              transition: 'all 0.15s', cursor: 'pointer',
            }}>{label}</button>
          ))}
        </div>

        {/* Graph filters (only in graph view) */}
        {activeView === 'graph' && (
          <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
            {[['all', 'All'], ['customer', 'Customers'], ['flow', 'Full Flow'], ['products', 'Products']].map(([f, label]) => (
              <button key={f} onClick={() => setGraphFilter(f)} style={{
                padding: '4px 10px', borderRadius: 5, border: '1px solid',
                fontSize: 11, fontWeight: 500, cursor: 'pointer',
                borderColor: graphFilter === f ? 'var(--accent)' : 'var(--border)',
                background: graphFilter === f ? 'var(--accent-dim)' : 'transparent',
                color: graphFilter === f ? 'var(--accent2)' : 'var(--text2)',
                transition: 'all 0.15s',
                fontFamily: 'var(--font-mono)',
              }}>{label}</button>
            ))}
          </div>
        )}

        {/* Legend */}
        {activeView === 'graph' && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            {[
              ['var(--c-customer)', 'Customer'],
              ['var(--c-salesorder)', 'Sales Order'],
              ['var(--c-delivery)', 'Delivery'],
              ['var(--c-billing)', 'Billing'],
              ['var(--c-journal)', 'Journal Entry'],
              ['var(--c-product)', 'Product'],
              ['var(--c-plant)', 'Plant'],
            ].map(([color, label]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text2)' }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
                {label}
              </div>
            ))}
          </div>
        )}
      </header>

      {/* STATS BAR */}
      {stats && <StatsBar stats={stats} />}

      {/* MAIN CONTENT */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {activeView === 'graph' ? (
          <>
            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              <GraphView
                highlightNodes={highlightNodes}
                filter={graphFilter}
                apiUrl={API}
              />
            </div>
            <ChatPanel
              onHighlight={setHighlightNodes}
              apiUrl={API}
            />
          </>
        ) : (
          <CashflowView apiUrl={API} />
        )}
      </div>
    </div>
  );
}

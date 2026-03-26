import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

export default function CashflowView({ apiUrl }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${apiUrl}/api/cashflow`)
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, [apiUrl]);

  if (loading) return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text2)', fontFamily: 'var(--font-mono)' }}>
      Loading analytics…
    </div>
  );
  if (!data) return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--red)', fontFamily: 'var(--font-mono)' }}>
      Failed to load analytics. Is the backend running?
    </div>
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>
        Cash Flow Analytics
        <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--text3)', fontFamily: 'var(--font-mono)', fontWeight: 400 }}>Order-to-Cash · Live Data</span>
      </div>

      {/* Row 1: Charts */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <BilledVsCollectedChart monthly={data.monthly} paymentsMonthly={data.paymentsMonthly} />
        <FlowStatusChart flowStatus={data.flowStatus} />
      </div>

      {/* Row 2: Tables */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <TopProductsTable products={data.topProducts} />
        <CustomerAgingTable aging={data.aging} />
      </div>
    </div>
  );
}

// ── BILLED VS COLLECTED CHART ─────────────────────────────────────────────────
function BilledVsCollectedChart({ monthly, paymentsMonthly }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || !monthly) return;
    const el = ref.current;
    d3.select(el).selectAll('*').remove();

    const margin = { top: 20, right: 20, bottom: 40, left: 70 };
    const W = el.clientWidth - margin.left - margin.right;
    const H = el.clientHeight - margin.top - margin.bottom;

    // Merge monthly datasets
    const monthMap = {};
    monthly.forEach(m => { monthMap[m.month] = { month: m.month, billed: m.billed, collected: 0 }; });
    paymentsMonthly.forEach(m => {
      if (monthMap[m.month]) monthMap[m.month].collected = Math.abs(m.received || 0);
      else monthMap[m.month] = { month: m.month, billed: 0, collected: Math.abs(m.received || 0) };
    });
    const combined = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));

    if (combined.length === 0) return;

    const svg = d3.select(el).append('svg')
      .attr('width', el.clientWidth).attr('height', el.clientHeight);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleBand().domain(combined.map(d => d.month)).range([0, W]).padding(0.3);
    const maxY = d3.max(combined, d => Math.max(d.billed, d.collected)) * 1.1 || 1000;
    const y = d3.scaleLinear().domain([0, maxY]).range([H, 0]);

    // Grid lines
    g.append('g').selectAll('line').data(y.ticks(5)).enter().append('line')
      .attr('x1', 0).attr('x2', W)
      .attr('y1', d => y(d)).attr('y2', d => y(d))
      .attr('stroke', 'var(--border)').attr('stroke-dasharray', '3,3');

    // Billed bars
    g.selectAll('.bar-billed').data(combined).enter().append('rect')
      .attr('class', 'bar-billed')
      .attr('x', d => x(d.month)).attr('y', d => y(d.billed))
      .attr('width', x.bandwidth() / 2).attr('height', d => H - y(d.billed))
      .attr('fill', 'var(--c-billing)').attr('fill-opacity', 0.8).attr('rx', 2);

    // Collected bars
    g.selectAll('.bar-coll').data(combined).enter().append('rect')
      .attr('class', 'bar-coll')
      .attr('x', d => x(d.month) + x.bandwidth() / 2).attr('y', d => y(d.collected))
      .attr('width', x.bandwidth() / 2).attr('height', d => H - y(d.collected))
      .attr('fill', 'var(--c-delivery)').attr('fill-opacity', 0.8).attr('rx', 2);

    // Axes
    g.append('g').attr('transform', `translate(0,${H})`).call(d3.axisBottom(x).tickSize(0))
      .selectAll('text').attr('fill', 'var(--text3)').attr('font-size', 10).attr('dy', 12);
    g.select('.domain').remove();

    g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(d => `₹${(d / 1000).toFixed(0)}K`))
      .selectAll('text').attr('fill', 'var(--text3)').attr('font-size', 10);
    g.select('.domain').remove();
    g.selectAll('.tick line').remove();

    // Legend
    const leg = g.append('g').attr('transform', `translate(${W - 160}, -15)`);
    [['var(--c-billing)', 'Billed'], ['var(--c-delivery)', 'Collected']].forEach(([c, l], i) => {
      leg.append('rect').attr('x', i * 80).attr('y', 0).attr('width', 10).attr('height', 10).attr('fill', c).attr('rx', 2);
      leg.append('text').attr('x', i * 80 + 14).attr('y', 9).text(l).attr('fill', 'var(--text2)').attr('font-size', 11);
    });
  }, [monthly, paymentsMonthly]);

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Monthly Billed vs Collected (INR)</div>
      <div ref={ref} style={{ height: 220, width: '100%' }} />
    </div>
  );
}

// ── FLOW STATUS DONUT ────────────────────────────────────────────────────────
function FlowStatusChart({ flowStatus }) {
  const ref = useRef(null);
  const COLORS = ['var(--green)', 'var(--orange)', 'var(--red)', 'var(--text3)', 'var(--accent)'];

  useEffect(() => {
    if (!ref.current || !flowStatus?.length) return;
    const el = ref.current;
    d3.select(el).selectAll('*').remove();

    const W = el.clientWidth, H = el.clientHeight;
    const r = Math.min(W, H) / 2 - 30;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H);
    const g = svg.append('g').attr('transform', `translate(${W / 2 - 60},${H / 2})`);

    const pie = d3.pie().value(d => d.count).sort(null);
    const arc = d3.arc().innerRadius(r * 0.55).outerRadius(r);
    const arcs = pie(flowStatus);

    g.selectAll('path').data(arcs).enter().append('path')
      .attr('d', arc)
      .attr('fill', (_, i) => COLORS[i % COLORS.length])
      .attr('fill-opacity', 0.85)
      .attr('stroke', 'var(--surface)')
      .attr('stroke-width', 2);

    // Center label
    const total = d3.sum(flowStatus, d => d.count);
    g.append('text').attr('text-anchor', 'middle').attr('dy', -6)
      .attr('fill', 'var(--text)').attr('font-size', 22).attr('font-weight', 600).text(total);
    g.append('text').attr('text-anchor', 'middle').attr('dy', 14)
      .attr('fill', 'var(--text3)').attr('font-size', 11).text('orders');

    // Legend
    const legG = svg.append('g').attr('transform', `translate(${W - 160}, ${H / 2 - flowStatus.length * 14})`);
    flowStatus.forEach((d, i) => {
      legG.append('rect').attr('x', 0).attr('y', i * 26).attr('width', 10).attr('height', 10)
        .attr('fill', COLORS[i % COLORS.length]).attr('rx', 2);
      legG.append('text').attr('x', 14).attr('y', i * 26 + 9)
        .attr('fill', 'var(--text2)').attr('font-size', 10)
        .text(d.status.slice(0, 22));
      legG.append('text').attr('x', 14).attr('y', i * 26 + 20)
        .attr('fill', 'var(--text3)').attr('font-size', 10).attr('font-family', 'var(--font-mono)')
        .text(d.count + ' orders');
    });
  }, [flowStatus]);

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Order Flow Completeness</div>
      <div ref={ref} style={{ height: 220, width: '100%' }} />
    </div>
  );
}

// ── TOP PRODUCTS TABLE ────────────────────────────────────────────────────────
function TopProductsTable({ products }) {
  if (!products?.length) return null;
  const maxRev = Math.max(...products.map(p => p.revenue || 0));

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Top Products by Revenue</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            {['Product', 'Billing Docs', 'Revenue (INR)'].map(h => (
              <th key={h} style={{ padding: '6px 8px', textAlign: h === 'Product' ? 'left' : 'right', color: 'var(--text3)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontWeight: 500, fontSize: 11 }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {products.map((p, i) => (
            <tr key={i}>
              <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', color: 'var(--text)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ height: 3, borderRadius: 2, background: 'var(--c-billing)', width: `${(p.revenue / maxRev) * 40}px`, minWidth: 4, flexShrink: 0 }} />
                  {(p.product || 'Unknown').slice(0, 24)}
                </div>
              </td>
              <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right', color: 'var(--text2)', fontFamily: 'var(--font-mono)' }}>{p.billing_count}</td>
              <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right', color: 'var(--green)', fontFamily: 'var(--font-mono)' }}>
                ₹{parseFloat(p.revenue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── CUSTOMER AGING TABLE ──────────────────────────────────────────────────────
function CustomerAgingTable({ aging }) {
  if (!aging?.length) return null;
  const total = aging.reduce((s, a) => s + (a.totalBilled || 0), 0);

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Customer Billing Summary</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            {['Customer', 'Invoices', 'Total Billed', '% Share'].map(h => (
              <th key={h} style={{ padding: '6px 8px', textAlign: h === 'Customer' ? 'left' : 'right', color: 'var(--text3)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontWeight: 500, fontSize: 11 }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aging.map((a, i) => {
            const pct = total > 0 ? ((a.totalBilled / total) * 100).toFixed(1) : 0;
            return (
              <tr key={i}>
                <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', color: 'var(--text)', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(a.customer || a.customerId || 'Unknown').slice(0, 22)}
                </td>
                <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right', color: 'var(--text2)', fontFamily: 'var(--font-mono)' }}>{a.invoiceCount}</td>
                <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right', color: 'var(--c-billing)', fontFamily: 'var(--font-mono)' }}>
                  ₹{parseFloat(a.totalBilled || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </td>
                <td style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                    <div style={{ width: 40, height: 4, background: 'var(--border2)', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)', borderRadius: 2 }} />
                    </div>
                    <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text2)', minWidth: 36 }}>{pct}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', textAlign: 'right' }}>
        Total: ₹{parseFloat(total).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useCallback, useState } from 'react';
import * as d3 from 'd3';

const TYPE_COLOR = {
  Customer:    '#f472b6',
  SalesOrder:  '#60a5fa',
  Delivery:    '#34d399',
  Billing:     '#fbbf24',
  JournalEntry:'#a78bfa',
  Product:     '#fb923c',
  Plant:       '#4ade80',
  Payment:     '#22d3ee',
};

const TYPE_RADIUS = {
  Customer:    13,
  SalesOrder:  7,
  Delivery:    6,
  Billing:     6,
  JournalEntry:5,
  Product:     5,
  Plant:       8,
  Payment:     5,
};

function camelToLabel(s) {
  return s.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}

function formatVal(key, val) {
  if (!val || val === 'None' || val === '') return null;
  if (key.toLowerCase().includes('date') && String(val).includes('T')) {
    return val.split('T')[0];
  }
  if (key.toLowerCase().includes('amount') && !isNaN(val)) {
    return '₹' + parseFloat(val).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  if (val === 'True') return '✓ Yes';
  if (val === 'False') return '✗ No';
  return String(val).slice(0, 32);
}

export default function GraphView({ highlightNodes, filter, apiUrl }) {
  const svgRef = useRef(null);
  const simulationRef = useRef(null);
  const nodesRef = useRef([]);
  const edgesRef = useRef([]);
  const [graphData, setGraphData] = useState(null);
  const [popup, setPopup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [nodeCount, setNodeCount] = useState(0);
  const [edgeCount, setEdgeCount] = useState(0);
  const zoomRef = useRef(null);

  // Fetch graph data once
  useEffect(() => {
    fetch(`${apiUrl}/api/graph`)
      .then(r => r.json())
      .then(data => {
        setGraphData(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [apiUrl]);

  // Build graph when data or filter changes
  const buildGraph = useCallback((data, filterType) => {
    if (!data || !svgRef.current) return;

    const el = svgRef.current;
    const W = el.clientWidth;
    const H = el.clientHeight;

    // Filter nodes by type
    let visibleNodes, visibleEdges;
    const allNodes = data.nodes;
    const allEdges = data.edges;

    const adjSet = (nodeIds) => {
      const set = new Set(nodeIds);
      allEdges.forEach(e => {
        if (set.has(e.source) || set.has(e.target)) {
          set.add(e.source);
          set.add(e.target);
        }
      });
      return set;
    };

    if (filterType === 'customer') {
      const custIds = new Set(allNodes.filter(n => n.type === 'Customer').map(n => n.id));
      const visible = adjSet(custIds);
      visibleNodes = allNodes.filter(n => visible.has(n.id) &&
        ['Customer', 'SalesOrder', 'Billing'].includes(n.type));
    } else if (filterType === 'products') {
      const prodIds = new Set(allNodes.filter(n => n.type === 'Product').map(n => n.id));
      const visible = adjSet(prodIds);
      visibleNodes = allNodes.filter(n => visible.has(n.id) &&
        ['Product', 'SalesOrder', 'Billing'].includes(n.type));
    } else if (filterType === 'flow') {
      // Only complete SO→DEL→BILL→JE chains
      const jeIds = new Set(allNodes.filter(n => n.type === 'JournalEntry').map(n => n.id));
      const billingWithJE = new Set(allEdges.filter(e => jeIds.has(e.target)).map(e => e.source));
      const delWithBill = new Set(allEdges.filter(e => billingWithJE.has(e.target)).map(e => e.source));
      const soWithDel = new Set(allEdges.filter(e => delWithBill.has(e.target)).map(e => e.source));
      const visible = new Set([...soWithDel, ...delWithBill, ...billingWithJE, ...jeIds]);
      allEdges.forEach(e => {
        if (visible.has(e.source)) visible.add(e.target);
        if (visible.has(e.target)) visible.add(e.source);
      });
      visibleNodes = allNodes.filter(n => visible.has(n.id));
    } else {
      visibleNodes = allNodes;
    }

    const visibleIds = new Set(visibleNodes.map(n => n.id));
    visibleEdges = allEdges.filter(e => visibleIds.has(e.source) && visibleIds.has(e.target));

    setNodeCount(visibleNodes.length);
    setEdgeCount(visibleEdges.length);

    // Clear SVG
    const svg = d3.select(el);
    svg.selectAll('*').remove();

    // Arrow markers
    const defs = svg.append('defs');
    Object.entries(TYPE_COLOR).forEach(([type, color]) => {
      defs.append('marker')
        .attr('id', `arrow-${type}`)
        .attr('viewBox', '0 -4 8 8')
        .attr('refX', 16).attr('refY', 0)
        .attr('markerWidth', 5).attr('markerHeight', 5)
        .attr('orient', 'auto')
        .append('path').attr('d', 'M0,-4L8,0L0,4')
        .attr('fill', color).attr('opacity', 0.5);
    });

    const g = svg.append('g');

    // Zoom behavior
    const zoom = d3.zoom()
      .scaleExtent([0.05, 5])
      .on('zoom', e => g.attr('transform', e.transform));
    svg.call(zoom);
    zoomRef.current = zoom;

    const nodes = visibleNodes.map(n => ({ ...n }));
    const edges = visibleEdges.map(e => ({ ...e }));

    nodesRef.current = nodes;
    edgesRef.current = edges;

    // Edges
    const link = g.append('g').selectAll('line')
      .data(edges).enter().append('line')
      .attr('stroke', d => {
        const t = nodes.find(n => n.id === d.target);
        return t ? TYPE_COLOR[t.type] : '#333';
      })
      .attr('stroke-opacity', 0.3)
      .attr('stroke-width', 1)
      .attr('class', 'edge-line')
      .attr('marker-end', d => {
        const t = nodes.find(n => n.id === d.target);
        return t ? `url(#arrow-${t.type})` : '';
      });

    // Node groups
    const nodeG = g.append('g').selectAll('g')
      .data(nodes).enter().append('g')
      .attr('class', 'node-grp')
      .style('cursor', 'pointer')
      .call(d3.drag()
        .on('start', (event, d) => {
          if (!event.active) simulationRef.current.alphaTarget(0.3).restart();
          d.fx = d.x; d.fy = d.y;
        })
        .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y; })
        .on('end', (event, d) => {
          if (!event.active) simulationRef.current.alphaTarget(0);
          d.fx = null; d.fy = null;
        })
      );

    // Glow effect for Customer nodes
    nodeG.filter(d => d.type === 'Customer')
      .append('circle')
      .attr('r', 18)
      .attr('fill', 'none')
      .attr('stroke', TYPE_COLOR.Customer)
      .attr('stroke-opacity', 0.15)
      .attr('stroke-width', 8);

    nodeG.append('circle')
      .attr('r', d => TYPE_RADIUS[d.type] || 5)
      .attr('fill', d => TYPE_COLOR[d.type] || '#888')
      .attr('fill-opacity', 0.85)
      .attr('stroke', d => TYPE_COLOR[d.type] || '#888')
      .attr('stroke-width', 1.5)
      .attr('stroke-opacity', 0.7)
      .attr('class', 'node-circle');

    // Labels for non-leaf nodes
    nodeG.filter(d => ['Customer', 'Plant'].includes(d.type))
      .append('text')
      .attr('dy', d => d.type === 'Customer' ? -18 : -12)
      .attr('text-anchor', 'middle')
      .attr('fill', d => TYPE_COLOR[d.type])
      .attr('font-size', '10px')
      .attr('font-family', 'DM Sans, sans-serif')
      .attr('font-weight', 500)
      .attr('pointer-events', 'none')
      .text(d => d.label);

    // Hover popup
    nodeG
      .on('mouseover', (event, d) => {
        const rect = el.getBoundingClientRect();
        setPopup({ node: d, x: event.clientX - rect.left, y: event.clientY - rect.top });
      })
      .on('mousemove', (event) => {
        const rect = el.getBoundingClientRect();
        setPopup(p => p ? { ...p, x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
      })
      .on('mouseout', () => setPopup(null));

    svg.on('click', () => {
      // Clear highlights on bg click
      nodeG.selectAll('.node-circle').attr('fill-opacity', 0.85).attr('stroke-opacity', 0.7);
      link.attr('stroke-opacity', 0.3).attr('stroke-width', 1);
    });

    // Simulation
    const sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(edges).id(d => d.id)
        .distance(d => {
          const s = nodes.find(n => n.id === (d.source?.id || d.source));
          const t = nodes.find(n => n.id === (d.target?.id || d.target));
          if (!s || !t) return 50;
          if (s.type === 'Customer' || t.type === 'Customer') return 140;
          if (s.type === 'Plant' || t.type === 'Plant') return 80;
          if (s.type === 'Product' || t.type === 'Product') return 60;
          return 40;
        }).strength(0.5))
      .force('charge', d3.forceManyBody().strength(d => {
        if (d.type === 'Customer') return -600;
        if (d.type === 'Plant') return -200;
        return -80;
      }))
      .force('center', d3.forceCenter(W / 2, H / 2))
      .force('collision', d3.forceCollide().radius(d => (TYPE_RADIUS[d.type] || 5) + 5))
      .on('tick', () => {
        link
          .attr('x1', d => d.source.x).attr('y1', d => d.source.y)
          .attr('x2', d => d.target.x).attr('y2', d => d.target.y);
        nodeG.attr('transform', d => `translate(${d.x},${d.y})`);
      });

    simulationRef.current = sim;
  }, []);

  useEffect(() => {
    if (graphData) buildGraph(graphData, filter);
  }, [graphData, filter, buildGraph]);

  // Handle external highlights (from chat)
  useEffect(() => {
    if (!svgRef.current || !highlightNodes || !graphData) return;
    const svg = d3.select(svgRef.current);
    const highlightSet = new Set(highlightNodes);

    if (highlightNodes.length === 0) {
      svg.selectAll('.node-circle').attr('fill-opacity', 0.85).attr('stroke-opacity', 0.7);
      svg.selectAll('.edge-line').attr('stroke-opacity', 0.3).attr('stroke-width', 1);
      return;
    }

    // Also include neighbors
    const expanded = new Set(highlightNodes);
    edgesRef.current.forEach(e => {
      const s = e.source?.id || e.source;
      const t = e.target?.id || e.target;
      if (highlightSet.has(s)) expanded.add(t);
      if (highlightSet.has(t)) expanded.add(s);
    });

    svg.selectAll('.node-grp').selectAll('.node-circle')
      .attr('fill-opacity', d => expanded.has(d.id) ? 1 : 0.08)
      .attr('stroke-opacity', d => expanded.has(d.id) ? 1 : 0.05);

    svg.selectAll('.edge-line')
      .attr('stroke-opacity', d => {
        const s = d.source?.id || d.source;
        const t = d.target?.id || d.target;
        return (expanded.has(s) && expanded.has(t)) ? 0.8 : 0.03;
      })
      .attr('stroke-width', d => {
        const s = d.source?.id || d.source;
        const t = d.target?.id || d.target;
        return (highlightSet.has(s) || highlightSet.has(t)) ? 2 : 1;
      });

    // Auto-zoom to highlighted nodes
    const highlightedPositions = nodesRef.current.filter(n => highlightSet.has(n.id) && n.x && n.y);
    if (highlightedPositions.length > 0 && zoomRef.current) {
      const xs = highlightedPositions.map(n => n.x);
      const ys = highlightedPositions.map(n => n.y);
      const x0 = Math.min(...xs) - 80, x1 = Math.max(...xs) + 80;
      const y0 = Math.min(...ys) - 80, y1 = Math.max(...ys) + 80;
      const el = svgRef.current;
      const scale = Math.min(2.5, 0.9 / Math.max((x1 - x0) / el.clientWidth, (y1 - y0) / el.clientHeight));
      const tx = el.clientWidth / 2 - scale * (x0 + x1) / 2;
      const ty = el.clientHeight / 2 - scale * (y0 + y1) / 2;
      d3.select(el).transition().duration(600)
        .call(zoomRef.current.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
    }
  }, [highlightNodes, graphData]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      {loading && (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'center', color: 'var(--text2)', fontSize: 13,
          fontFamily: 'var(--font-mono)',
        }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ marginBottom: 8, opacity: 0.6 }}>◌</div>
            Loading graph…
          </div>
        </div>
      )}

      <svg ref={svgRef} style={{ width: '100%', height: '100%' }} />

      {/* Bottom stats */}
      <div style={{
        position: 'absolute', bottom: 16, left: 16,
        display: 'flex', gap: 8, zIndex: 5,
      }}>
        {[
          { label: 'nodes', val: nodeCount },
          { label: 'edges', val: edgeCount },
        ].map(s => (
          <div key={s.label} style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 6, padding: '4px 10px', fontSize: 11,
            fontFamily: 'var(--font-mono)', color: 'var(--text2)',
            display: 'flex', gap: 5,
          }}>
            <strong style={{ color: 'var(--text)' }}>{s.val}</strong> {s.label}
          </div>
        ))}
        <button
          onClick={() => {
            if (simulationRef.current) simulationRef.current.alpha(0.3).restart();
            const el = svgRef.current;
            if (el && zoomRef.current) {
              d3.select(el).transition().duration(400)
                .call(zoomRef.current.transform, d3.zoomIdentity);
            }
          }}
          style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 6, padding: '4px 10px', fontSize: 11,
            color: 'var(--text2)', cursor: 'pointer',
            fontFamily: 'var(--font-mono)',
          }}
        >↺ Reset</button>
      </div>

      {/* Node popup */}
      {popup && (
        <NodePopup node={popup.node} x={popup.x} y={popup.y}
          containerW={svgRef.current?.clientWidth || 800}
          containerH={svgRef.current?.clientHeight || 600} />
      )}
    </div>
  );
}

function NodePopup({ node, x, y, containerW, containerH }) {
  const w = 260, maxH = 280;
  const left = x + w > containerW - 10 ? x - w - 10 : x + 16;
  const top = y + maxH > containerH - 10 ? y - maxH : y + 16;
  const color = TYPE_COLOR[node.type] || '#888';

  const fields = Object.entries(node.data || {})
    .map(([k, v]) => [k, formatVal(k, v)])
    .filter(([, v]) => v !== null)
    .slice(0, 9);

  return (
    <div style={{
      position: 'absolute', left, top,
      background: 'var(--surface)', border: '1px solid var(--border2)',
      borderRadius: 10, padding: '12px 14px', width: w,
      boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
      zIndex: 100, pointerEvents: 'none',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{
          fontSize: 10, fontFamily: 'var(--font-mono)', padding: '2px 7px',
          borderRadius: 4, background: color + '22', color, border: `1px solid ${color}44`,
          textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
        }}>{node.type}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{node.label}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {fields.map(([k, v]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
            <span style={{ color: 'var(--text3)' }}>{camelToLabel(k).slice(0, 22)}</span>
            <span style={{ color: 'var(--text)', fontFamily: 'var(--font-mono)', textAlign: 'right', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

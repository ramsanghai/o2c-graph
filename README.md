# SAP O2C Graph Intelligence Platform

> Forward Deployed Engineer Assessment · Dodge AI

A **graph-based data modeling and conversational query system** for SAP Order-to-Cash data. Built with React, Node.js/Express, SQLite, D3.js, and the Anthropic Claude API.

**Live Demo:** _[your-deployment-url.onrender.com]_  
**Stack:** React · Node/Express · SQLite · D3.js · Anthropic Claude API

---

## Screenshots

| Graph View | Analytics Dashboard |
|---|---|
| Interactive force graph with 700+ nodes | Monthly cash flow, flow completeness, top products |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (React)                        │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │  GraphView   │  │  ChatPanel   │  │  CashflowView    │  │
│  │  D3 Force    │  │  NL → Query  │  │  D3 Charts       │  │
│  │  Graph       │  │  + History   │  │  Analytics       │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────────────┘  │
│         │ highlight       │ POST /api/query                  │
└─────────┼─────────────────┼───────────────────────────────-─┘
          │                 │
┌─────────┼─────────────────┼──────────────────────────────────┐
│         │    Backend (Node/Express)                          │
│         │                 │                                  │
│  GET /api/graph     POST /api/query                          │
│         │                 │                                  │
│  ┌──────▼──────┐  ┌───────▼────────────────────────────┐    │
│  │  SQLite DB  │  │         LLM Pipeline               │    │
│  │  o2c.db     │  │  1. Claude generates SQL           │    │
│  │  268KB      │  │  2. Backend executes on SQLite     │    │
│  │  16 tables  │  │  3. Returns {answer, results,      │    │
│  └─────────────┘  │         highlight_nodes, sql}      │    │
│                   └────────────────────────────────────┘    │
│  GET /api/stats   GET /api/cashflow   GET /api/health        │
└──────────────────────────────────────────────────────────────┘
```

---

## Features

### Graph Visualization
- **700+ nodes** across 7 entity types: Customer, Sales Order, Delivery, Billing, Journal Entry, Product, Plant
- **D3 force-directed layout** with physics simulation — clusters emerge naturally
- **Interactive:** hover for metadata popup, drag nodes, zoom/pan
- **4 filter modes:** All / Customer focus / Full Flow / Products
- **Highlight sync:** when LLM answers a query, referenced nodes light up on the graph with auto-zoom

### Conversational Query Interface
- **Natural language → SQL** via Claude: user asks in plain English, Claude writes the SQL
- **Backend executes the SQL** on real SQLite data — zero hallucination on results
- **Self-healing SQL:** if generated SQL errors, Claude automatically fixes it
- **Conversation memory:** last 8 turns sent as context for follow-up questions
- **Structured responses:** `{answer, sql, results, highlight_nodes, insight}`
- **Viewable SQL:** every answer shows the underlying SQL query (expandable)

### Cash Flow Analytics
- **Monthly Billed vs Collected** bar chart (D3)
- **Order Flow Completeness** donut chart (Complete / Delivered Not Billed / etc.)
- **Top 10 Products by Revenue** with inline bar indicators
- **Customer Billing Summary** with percentage share breakdown

### Guardrails
- System prompt-level guardrail (not client-side regex — more robust)
- Off-topic queries rejected: general knowledge, coding help, creative writing, math
- Returns explicit `guardrail: true` flag so UI can display the rejection clearly

---

## Database Schema

16 tables, 268KB SQLite. Key relationships:

```sql
-- Full O2C Flow Join
SELECT soh.salesOrder, odh.deliveryDocument, bdh.billingDocument, je.accountingDocument
FROM sales_order_headers soh
JOIN outbound_delivery_items odi ON odi.referenceSdDocument = soh.salesOrder
JOIN outbound_delivery_headers odh ON odh.deliveryDocument = odi.deliveryDocument
JOIN billing_document_items bdi ON bdi.referenceSdDocument = odh.deliveryDocument
JOIN billing_document_headers bdh ON bdh.billingDocument = bdi.billingDocument
JOIN journal_entries je ON je.referenceDocument = bdh.billingDocument
```

---

## LLM Prompting Strategy

### Why Text-to-SQL over Dataset-in-Context?

| Approach | Accuracy | Speed | Scalability |
|---|---|---|---|
| Dataset-in-context (send all JSON) | High for small data | Slow (200KB/request) | Poor (token limit) |
| **Text-to-SQL (our approach)** | **100% grounded** | **Fast** | **Scales to millions of rows** |

### Prompt Design

The system prompt includes:
1. **Full schema** with every table, column, FK relationship, and status code meanings
2. **Explicit JOIN paths** written in plain English (most LLMs struggle with multi-hop joins)
3. **Response format spec** as a JSON schema with `highlight_nodes` in a specific format
4. **Guardrail instruction** with exact text to return for off-topic queries
5. **SQLite-specific notes** (boolean stored as 'True'/'False', CAST for numerics, etc.)

### Self-Healing

If generated SQL fails:
```
1. Execute SQL → error
2. Send error back to Claude with context
3. Claude rewrites the SQL
4. Execute fixed SQL
5. If still failing, return answer without results
```

---

## Graph Model Design Decisions

**Why force-directed over hierarchical?**
- O2C data is a network, not a tree. A single customer has 10-30 orders, each with multiple deliveries and billings.
- Force simulation naturally surfaces hub nodes (customers, high-volume products) as visual anchors.
- Hierarchical layout would require choosing a root — ambiguous for this domain.

**Why include Products and Plants in graph?**
- The assignment explicitly lists "Purchase Order Item → Material" and "Delivery → Plant" as required relationships.
- Products as nodes lets users visually explore which materials flow through which customers.

**Node size encoding:**
- Customers: r=13 (largest — entry point of O2C)
- Plants: r=8 (intermediate)
- All others: r=5-7 (uniform)

---

## Quick Start

### Prerequisites
- Node.js 18+
- Anthropic API key (get free at console.anthropic.com)

### Setup

```bash
# Clone the repo
git clone https://github.com/your-username/o2c-graph
cd o2c-graph

# Install dependencies
npm run install:all

# Configure backend
cd backend
cp .env.example .env
# Edit .env and add: ANTHROPIC_API_KEY=sk-ant-...
cd ..

# Start both servers
# Terminal 1:
cd backend && npm run dev

# Terminal 2:
cd frontend && npm start
```

Open http://localhost:3000

---

## Deployment (Render.com — Free Tier)

1. Push to GitHub
2. Go to render.com → New → Blueprint
3. Connect your repo
4. Set env var `ANTHROPIC_API_KEY` on the backend service
5. Set `REACT_APP_API_URL` on frontend to the backend service URL
6. Deploy → get live URL

Alternatively: backend on Railway (free), frontend on Vercel (free).

---

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `GET /api/health` | GET | Health check + DB status |
| `GET /api/graph` | GET | Full graph nodes + edges |
| `GET /api/stats` | GET | Dashboard stats (counts, totals) |
| `GET /api/cashflow` | GET | Analytics data (monthly, products, customers) |
| `POST /api/query` | POST | NL query → {answer, sql, results, highlight_nodes} |

---

## Example Queries

```
"Which products are linked to the most billing documents?"
→ SQL: SELECT material, COUNT(DISTINCT billingDocument) FROM billing_document_items GROUP BY material ORDER BY COUNT DESC LIMIT 10

"Trace the full flow for billing document 90504248"
→ Joins all 5 tables, returns SO → DEL → BILL → JE chain, highlights nodes in graph

"Show sales orders that are delivered but not billed"
→ WHERE overallDeliveryStatus='C' AND (overallOrdReltdBillgStatus != 'C' OR overallOrdReltdBillgStatus = '')

"Which customer has the highest outstanding balance?"
→ SUM of billing amounts grouped by soldToParty, joined with business_partners

"Find all cancelled billing documents and their original orders"
→ JOIN billing_document_cancellations with billing_document_items to trace back to sales orders
```

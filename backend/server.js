require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const Database = require('better-sqlite3');
const Groq = require('groq-sdk');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// ── DATABASE ──────────────────────────────────────────────────────────────────
const db = new Database(path.join(__dirname, 'o2c.db'), { readonly: true });

function query(sql, params = []) {
  try {
    return db.prepare(sql).all(...params);
  } catch (err) {
    throw new Error(`SQL Error: ${err.message}\nQuery: ${sql}`);
  }
}

// ── ANTHROPIC CLIENT ──────────────────────────────────────────────────────────
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── SCHEMA DESCRIPTION FOR LLM ───────────────────────────────────────────────
const DB_SCHEMA = `
You are an expert SAP O2C (Order-to-Cash) data analyst. You have access to a SQLite database.

TABLES AND COLUMNS:

sales_order_headers:
  salesOrder (PK), salesOrderType, salesOrganization, distributionChannel,
  soldToParty (FK→business_partners.customer), creationDate, totalNetAmount,
  overallDeliveryStatus (A=Not Started, B=Partial, C=Complete),
  overallOrdReltdBillgStatus (A=Not Billed, B=Partial, C=Fully Billed, ''=Not Billed),
  transactionCurrency, requestedDeliveryDate, deliveryBlockReason, headerBillingBlockReason

sales_order_items:
  salesOrder (FK), salesOrderItem, material (FK→products.product),
  requestedQuantity, requestedQuantityUnit, netAmount, transactionCurrency,
  materialGroup, productionPlant (FK→plants.plant), storageLocation

billing_document_headers:
  billingDocument (PK), billingDocumentType, billingDocumentDate, billingDocumentIsCancelled,
  cancelledBillingDocument, totalNetAmount, transactionCurrency, companyCode, fiscalYear,
  accountingDocument (FK→journal_entries.accountingDocument), soldToParty (FK→business_partners.customer)

billing_document_items:
  billingDocument (FK), billingDocumentItem, material (FK→products.product),
  billingQuantity, billingQuantityUnit, netAmount, transactionCurrency,
  referenceSdDocument (FK→outbound_delivery_headers.deliveryDocument),
  referenceSdDocumentItem

outbound_delivery_headers:
  deliveryDocument (PK), shippingPoint, actualGoodsMovementDate,
  overallGoodsMovementStatus (A=Not Started, B=Partial, C=Complete),
  overallPickingStatus, creationDate

outbound_delivery_items:
  deliveryDocument (FK), deliveryDocumentItem, actualDeliveryQuantity,
  deliveryQuantityUnit, plant (FK→plants.plant),
  referenceSdDocument (FK→sales_order_headers.salesOrder),
  referenceSdDocumentItem (FK→sales_order_items.salesOrderItem),
  storageLocation

journal_entries:
  accountingDocument (PK), glAccount, referenceDocument (FK→billing_document_headers.billingDocument),
  costCenter, profitCenter, transactionCurrency, amountInTransactionCurrency,
  companyCodeCurrency, amountInCompanyCodeCurrency, postingDate, documentDate,
  accountingDocumentType, accountingDocumentItem, customer (FK→business_partners.customer),
  clearingDate, clearingAccountingDocument, fiscalYear, companyCode

payments_accounts_receivable:
  accountingDocument (PK), companyCode, fiscalYear, accountingDocumentItem,
  clearingDate, clearingAccountingDocument, amountInTransactionCurrency,
  transactionCurrency, amountInCompanyCodeCurrency, companyCodeCurrency,
  customer (FK→business_partners.customer), invoiceReference,
  postingDate, documentDate, glAccount, financialAccountType

business_partners:
  businessPartner, customer (PK-alt), businessPartnerFullName,
  businessPartnerName, organizationBpName1, organizationBpName2,
  industry, businessPartnerIsBlocked, creationDate

business_partner_addresses:
  businessPartner, addressId, cityName, country, postalCode,
  streetName, region, addressTimeZone

plants:
  plant (PK), plantName, salesOrganization, distributionChannel, division

products:
  product (PK), productType, productOldId, grossWeight, weightUnit,
  netWeight, productGroup, baseUnit, division

product_descriptions:
  product (FK), language, productDescription

billing_document_cancellations:
  billingDocument (PK), billingDocumentType, billingDocumentDate,
  billingDocumentIsCancelled, cancelledBillingDocument, totalNetAmount,
  transactionCurrency, companyCode, fiscalYear, accountingDocument, soldToParty

customer_company_assignments:
  customer (FK), companyCode, paymentTerms, reconciliationAccount,
  paymentMethodsList, paymentBlockingReason

customer_sales_area_assignments:
  customer (FK), salesOrganization, distributionChannel, division,
  customerPaymentTerms, creditControlArea, incotermsClassification

KEY JOIN PATHS (CRITICAL - always use these):
1. SalesOrder → Delivery:
   outbound_delivery_items.referenceSdDocument = sales_order_headers.salesOrder

2. Delivery → Billing:
   billing_document_items.referenceSdDocument = outbound_delivery_headers.deliveryDocument

3. Billing → JournalEntry:
   journal_entries.referenceDocument = billing_document_headers.billingDocument

4. Billing → Accounting:
   billing_document_headers.accountingDocument = journal_entries.accountingDocument

5. SalesOrder → Customer:
   sales_order_headers.soldToParty = business_partners.customer

6. Material → Description:
   product_descriptions.product = sales_order_items.material (or billing_document_items.material)
   AND product_descriptions.language = 'EN'

7. Full O2C Flow:
   sales_order_headers
   → outbound_delivery_items (ON odi.referenceSdDocument = soh.salesOrder)
   → outbound_delivery_headers (ON odh.deliveryDocument = odi.deliveryDocument)
   → billing_document_items (ON bdi.referenceSdDocument = odh.deliveryDocument)
   → billing_document_headers (ON bdh.billingDocument = bdi.billingDocument)
   → journal_entries (ON je.referenceDocument = bdh.billingDocument)

SQLITE NOTES:
- Use CAST(x AS REAL) for numeric comparisons on amount fields
- Dates are stored as ISO strings like '2025-04-02T00:00:00.000Z'
- Boolean fields are stored as 'True'/'False' strings
- Always use table aliases for readability
- For DISTINCT counts, always use COUNT(DISTINCT column)
`;

const SYSTEM_PROMPT = `${DB_SCHEMA}

GUARDRAIL (CRITICAL): You ONLY answer questions about this SAP O2C dataset.
If the user asks ANYTHING unrelated to SAP, Order-to-Cash, sales orders, deliveries, billing, payments, customers, products, or this dataset, respond with EXACTLY this JSON:
{"guardrail": true, "answer": "This system is designed to answer questions related to the Order-to-Cash dataset only. Please ask about sales orders, deliveries, billing documents, payments, customers, or products.", "sql": null, "results": null, "highlight_nodes": []}

For valid O2C questions, respond with ONLY a JSON object (no markdown, no extra text):
{
  "guardrail": false,
  "sql": "SELECT ...",
  "answer": "Natural language answer with specific document IDs and INR amounts",
  "highlight_nodes": ["SO_740506", "D_80737721", "B_90504248", "J_9400000205"],
  "table_title": "Optional title for result table",
  "insight": "One key business insight from this data"
}

HIGHLIGHT NODE ID FORMAT:
- Sales Order: SO_<salesOrder>  e.g. SO_740506
- Delivery: D_<deliveryDocument>  e.g. D_80737721
- Billing: B_<billingDocument>  e.g. B_90504248
- Journal Entry: J_<accountingDocument>  e.g. J_9400000205
- Customer: C_<customer>  e.g. C_320000083

RULES:
1. Always write valid SQLite SQL
2. Include real document numbers and amounts (in INR) in your answer
3. Limit result tables to 20 rows max using LIMIT
4. For trace queries, include ALL nodes in the flow in highlight_nodes
5. Never fabricate data - only state what the SQL returns
6. For "broken flow": delivered_not_billed = delivery exists but deliveryDocument NOT IN (SELECT referenceSdDocument FROM billing_document_items)
7. For "billed without delivery": billingDocument where referenceSdDocument NOT IN (SELECT deliveryDocument FROM outbound_delivery_headers)`;

// ── GRAPH DATA ENDPOINT ───────────────────────────────────────────────────────
app.get('/api/graph', (req, res) => {
  const nodes = [];
  const edges = [];
  const nodeIds = new Set();

  function addNode(id, type, label, data) {
    if (!nodeIds.has(id)) {
      nodeIds.add(id);
      nodes.push({ id, type, label, data });
    }
  }

  function addEdge(source, target, rel) {
    if (nodeIds.has(source) && nodeIds.has(target)) {
      edges.push({ source, target, rel });
    }
  }

  // Customers
const customers = query(`
  SELECT bp.customer, bp.organizationBpName1, bp.businessPartnerFullName,
         bp.industry, bpa.cityName, bpa.country
  FROM business_partners bp
  LEFT JOIN business_partner_addresses bpa ON bpa.businessPartner = bp.businessPartner
  WHERE bp.customer IS NOT NULL
`);
  customers.forEach(c => {
    addNode(`C_${c.customer}`, 'Customer',
      (c.organizationBpName1 || c.businessPartnerFullName || c.customer).substring(0, 25),
      c);
  });

  // Sales Orders
  const salesOrders = query('SELECT * FROM sales_order_headers');
  salesOrders.forEach(so => {
    addNode(`SO_${so.salesOrder}`, 'SalesOrder', `SO ${so.salesOrder}`, so);
    const cid = `C_${so.soldToParty}`;
    if (nodeIds.has(cid)) addEdge(cid, `SO_${so.salesOrder}`, 'PLACED');
  });

  // Products (linked to sales order items)
  const materials = query(`
    SELECT DISTINCT soi.material, pd.productDescription, p.productGroup, p.productType
    FROM sales_order_items soi
    LEFT JOIN product_descriptions pd ON pd.product = soi.material AND pd.language = 'EN'
    LEFT JOIN products p ON p.product = soi.material
  `);
  materials.forEach(m => {
    if (m.material) {
      addNode(`P_${m.material}`, 'Product',
        (m.productDescription || m.material).substring(0, 20), m);
    }
  });

  // SO → Product edges (via items)
 const soItems = query('SELECT DISTINCT salesOrder FROM sales_order_items');
  soItems.forEach(item => {
  const sid = `SO_${item.salesOrder}`;
  // skip product linking for now
});

  // Plants
  const plants = query('SELECT plant, plantName FROM plants LIMIT 15');
  plants.forEach(p => {
    addNode(`PL_${p.plant}`, 'Plant', p.plantName || p.plant, p);
  });

  // Deliveries
  const deliveries = query('SELECT * FROM outbound_delivery_headers');
  deliveries.forEach(d => {
    addNode(`D_${d.deliveryDocument}`, 'Delivery', `DEL ${d.deliveryDocument}`, d);
  });

  // SO → Delivery (via delivery items)
  const deliItems = query(`
    SELECT DISTINCT deliveryDocument, referenceSdDocument, plant
    FROM outbound_delivery_items
    WHERE referenceSdDocument != ''
  `);
  deliItems.forEach(di => {
    const sid = `SO_${di.referenceSdDocument}`;
    const did = `D_${di.deliveryDocument}`;
    if (nodeIds.has(sid) && nodeIds.has(did)) {
      addEdge(sid, did, 'DELIVERED_VIA');
    }
    // Delivery → Plant
    const plid = `PL_${di.plant}`;
    if (di.plant && nodeIds.has(did) && nodeIds.has(plid)) {
      addEdge(did, plid, 'SHIPS_FROM');
    }
  });

  // Billing Documents
  const billings = query('SELECT * FROM billing_document_headers');
  billings.forEach(b => {
    addNode(`B_${b.billingDocument}`, 'Billing', `BILL ${b.billingDocument}`, b);
    const cid = `C_${b.soldToParty}`;
    if (nodeIds.has(cid)) addEdge(cid, `B_${b.billingDocument}`, 'BILLED_TO');
  });

  // Delivery → Billing (via billing items)
  const billItems = query(`
    SELECT DISTINCT billingDocument, referenceSdDocument
    FROM billing_document_items
    WHERE referenceSdDocument != ''
  `);
  billItems.forEach(bi => {
    const did = `D_${bi.referenceSdDocument}`;
    const bid = `B_${bi.billingDocument}`;
    if (nodeIds.has(did) && nodeIds.has(bid)) {
      addEdge(did, bid, 'BILLED_AS');
    }
  });

  // Journal Entries
  const journals = query(`
    SELECT accountingDocument, referenceDocument, customer,
           amountInTransactionCurrency, postingDate, accountingDocumentType,
           clearingDate, companyCode
    FROM journal_entries
    GROUP BY accountingDocument
  `);
  journals.forEach(j => {
    addNode(`J_${j.accountingDocument}`, 'JournalEntry', `JE ${j.accountingDocument}`, j);
    const bid = `B_${j.referenceDocument}`;
    if (nodeIds.has(bid)) {
      addEdge(bid, `J_${j.accountingDocument}`, 'RECORDED_IN');
    }
  });

  // Payments
  const payments = query(`
    SELECT accountingDocument, customer, clearingDate,
           amountInTransactionCurrency, postingDate, companyCode
    FROM payments_accounts_receivable
    GROUP BY accountingDocument
    LIMIT 50
  `);
  payments.forEach(p => {
    const pid = `PAY_${p.accountingDocument}`;
    addNode(pid, 'Payment', `PAY ${p.accountingDocument}`, p);
    // Link payment to journal entry if same accounting doc
    const jid = `J_${p.accountingDocument}`;
    if (nodeIds.has(jid)) {
      addEdge(jid, pid, 'CLEARED_BY');
    }
  });

  res.json({ nodes, edges });
});

// ── STATS ENDPOINT ────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const stats = {
    salesOrders: query('SELECT COUNT(*) as c FROM sales_order_headers')[0].c,
    deliveries: query('SELECT COUNT(*) as c FROM outbound_delivery_headers')[0].c,
    billingDocs: query('SELECT COUNT(*) as c FROM billing_document_headers')[0].c,
    journalEntries: query('SELECT COUNT(*) as c FROM journal_entries')[0].c,
  customers: query('SELECT COUNT(*) as c FROM business_partners')[0].c,
    products: query('SELECT COUNT(*) as c FROM products')[0].c,
    payments: query('SELECT COUNT(*) as c FROM payments_accounts_receivable')[0].c,
    plants: query('SELECT COUNT(*) as c FROM plants')[0].c,
    totalRevenue: query("SELECT COALESCE(SUM(CAST(totalNetAmount AS REAL)),0) as t FROM billing_document_headers WHERE billingDocumentIsCancelled = 'False'")[0].t,
   cancelledBillings: query("SELECT COUNT(*) as c FROM billing_document_headers WHERE billingDocumentIsCancelled = 'True'")[0].c,
    deliveredNotBilled: query(`
      SELECT COUNT(DISTINCT odh.deliveryDocument) as c
      FROM outbound_delivery_headers odh
      WHERE odh.deliveryDocument NOT IN (
        SELECT DISTINCT referenceSdDocument FROM billing_document_items WHERE referenceSdDocument != ''
      )
    `)[0].c,
    billedNotDelivered: query(`
      SELECT COUNT(DISTINCT bdi.referenceSdDocument) as c
      FROM billing_document_items bdi
      WHERE bdi.referenceSdDocument NOT IN (
        SELECT deliveryDocument FROM outbound_delivery_headers
      ) AND bdi.referenceSdDocument != ''
    `)[0].c,
  };
  res.json(stats);
});

// ── CASHFLOW ENDPOINT ─────────────────────────────────────────────────────────
app.get('/api/cashflow', (req, res) => {
  // Monthly billing amounts
  const monthly = query(`
    SELECT
      substr(billingDocumentDate, 1, 7) as month,
      SUM(CAST(totalNetAmount AS REAL)) as billed,
      COUNT(*) as doc_count
    FROM billing_document_headers
    WHERE billingDocumentIsCancelled = 'False'
      AND billingDocumentDate != 'None'
      AND billingDocumentDate != ''
    GROUP BY month
    ORDER BY month
  `);

  // Monthly payments received
  const paymentsMonthly = query(`
    SELECT
      substr(postingDate, 1, 7) as month,
      SUM(CAST(amountInTransactionCurrency AS REAL)) as received
    FROM payments_accounts_receivable
    WHERE postingDate != 'None' AND postingDate != ''
    GROUP BY month
    ORDER BY month
  `);

  // Customer aging buckets (outstanding amounts)
  const aging = query(`
    SELECT
      bp.organizationBpName1 as customer,
      bp.customer as customerId,
      SUM(CAST(bdh.totalNetAmount AS REAL)) as totalBilled,
      COUNT(bdh.billingDocument) as invoiceCount
    FROM billing_document_headers bdh
    JOIN business_partners bp ON bp.customer = bdh.soldToParty
    WHERE bdh.billingDocumentIsCancelled = 'False'
    GROUP BY bdh.soldToParty
    ORDER BY totalBilled DESC
  `);

  // Top products by revenue
  const topProducts = query(`
    SELECT
      COALESCE(pd.productDescription, bdi.material) as product,
      COUNT(DISTINCT bdi.billingDocument) as billing_count,
      SUM(CAST(bdi.netAmount AS REAL)) as revenue
    FROM billing_document_items bdi
    LEFT JOIN product_descriptions pd ON pd.product = bdi.material AND pd.language = 'EN'
    GROUP BY bdi.material
    ORDER BY revenue DESC
    LIMIT 10
  `);

  // Flow completeness breakdown
  const flowStatus = query(`
    SELECT
      CASE
        WHEN soh.overallDeliveryStatus = 'C' AND soh.overallOrdReltdBillgStatus = 'C' THEN 'Complete (Delivered + Billed)'
        WHEN soh.overallDeliveryStatus = 'C' AND (soh.overallOrdReltdBillgStatus != 'C' OR soh.overallOrdReltdBillgStatus = '') THEN 'Delivered, Not Billed'
        WHEN soh.overallDeliveryStatus != 'C' AND soh.overallOrdReltdBillgStatus = 'C' THEN 'Billed, Not Delivered'
        WHEN soh.overallDeliveryStatus = 'A' OR soh.overallDeliveryStatus = '' THEN 'Not Started'
        ELSE 'In Progress'
      END as status,
      COUNT(*) as count
    FROM sales_order_headers soh
    GROUP BY status
    ORDER BY count DESC
  `);

  res.json({ monthly, paymentsMonthly, aging, topProducts, flowStatus });
});

// ── QUERY ENDPOINT (LLM + SQL) ────────────────────────────────────────────────
app.post('/api/query', async (req, res) => {
  const { message, history = [] } = req.body;

  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Message is required' });
  }

  // Build conversation history for Claude
  const messages = [];

  // Add prior turns (keep last 8 for context)
  const recentHistory = history.slice(-8);
  recentHistory.forEach(h => {
    messages.push({ role: h.role, content: h.content });
  });

  messages.push({ role: 'user', content: message });

  try {
    // Step 1: Ask Groq to generate SQL + answer plan
    const planResponse = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 1500,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages,
      ],
      temperature: 0.1,
    });

    const rawContent = planResponse.choices[0].message.content;

    // Parse JSON response
    let parsed;
    try {
      const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
      if (jsonMatch) parsed = JSON.parse(jsonMatch[0]);
    } catch (e) {
      parsed = { guardrail: false, sql: null, answer: rawContent, highlight_nodes: [] };
    }

    if (!parsed) {
      return res.json({
        answer: rawContent,
        sql: null,
        results: null,
        highlight_nodes: [],
        insight: null,
      });
    }

    // Guardrail triggered
    if (parsed.guardrail) {
      return res.json({
        answer: parsed.answer,
        sql: null,
        results: null,
        highlight_nodes: [],
        insight: null,
        guardrail: true,
      });
    }

    // Step 2: Execute the SQL
    let results = null;
    let sqlError = null;

    if (parsed.sql) {
      try {
        results = query(parsed.sql);
      } catch (err) {
        sqlError = err.message;

        // Try to self-heal: ask Groq to fix the SQL
        try {
          const fixResponse = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            max_tokens: 800,
            temperature: 0.1,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              ...messages,
              { role: 'assistant', content: rawContent },
              {
                role: 'user',
                content: `The SQL query failed with error: ${sqlError}. Please fix the SQL and respond with the corrected JSON only.`
              }
            ],
          });
          const fixedRaw = fixResponse.choices[0].message.content;
          const fixedMatch = fixedRaw.match(/\{[\s\S]*\}/);
          if (fixedMatch) {
            const fixedParsed = JSON.parse(fixedMatch[0]);
            if (fixedParsed.sql) {
              results = query(fixedParsed.sql);
              parsed = fixedParsed;
              sqlError = null;
            }
          }
        } catch (fixErr) {
          // Use original answer without results
        }
      }
    }

    return res.json({
      answer: parsed.answer || 'Query executed.',
      sql: parsed.sql || null,
      results: results ? results.slice(0, 50) : null,
      highlight_nodes: parsed.highlight_nodes || [],
      table_title: parsed.table_title || null,
      insight: parsed.insight || null,
      sql_error: sqlError || null,
    });

  } catch (err) {
    console.error('LLM Error:', err);
    if (err.status === 401) {
      return res.status(401).json({ error: 'Invalid Anthropic API key.' });
    }
    return res.status(500).json({ error: err.message });
  }
});

// ── HEALTH CHECK ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: 'connected', tables: db.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table'").get().c });
});

app.listen(PORT, () => {
  console.log(`\n🚀 O2C Backend running on http://localhost:${PORT}`);
  console.log(`📊 Database: o2c.db`);
  console.log(`🔑 Groq API Key: ${process.env.GROQ_API_KEY ? 'Set ✓' : 'MISSING - set GROQ_API_KEY in .env'}\n`);
});

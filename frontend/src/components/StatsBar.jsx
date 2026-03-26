import React from 'react';

export default function StatsBar({ stats }) {
  const chips = [
    { label: 'Sales Orders', val: stats.salesOrders, color: 'var(--c-salesorder)' },
    { label: 'Deliveries', val: stats.deliveries, color: 'var(--c-delivery)' },
    { label: 'Billing Docs', val: stats.billingDocs, color: 'var(--c-billing)' },
    { label: 'Journal Entries', val: stats.journalEntries, color: 'var(--c-journal)' },
    { label: 'Customers', val: stats.customers, color: 'var(--c-customer)' },
    { label: 'Products', val: stats.products, color: 'var(--c-product)' },
    { label: 'Total Revenue', val: `₹${(stats.totalRevenue / 100000).toFixed(1)}L`, color: 'var(--green)' },
    { label: 'Delivered Not Billed', val: stats.deliveredNotBilled, color: 'var(--orange)', alert: stats.deliveredNotBilled > 0 },
    { label: 'Cancelled Billings', val: stats.cancelledBillings, color: 'var(--red)', alert: stats.cancelledBillings > 0 },
  ];

  return (
    <div style={{
      height: 36,
      background: 'var(--surface)',
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 16px',
      gap: 8,
      flexShrink: 0,
      overflowX: 'auto',
    }}>
      {chips.map(chip => (
        <div key={chip.label} style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '3px 10px',
          borderRadius: 5,
          border: `1px solid ${chip.alert ? chip.color + '44' : 'var(--border)'}`,
          background: chip.alert ? chip.color + '11' : 'transparent',
          whiteSpace: 'nowrap', flexShrink: 0,
        }}>
          <span style={{ fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)' }}>{chip.label}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: chip.color, fontFamily: 'var(--font-mono)' }}>{chip.val}</span>
        </div>
      ))}
    </div>
  );
}

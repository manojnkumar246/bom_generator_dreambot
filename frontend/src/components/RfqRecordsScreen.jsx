import React, { useState, useEffect } from 'react';

export default function RfqRecordsScreen() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await fetch('http://localhost:8000/rfq/records');
      if (res.ok) {
        const data = await res.json();
        setRecords(data);
      }
    } catch (err) {
      console.warn('Failed to fetch RFQ records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* HEADER SECTION */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ background: '#fef3c7', color: '#b45309', padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600 }}>
              SUPPLIER SOURCING PACKAGES
            </span>
            <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem' }}>
              Automated ZIP Bundler
            </span>
          </div>
          <h2 style={{ margin: '8px 0 4px', fontSize: '1.5rem', fontWeight: 700 }}>Dispatched RFQ Packages</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Review generated procurement packages, automated engineering artifacts, and direct download links.
          </p>
        </div>

        <button 
          className="secondary-btn" 
          onClick={fetchRecords} 
          disabled={loading}
          style={{ padding: '8px 14px', fontSize: '0.85rem' }}
        >
          {loading ? 'Refreshing...' : 'Refresh Records'}
        </button>
      </div>

      {/* TABLE CARD */}
      <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
        {records.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
            <div style={{ fontSize: '2rem', marginBottom: '8px' }}>📦</div>
            <div style={{ fontWeight: 600, fontSize: '1rem', color: '#0f172a' }}>No RFQs Dispatched Yet</div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Go to the <b>Scaler Tool</b> tab, select customizable parts, and click <b>Generate RFQ Bundle</b> to create your first supplier quote package.
            </p>
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '12px 14px' }}>RFQ ID</th>
                <th style={{ padding: '12px 14px' }}>Vendor</th>
                <th style={{ padding: '12px 14px' }}>Product</th>
                <th style={{ padding: '12px 14px' }}>Parts Count</th>
                <th style={{ padding: '12px 14px' }}>Created Date</th>
                <th style={{ padding: '12px 14px' }}>Status</th>
                <th style={{ padding: '12px 14px', textAlign: 'right' }}>Package Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 14px', fontFamily: 'monospace', fontWeight: 600, color: '#2563eb' }}>
                    {r.rfq_id}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <div style={{ fontWeight: 600, color: '#0f172a' }}>{r.vendor_name}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{r.vendor_email || r.vendor_id}</div>
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: 500 }}>
                    {r.product_name}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{ background: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: '10px', fontWeight: 600 }}>
                      {r.parts_count} parts
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>
                    {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{
                      background: r.status === 'Ready' || r.status === 'Sent' ? '#dcfce7' : '#fef9c3',
                      color: r.status === 'Ready' || r.status === 'Sent' ? '#15803d' : '#854d0e',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600
                    }}>
                      {r.status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                    <a
                      href={r.download_url}
                      className="primary-btn"
                      style={{
                        textDecoration: 'none',
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                      download
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="7 10 12 15 17 10"></polyline>
                        <line x1="12" y1="15" x2="12" y2="3"></line>
                      </svg>
                      Download ZIP
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

    </div>
  );
}

import React, { useState, useEffect } from 'react';
import VendorRegistration from './VendorRegistration';
import RFQModal from './RFQModal';

export default function VendorList({ vendors, onAddVendor }) {
  const [showModal, setShowModal] = useState(false);
  const [showRFQModal, setShowRFQModal] = useState(false);
  const [rfqVendorId, setRfqVendorId] = useState('');
  const [rfqHistory, setRfqHistory] = useState([]);

  const fetchRfqHistory = async () => {
    try {
      const res = await fetch('http://localhost:8000/rfq/records');
      if (res.ok) {
        const data = await res.json();
        setRfqHistory(data);
      }
    } catch (e) {
      console.error('Error fetching RFQ records:', e);
    }
  };

  useEffect(() => {
    fetchRfqHistory();
  }, []);

  const handleOpenRFQ = (vendorId) => {
    setRfqVendorId(vendorId);
    setShowRFQModal(true);
  };

  const handleAddVendor = (vendor) => {
    onAddVendor(vendor);
    setShowModal(false);
  };

  return (
    <div className="fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <h2>Vendor Directory</h2>
          <p className="part-subtitle" style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Manage and view all registered manufacturing partners.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            Import CSV
          </button>
          <button className="btn btn-primary" onClick={() => setShowModal(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Add New Vendor
          </button>
        </div>
      </div>
      
      {vendors.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', background: 'white', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1" style={{ marginBottom: '16px' }}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          <h3 style={{ margin: '0 0 8px 0', color: 'var(--text-primary)' }}>No Vendors Found</h3>
          <p style={{ margin: '0 0 24px 0', color: 'var(--text-secondary)' }}>You haven't added any manufacturing partners yet.</p>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>Add Your First Vendor</button>
        </div>
      ) : (
        <div className="vendor-grid">
          {vendors.map(vendor => (
            <div key={vendor.vendorId} className="vendor-card">
              <div className="vendor-header" style={{ marginBottom: '10px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <h3>{vendor.companyName}</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="vendor-id">{vendor.vendorId}</span>
                    <span style={{ display: 'flex', alignItems: 'center', fontSize: '0.75rem', color: '#eab308', fontWeight: '600' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                      {vendor.rating || '4.0'}
                    </span>
                  </div>
                </div>
                {vendor.capacity === 'High Lead Time' ? (
                  <span style={{ fontSize: '0.65rem', fontWeight: 'bold', background: '#fef9c3', color: '#a16207', padding: '4px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>High Lead Time</span>
                ) : (
                  <span style={{ fontSize: '0.65rem', fontWeight: 'bold', background: '#dcfce7', color: '#166534', padding: '4px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>Available</span>
                )}
              </div>
              
              <div className="vendor-details">
                <div className="detail-row">
                  <span className="label">Est. Lead Time</span>
                  <span className="value">{vendor.leadTime || 'Unknown'}</span>
                </div>
                <div className="detail-row">
                  <span className="label">CIN</span>
                  <span className="value">{vendor.cin || '—'}</span>
                </div>
                <div className="detail-row">
                  <span className="label">GST</span>
                  <span className="value">{vendor.gstNumber || '—'}</span>
                </div>
                {vendor.address && (
                  <div className="detail-row full">
                    <span className="label">Address</span>
                    <span className="value">{vendor.address}</span>
                  </div>
                )}
              </div>
              
              <div className="vendor-services" style={{ flex: 1 }}>
                <h4>Capabilities</h4>
                <div className="service-tags">
                  {vendor.services && vendor.services.length > 0 ? (
                    vendor.services.map(s => <span key={s} className="service-tag">{s}</span>)
                  ) : (
                    <span className="no-services">No services listed</span>
                  )}
                </div>
              </div>

              <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end' }}>
                <button 
                  className="btn btn-secondary" 
                  style={{ fontSize: '0.75rem', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '4px', color: '#2563eb', borderColor: '#bfdbfe', background: '#eff6ff' }} 
                  onClick={() => handleOpenRFQ(vendor.vendorId)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  Generate & Send RFQ
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* RFQ DISPATCH HISTORY SECTION */}
      {rfqHistory.length > 0 && (
        <div style={{ marginTop: '40px', background: 'white', borderRadius: '10px', border: '1px solid var(--border-color)', padding: '24px', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>📋 Recent RFQ Dispatches</h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Track sent RFQ packages and download compiled ZIP archives.
              </p>
            </div>
            <button className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '4px 10px' }} onClick={fetchRfqHistory}>
              ↻ Refresh
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="part-table" style={{ width: '100%', fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th>RFQ ID</th>
                  <th>RECIPIENT VENDOR</th>
                  <th>PRODUCT / ASSEMBLY</th>
                  <th>PARTS</th>
                  <th>STATUS</th>
                  <th>DATE</th>
                  <th style={{ textAlign: 'center' }}>ZIP PACKAGE</th>
                </tr>
              </thead>
              <tbody>
                {rfqHistory.map(rfq => (
                  <tr key={rfq.rfq_id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600, color: '#2563eb' }}>{rfq.rfq_id}</td>
                    <td style={{ fontWeight: 500 }}>{rfq.vendor_name}</td>
                    <td>{rfq.product_name}</td>
                    <td>{rfq.parts_count} item(s)</td>
                    <td>
                      <span style={{ 
                        fontSize: '0.75rem', 
                        fontWeight: 600, 
                        color: '#166534', 
                        background: '#dcfce7', 
                        padding: '2px 8px', 
                        borderRadius: '4px' 
                      }}>
                        {rfq.status}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {rfq.created_at ? new Date(rfq.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <a 
                        href={rfq.download_url} 
                        download={rfq.zip_filename}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.75rem', padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                        Download ZIP
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Registration Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0 }}>Add New Vendor</h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Register a new manufacturing partner to your network.</p>
              </div>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>
            
            <div className="modal-body" style={{ padding: '0' }}>
              <div style={{ padding: '24px' }}>
                <VendorRegistration onAddVendor={handleAddVendor} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RFQ MODAL */}
      <RFQModal 
        isOpen={showRFQModal}
        onClose={() => { setShowRFQModal(false); fetchRfqHistory(); }}
        initialVendorId={rfqVendorId}
        vendors={vendors}
        onSuccess={() => fetchRfqHistory()}
      />
    </div>
  );
}

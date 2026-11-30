import React, { useEffect, useRef, useState } from 'react';
import VendorRegistration from './VendorRegistration';
import RFQModal from './RFQModal';
import { API_URL, request } from '../api';

export default function VendorList({ vendors, onAddVendor, onVendorsChanged }) {
  const [showModal, setShowModal] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [rfqVendorId, setRfqVendorId] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInput = useRef(null);

  useEffect(() => {
    let active = true;
    request('/rfq/records')
      .then(data => { if (active) setHistory(data); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);

  async function refreshHistory() {
    setHistoryLoading(true); setError('');
    try { setHistory(await request('/rfq/records')); }
    catch (e) { setError(e.message); }
    finally { setHistoryLoading(false); }
  }
  async function importVendors(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true); setError(''); setNotice('');
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await request('/import/vendors', { method: 'POST', body });
      await onVendorsChanged();
      setNotice(result.message);
    } catch (e) { setError(e.message); }
    finally { setImporting(false); }
  }
  async function register(vendor) {
    setRegistering(true);
    try { await onAddVendor(vendor); setShowModal(false); setNotice('Vendor successfully registered.'); }
    finally { setRegistering(false); }
  }

  return <div className="fade-in">
    <div className="section-toolbar">
      <div><h2>Vendor Directory</h2><p>Real registered manufacturing partners and prepared quotation packages.</p></div>
      <div className="action-group">
        <input ref={fileInput} hidden aria-label="Vendor directory CSV" type="file" accept=".csv" onChange={importVendors} />
        <button className="btn btn-secondary" disabled={importing} onClick={() => fileInput.current.click()}>{importing ? 'Importing...' : 'Import CSV'}</button>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>Add New Vendor</button>
      </div>
    </div>
    <p className="section-desc">Directory CSV: company_name (required), vendor_id, email, whatsapp_number, cin, gst_number, address, services (semicolon-separated). For part prices use BOM Generator &gt; Supplier Pricing.</p>
    {error && <div role="alert" className="error-banner">{error}</div>}
    {notice && <div role="status" className="success-banner">{notice}</div>}
    {!vendors.length ? <p>No vendors registered. Import a directory CSV or add a vendor.</p> :
      <div className="vendor-grid">{vendors.map(vendor => <article className="vendor-card" key={vendor.vendorId}>
        <div className="vendor-header"><div><h3>{vendor.companyName}</h3><span className="vendor-id">{vendor.vendorId}</span></div><span>{vendor.status || 'Not specified'}</span></div>
        <div className="vendor-details">
          {[['CIN', vendor.cin], ['GST', vendor.gstNumber], ['Address', vendor.address], ['Email', vendor.email], ['WhatsApp', vendor.whatsappNumber]].map(([label, value]) =>
            <div className="detail-row" key={label}><span className="label">{label}</span><span className="value">{value || 'Not provided'}</span></div>)}
        </div>
        <div className="vendor-services"><h4>Capabilities</h4><div className="service-tags">{vendor.services.length
          ? vendor.services.map(service => <span className="service-tag" key={service}>{service}</span>)
          : <span>No services listed</span>}</div></div>
        <button className="btn btn-secondary" disabled={vendor.status === 'Inactive'} title={vendor.status === 'Inactive' ? 'This vendor is inactive.' : 'Prepare a quotation ZIP and manual delivery drafts.'} onClick={() => setRfqVendorId(vendor.vendorId)}>Prepare RFQ Package</button>
      </article>)}</div>}

    <section className="saved-records">
      <div className="section-toolbar"><h3>RFQ Package History</h3><button className="btn btn-secondary" disabled={historyLoading} onClick={refreshHistory}>{historyLoading ? 'Loading...' : 'Refresh history'}</button></div>
      {!history.length ? <p>No RFQ packages have been prepared.</p> : <div className="table-scroll"><table className="part-table">
        <thead><tr><th>RFQ ID</th><th>Vendor</th><th>Product / title</th><th>Selected lines</th><th>Status</th><th>Created</th><th>Package</th></tr></thead>
        <tbody>{history.map(record => <tr key={record.rfq_id}>
          <td>{record.rfq_id}</td><td>{record.vendor_name}</td><td>{record.product_name}</td><td>{record.parts_count}</td>
          <td>{record.status === 'Prepared' ? 'Prepared - not sent' : `${record.status} (legacy record; delivery not verified)`}</td>
          <td>{record.created_at ? new Date(record.created_at).toLocaleString() : 'Not recorded'}</td>
          <td><a href={`${API_URL}${record.download_url}`} download>Download ZIP</a></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    {showModal && <div className="modal-overlay" onClick={() => { if (!registering) setShowModal(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Register vendor" className="modal-content" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape' && !registering) setShowModal(false); }}>
        <div className="section-toolbar"><h3>Register Vendor</h3><button type="button" className="btn btn-secondary" disabled={registering} onClick={() => setShowModal(false)}>Close</button></div>
        <VendorRegistration onAddVendor={register} />
      </section>
    </div>}
    {rfqVendorId !== null && <RFQModal vendors={vendors} initialVendorId={rfqVendorId} onClose={() => setRfqVendorId(null)} onSuccess={refreshHistory} />}
  </div>;
}

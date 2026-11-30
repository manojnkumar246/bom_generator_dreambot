import React, { useEffect, useState } from 'react';
import { API_URL, request } from '../api';

const EMPTY_PARTS = [];
export default function RFQModal({ vendors, initialVendorId = '', initialParts = EMPTY_PARTS, onClose, onSuccess }) {
  const [vendorId, setVendorId] = useState(initialVendorId);
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [title, setTitle] = useState(initialParts.length === 1 ? initialParts[0].partName : initialParts.length ? 'Selected parts quotation' : '');
  const [quantity, setQuantity] = useState('1');
  const [targetDelivery, setTargetDelivery] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const selectedVendorId = vendorId || vendors.find(v => v.status !== 'Inactive')?.vendorId || '';
  const product = products.find(p => p.id === productId);
  const canPrepare = selectedVendorId && (initialParts.length > 0 || product?.files.length > 0);

  useEffect(() => {
    let active = true;
    request('/products').then(data => { if (active) setProducts(data); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoadingProducts(false); });
    return () => { active = false; };
  }, []);

  function chooseProduct(id) {
    setProductId(id);
    const chosen = products.find(p => p.id === id);
    if (chosen) setTitle(chosen.name);
  }
  async function prepare(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const data = await request('/rfq/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: selectedVendorId, product_id: productId || null, product_name: title.trim(), batch_quantity: Number(quantity),
          parts: initialParts.map(p => ({
            part_id: String(p.partId), part_name: p.partName, part_number: p.partNumber,
            description: p.description || '', scalability_type: p.scalabilityType,
            quantity: (p.quantity > 0 ? p.quantity : 1) * Number(quantity)
          })), notes, target_delivery_date: targetDelivery || null
        })
      });
      setResult(data);
      await onSuccess?.(data);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="modal-overlay" onClick={() => { if (!busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label="Prepare RFQ" className="modal-content rfq-modal" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <div className="section-toolbar"><h3>Prepare Request for Quotation</h3><button type="button" className="btn btn-secondary" aria-label="Close RFQ" disabled={busy} onClick={onClose}>Close</button></div>
      {error && <div role="alert" className="error-banner">{error}</div>}
      {result ? <>
        <div role="status" className="success-banner"><strong>RFQ Package Prepared</strong><p>Not sent. Download the ZIP, then attach it to your email or WhatsApp draft and send it yourself.</p></div>
        <dl><dt>Tracking ID</dt><dd>{result.rfq_id}</dd><dt>Vendor</dt><dd>{result.vendor.company_name}</dd><dt>Package</dt><dd>{result.zip_filename} ({result.zip_size_formatted})</dd></dl>
        <h4>Actual package contents</h4>
        <ul>{result.included_files.map(file => <li key={file.filename}>{file.filename}</li>)}</ul>
        {result.missing_files?.length > 0 && <p>Not supplied (not fabricated): {result.missing_files.join(', ')}.</p>}
        <div className="action-group">
          <a className="btn btn-primary" href={`${API_URL}${result.download_url}`} download={result.zip_filename}>Download ZIP Package</a>
          {result.email_url ? <a className="btn btn-secondary" href={result.email_url}>Open email draft</a> : <span>No vendor email provided.</span>}
          {result.whatsapp_url ? <a className="btn btn-secondary" href={result.whatsapp_url} target="_blank" rel="noreferrer">Open WhatsApp draft</a> : <span>No valid vendor WhatsApp number provided.</span>}
          <button type="button" className="btn btn-secondary" onClick={onClose}>Done</button>
        </div>
      </> : <form onSubmit={prepare}>
        <fieldset className="form-fields" disabled={busy}>
          <div className="form-grid">
            <label className="form-group">Vendor partner *
              <select aria-label="Vendor partner" required value={selectedVendorId} onChange={e => setVendorId(e.target.value)}>
                <option value="" disabled>Select vendor</option>{vendors.map(v => <option disabled={v.status === 'Inactive'} key={v.vendorId} value={v.vendorId}>{v.companyName} ({v.vendorId})</option>)}
              </select>
            </label>
            <label className="form-group">Product attachments
              <select aria-label="Product attachments" value={productId} onChange={e => chooseProduct(e.target.value)}>
                <option value="">{initialParts.length ? 'Selected parts only' : 'Choose a saved product'}</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.files.length} files)</option>)}
              </select>
            </label>
            <label className="form-group full-width">Assembly / RFQ title *
              <input required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} />
            </label>
            <label className="form-group">Production batch quantity
              <input required type="number" min="1" step="1" max="1000000" value={quantity} onChange={e => setQuantity(e.target.value)} />
            </label>
            <label className="form-group">Target delivery
              <input placeholder="e.g. 10-14 Business Days" value={targetDelivery} onChange={e => setTargetDelivery(e.target.value)} />
            </label>
            <label className="form-group full-width">Manufacturing notes
              <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
            </label>
          </div>
          <p>{initialParts.length} real selected BOM line(s). {product ? `${product.files.length} saved attachment(s) selected.` : 'No product attachments selected.'}</p>
          {loadingProducts && <p role="status">Loading saved products...</p>}
          {!initialParts.length && !product?.files.length && <p>Choose a product with uploaded files, or select parts in Part Scalability first.</p>}
          <p>The package includes real input data only. Missing CAD, PCB files, guides and images are listed, never generated as substitutes.</p>
          <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy || loadingProducts || !canPrepare}>{busy ? 'Preparing...' : 'Prepare RFQ Package'}</button></div>
        </fieldset>
      </form>}
    </section>
  </div>;
}

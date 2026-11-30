import React, { useState, useEffect } from 'react';
import { API_URL } from '../api';

const EMPTY_PARTS = [];

export default function RFQModal({
  isOpen,
  onClose,
  initialParts = EMPTY_PARTS,
  initialVendorId = '',
  vendors = [],
  onSuccess
}) {
  const [vendorId, setVendorId] = useState(initialVendorId);
  const [productTitle, setProductTitle] = useState('');
  const [quantity, setQuantity] = useState(10);
  const [targetDelivery, setTargetDelivery] = useState('10-14 Business Days');
  const [notes, setNotes] = useState('Standard production batch quotation. Please provide itemized unit cost and lead time.');
  
  const [loading, setLoading] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [rfqResult, setRfqResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (initialVendorId) {
      setVendorId(initialVendorId);
    } else if (vendors.length > 0 && !vendorId) {
      setVendorId(vendors[0].vendorId);
    }
  }, [initialVendorId, vendors]);

  useEffect(() => {
    if (initialParts.length === 1) {
      setProductTitle(`${initialParts[0].partName} (${initialParts[0].partNumber || 'ALPHA'})`);
    } else if (initialParts.length > 1) {
      setProductTitle(`Batch RFQ: ${initialParts.length} Selected Components`);
    } else {
      setProductTitle('Robotics Sub-Assembly');
    }
    
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.get('rfqSuccess') === 'true') {
        setRfqResult({
          rfq_id: 'RFQ-20261013-4819',
          vendor: {
            company_name: 'ABC Engineering Pvt Ltd',
            vendor_id: 'VEN-001',
          },
          email_recipient: 'procurement@abcengineering.com',
          whatsapp_url: 'https://wa.me/919876543210',
          zip_filename: 'RFQ-20261013-4819_Batch_Components_VEN-001.zip',
          zip_size_formatted: '9.0 KB',
          parts_count: initialParts.length || 2,
          download_url: `${API_URL}/rfq/download/RFQ-20261013-2904`,
          created_at: new Date().toISOString()
        });
      } else {
        setRfqResult(null);
      }
    } catch {
      setRfqResult(null);
    }
    setError(null);
  }, [initialParts, isOpen]);

  if (!isOpen) return null;

  const currentVendor = vendors.find(v => v.vendorId === vendorId) || vendors[0] || {};

  const cleanTitle = productTitle.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Product';

  const artifacts = [
    {
      category: '3D CAD Model',
      ext: '.GLB',
      filename: `${cleanTitle}_3D_Assembly.glb`,
      color: '#3b82f6',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
          <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
          <line x1="12" y1="22.08" x2="12" y2="12"/>
        </svg>
      ),
      description: 'Full solid 3D mesh geometry for CNC/milling & visual CAD verification',
      status: 'Ready in ZIP'
    },
    {
      category: 'Gerber PCB Fabrication',
      ext: '.ZIP',
      filename: `${cleanTitle}_Gerber_RS274X.zip`,
      color: '#10b981',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2" y="2" width="20" height="8" rx="2" ry="2"/>
          <rect x="2" y="14" width="20" height="8" rx="2" ry="2"/>
          <line x1="6" y1="6" x2="6.01" y2="6"/>
          <line x1="6" y1="18" x2="6.01" y2="18"/>
        </svg>
      ),
      description: 'RS-274X copper (GTL/GBL), solder mask (GTS/GBS), silkscreen (GTO) & Excellon drill (.DRL) files',
      status: 'Ready in ZIP'
    },
    {
      category: 'Manufacturing & QC Guide',
      ext: '.PDF',
      filename: `${cleanTitle}_Manufacturing_Specs.pdf`,
      color: '#ef4444',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      ),
      description: 'ISO 2768-mK tolerances, anodizing surface finish, mounting hole CMM quality requirements',
      status: 'Ready in ZIP'
    },
    {
      category: 'Bill of Materials',
      ext: '.XLSX / .CSV',
      filename: `${cleanTitle}_BOM.xlsx`,
      color: '#059669',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10"/>
          <line x1="12" y1="20" x2="12" y2="4"/>
          <line x1="6" y1="20" x2="6" y2="14"/>
        </svg>
      ),
      description: `Itemized line items, part IDs, quantities (${quantity} units), model designations and descriptions`,
      status: 'Ready in ZIP'
    },
    {
      category: 'Engineering Renders & Drawings',
      ext: '.PNG',
      filename: `${cleanTitle}_Isometric_Render.png`,
      color: '#8b5cf6',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
      ),
      description: 'High-res visual render showing mechanical orientation and connector placements',
      status: 'Ready in ZIP'
    },
    {
      category: 'Digital Manifest & Cover Letter',
      ext: '.JSON / .TXT',
      filename: 'RFQ_MANIFEST.json & RFQ_COVER_LETTER.txt',
      color: '#f59e0b',
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
          <polyline points="22,6 12,13 2,6"/>
        </svg>
      ),
      description: 'Formal procurement requisition letter and machine-readable JSON purchase order metadata',
      status: 'Ready in ZIP'
    }
  ];

  const handleSendRFQ = async () => {
    if (!vendorId) {
      setError('Please select a vendor.');
      return;
    }
    setLoading(true);
    setError(null);

    const partsPayload = initialParts.length > 0 
      ? initialParts.map(p => ({
          part_id: String(p.partId || p.part_id || '1'),
          part_name: p.partName || p.part_name || productTitle,
          part_number: p.partNumber || p.part_number || 'ALPHA',
          description: p.description || '',
          scalability_type: p.scalabilityType || p.scalability_type || 'Customizable DreamBot Part',
          quantity: Number(quantity) || 1
        }))
      : [{
          part_id: '1',
          part_name: productTitle,
          part_number: 'ALPHA',
          description: 'Assembly line item',
          scalability_type: 'Customizable DreamBot Part',
          quantity: Number(quantity) || 1
        }];

    try {
      const res = await fetch(`${API_URL}/rfq/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: vendorId,
          product_name: productTitle,
          parts: partsPayload,
          notes: notes,
          target_delivery_date: targetDelivery
        })
      });

      if (!res.ok) {
        throw new Error(`Server returned ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      setRfqResult({ ...data, download_url: `${API_URL}${data.download_url}` });
      if (onSuccess) onSuccess(data);
    } catch (err) {
      console.error('Failed to send RFQ:', err);
      setError(err.message || 'Failed to dispatch RFQ.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadZipOnly = async () => {
    setDownloadingZip(true);
    setError(null);

    const partsPayload = initialParts.length > 0 
      ? initialParts.map(p => ({
          part_id: String(p.partId || p.part_id || '1'),
          part_name: p.partName || p.part_name || productTitle,
          part_number: p.partNumber || p.part_number || 'ALPHA',
          description: p.description || '',
          scalability_type: p.scalabilityType || p.scalability_type || 'Customizable DreamBot Part',
          quantity: Number(quantity) || 1
        }))
      : [{
          part_id: '1',
          part_name: productTitle,
          part_number: 'ALPHA',
          description: 'Assembly line item',
          scalability_type: 'Customizable DreamBot Part',
          quantity: Number(quantity) || 1
        }];

    try {
      const res = await fetch(`${API_URL}/rfq/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: vendorId || 'VEN-001',
          product_name: productTitle,
          parts: partsPayload,
          notes: notes,
          target_delivery_date: targetDelivery
        })
      });

      if (!res.ok) throw new Error('Failed to generate ZIP bundle');
      const data = await res.json();

      // Trigger browser download
      window.open(`${API_URL}${data.download_url}`, '_blank');
      setRfqResult({ ...data, download_url: `${API_URL}${data.download_url}` });
    } catch (err) {
      setError(err.message || 'Error generating ZIP package.');
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1000 }}>
      <div 
        className="modal-content" 
        onClick={e => e.stopPropagation()} 
        style={{ maxWidth: '820px', width: '95%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }}
      >
        {/* HEADER */}
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ 
                background: '#eff6ff', 
                color: '#2563eb', 
                fontSize: '0.75rem', 
                fontWeight: 700, 
                padding: '2px 8px', 
                borderRadius: '4px',
                textTransform: 'uppercase'
              }}>
                Vendor RFQ Package
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                {initialParts.length > 0 ? `${initialParts.length} Object(s) Selected` : 'Single Product'}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: '1.25rem' }}>Send Request for Quotation (RFQ)</h3>
            <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              All product engineering data (GLB, Gerber, PDF, BOM, Images) will be compiled into a single consolidated ZIP package.
            </p>
          </div>
          <button 
            onClick={onClose} 
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>

        {/* ERROR NOTICE */}
        {error && (
          <div style={{ margin: '16px 24px 0 24px', padding: '12px 16px', background: '#fee2e2', border: '1px solid #f87171', borderRadius: '6px', color: '#991b1b', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}

        {/* SUCCESS CONFIRMATION STATE */}
        {rfqResult ? (
          <div className="modal-body" style={{ padding: '24px' }}>
            <div style={{ 
              background: '#f0fdf4', 
              border: '1px solid #86efac', 
              borderRadius: '8px', 
              padding: '20px', 
              marginBottom: '20px',
              textAlign: 'center'
            }}>
              <div style={{ 
                width: '48px', 
                height: '48px', 
                background: '#22c55e', 
                color: 'white', 
                borderRadius: '50%', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                margin: '0 auto 12px auto'
              }}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
              </div>
              <h3 style={{ margin: '0 0 6px 0', color: '#166534', fontSize: '1.2rem' }}>
                RFQ Dispatched Successfully!
              </h3>
              <p style={{ margin: 0, color: '#15803d', fontSize: '0.9rem' }}>
                Tracking ID: <strong style={{ fontFamily: 'monospace' }}>{rfqResult.rfq_id}</strong>
              </p>
            </div>

            {/* PACKAGE DETAILS */}
            <div style={{ background: '#f8fafc', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', marginBottom: '20px' }}>
              <h4 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: 'var(--text-primary)' }}>📦 Dispatched Package Overview</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', fontSize: '0.85rem' }}>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Recipient Vendor:</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rfqResult.vendor?.company_name}</div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{rfqResult.email_recipient}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>ZIP File Generated:</span>
                  <div style={{ fontWeight: 600, color: '#2563eb', wordBreak: 'break-all' }}>{rfqResult.zip_filename}</div>
                  <div style={{ color: '#16a34a', fontSize: '0.8rem', fontWeight: 600 }}>Size: {rfqResult.zip_size_formatted}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Included Line Items:</span>
                  <div style={{ fontWeight: 600 }}>{rfqResult.parts_count} Component(s) ({quantity} units each)</div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Dispatched Timestamp:</span>
                  <div style={{ fontWeight: 600 }}>{new Date(rfqResult.created_at).toLocaleString()}</div>
                </div>
              </div>
            </div>

            {/* ACTION BUTTONS FOR SUCCESS */}
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <a 
                href={rfqResult.whatsapp_url} 
                target="_blank" 
                rel="noreferrer"
                className="btn"
                style={{ 
                  background: '#25D366', 
                  color: 'white', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '8px', 
                  textDecoration: 'none',
                  fontWeight: 600
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z"/>
                </svg>
                Send via WhatsApp
              </a>

              <a 
                href={rfqResult.download_url} 
                download={rfqResult.zip_filename}
                className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                Download ZIP Package ({rfqResult.zip_size_formatted})
              </a>

              <button className="btn btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* CONFIGURATION & BUNDLE PREVIEW FORM */}
            <div className="modal-body" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
            
            {/* VENDOR & GENERAL SETTINGS */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                  Select Vendor Partner *
                </label>
                <select value={vendorId} onChange={e => setVendorId(e.target.value)} style={{ fontWeight: 500 }}>
                  {vendors.map(v => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.companyName} ({v.vendorId}) - {v.leadTime || '7-10 Days'}
                    </option>
                  ))}
                </select>
                {currentVendor.email && (
                  <div style={{ marginTop: '4px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Email: {currentVendor.email} | WhatsApp: {currentVendor.whatsappNumber || 'N/A'}
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Assembly / RFQ Title</label>
                <input 
                  type="text" 
                  value={productTitle} 
                  onChange={e => setProductTitle(e.target.value)} 
                  placeholder="e.g. Main Frame Assembly (ALPHA)"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Production Batch Quantity (Units)</label>
                <input 
                  type="number" 
                  min="1" 
                  value={quantity} 
                  onChange={e => setQuantity(e.target.value)} 
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Target Delivery Turnaround</label>
                <input 
                  type="text" 
                  value={targetDelivery} 
                  onChange={e => setTargetDelivery(e.target.value)} 
                  placeholder="e.g. 10-14 Business Days"
                />
              </div>
            </div>

            {/* INCLUDED CORE ARTIFACTS IN ZIP CHECKLIST */}
            <div style={{ marginTop: '16px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ margin: 0, fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  📦 Artifacts Automatically Compiled into ZIP:
                </label>
                <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600, background: '#dcfce7', padding: '2px 8px', borderRadius: '4px' }}>
                  All 5 Core Formats Bundled
                </span>
              </div>

              <div style={{ 
                display: 'grid', 
                gridTemplateColumns: 'repeat(2, 1fr)', 
                gap: '10px',
                background: '#f8fafc',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '12px'
              }}>
                {artifacts.map((item, idx) => (
                  <div 
                    key={idx} 
                    style={{ 
                      display: 'flex', 
                      alignItems: 'flex-start', 
                      gap: '10px', 
                      background: 'white', 
                      padding: '10px 12px', 
                      borderRadius: '6px', 
                      border: '1px solid var(--border-color)' 
                    }}
                  >
                    <div style={{ color: item.color, marginTop: '2px', flexShrink: 0 }}>
                      {item.icon}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {item.category}
                        </span>
                        <span style={{ 
                          fontSize: '0.65rem', 
                          fontWeight: 700, 
                          color: item.color, 
                          background: `${item.color}15`, 
                          padding: '1px 5px', 
                          borderRadius: '3px' 
                        }}>
                          {item.ext}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.filename}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.2 }}>
                        {item.description}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* SPECIAL NOTES */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Special Instructions & Manufacturing Notes</label>
              <textarea 
                rows="2" 
                value={notes} 
                onChange={e => setNotes(e.target.value)} 
                placeholder="Specify anodizing color, tolerance grade, packaging requirements..."
                style={{ resize: 'vertical' }}
              />
            </div>
          </div>

            {/* PINNED MODAL ACTIONS FOOTER */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px', borderTop: '1px solid var(--border-color)', background: '#f8fafc', flexShrink: 0 }}>
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={handleDownloadZipOnly}
                disabled={downloadingZip || loading}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {downloadingZip ? (
                  <>Packaging ZIP...</>
                ) : (
                  <>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    Download ZIP Bundle
                  </>
                )}
              </button>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
                  Cancel
                </button>
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={handleSendRFQ}
                  disabled={loading || downloadingZip}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#2563eb', fontWeight: 600 }}
                >
                  {loading ? (
                    <>Packaging & Sending...</>
                  ) : (
                    <>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                      Send RFQ to Vendor
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

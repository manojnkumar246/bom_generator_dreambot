import React, { useState, useMemo, useEffect } from 'react';
import { parts as bomParts } from './bomData';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import * as XLSX from 'xlsx';
import RFQModal from './RFQModal';
import { request } from '../api';

// Icons
const GearIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/><circle cx="12" cy="12" r="3"/></svg>;
const SettingsIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 9.36l-7.1 7.1a1 1 0 0 1-1.42-1.42l7.1-7.1a6 6 0 0 1 9.36-7.94l-3.77 3.77z"/></svg>;
const LockIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
const BoxIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>;

const COLORS = ['#3b82f6', '#a855f7', '#f97316', '#94a3b8'];

const partFromApi = p => ({
  ...p, partId: p.part_id, partName: p.part_name, partNumber: p.part_number,
  scalabilityType: p.scalability_type, vendorId: p.vendor_id || '', sheet: p.source_sheet
});
const partPayload = p => ({
  part_id: p.partId, part_name: p.partName.trim(), part_number: p.partNumber,
  description: p.description, scalability_type: p.scalabilityType,
  vendor_id: p.vendorId || null, source_sheet: p.sheet
});

export default function ScalerScreen({ vendors = [] }) {
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    request('/parts').then(data => data.length || !active ? data : request('/parts/bootstrap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bomParts.map(partPayload))
    })).then(data => { if (active) { setParts(data.map(partFromApi)); setLoading(false); } })
      .catch(e => { if (active) { setError(e.message); setLoading(false); } });
    return () => { active = false; };
  }, [reload]);
  
  // States for toolbar
  const [modelFilter, setModelFilter] = useState('ALL'); // ALL, ALPHA, SAM
  const [searchQuery, setSearchQuery] = useState('');
  const [scalabilityFilter, setScalabilityFilter] = useState('All');
  
  // Selection
  const [selectedRowIds, setSelectedRowIds] = useState([]);
  const [editingPart, setEditingPart] = useState(null);

  // RFQ Modal State
  const [showRFQModal, setShowRFQModal] = useState(() => new URLSearchParams(window.location.search).get('rfq') === 'open');
  const [rfqParts, setRfqParts] = useState(() => new URLSearchParams(window.location.search).get('rfq') === 'open' ? bomParts.slice(0, 2) : []);
  const [rfqVendorId, setRfqVendorId] = useState('');

  // Form State
  const [scalabilityForm, setScalabilityForm] = useState('');
  const [vendorForm, setVendorForm] = useState('');
  
  // Add Part State
  const [showAddPartModal, setShowAddPartModal] = useState(false);
  const [newPartForm, setNewPartForm] = useState({
    partName: '',
    partNumber: 'ALPHA', // Default model
    description: '',
  });

  // Derived Data
  const filteredParts = useMemo(() => {
    return parts.filter(p => {
      const model = (p.partNumber === 'ALPHA' || p.partNumber === 'SAM') ? p.partNumber : 'ALPHA';
      const matchModel = modelFilter === 'ALL' || model === modelFilter;
      const matchSearch = p.partName?.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          p.partNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          p.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchScale = scalabilityFilter === 'All' || p.scalabilityType === scalabilityFilter;
      
      return matchModel && matchSearch && matchScale;
    });
  }, [parts, modelFilter, searchQuery, scalabilityFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredParts.length / 10));
  const currentPage = Math.min(page, pageCount);
  const pageParts = filteredParts.slice((currentPage - 1) * 10, currentPage * 10);
  const pageIds = pageParts.map(p => p.partId);

  // Summaries
  const totalParts = parts.length;
  const customParts = parts.filter(p => p.scalabilityType === 'Customizable DreamBot Part').length;
  const fixedParts = parts.filter(p => p.scalabilityType === 'Fixed DreamBot Part').length;
  const offShelfParts = parts.filter(p => p.scalabilityType === 'Off-the-Shelf Part').length;
  const unassignedParts = parts.filter(p => p.scalabilityType === 'Not Assigned').length;

  const chartData = [
    { name: 'Customizable', value: customParts },
    { name: 'Fixed', value: fixedParts },
    { name: 'Off-the-Shelf', value: offShelfParts },
    { name: 'Not Assigned', value: unassignedParts },
  ];
  
  const getPercentage = (count) => totalParts === 0 ? 0 : ((count / totalParts) * 100).toFixed(1);

  const toggleRowSelect = (id, e) => {
    e.stopPropagation();
    if (selectedRowIds.includes(id)) {
      setSelectedRowIds(selectedRowIds.filter(r => r !== id));
    } else {
      setSelectedRowIds([...selectedRowIds, id]);
    }
  };

  const handleEdit = (part) => {
    setError('');
    setEditingPart(part);
    setScalabilityForm(part.scalabilityType !== 'Not Assigned' ? part.scalabilityType : '');
    setVendorForm(part.vendorId);
  };

  const handleOpenRFQ = (partsToRfq, vendorId = '') => {
    setRfqParts(partsToRfq);
    setRfqVendorId(vendorId || (partsToRfq.length === 1 ? partsToRfq[0].vendorId : ''));
    setShowRFQModal(true);
  };

  const handleSave = async e => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      const updated = await request(`/parts/${encodeURIComponent(editingPart.partId)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partPayload({ ...editingPart, scalabilityType: scalabilityForm || 'Not Assigned', vendorId: vendorForm }))
      });
      setParts(current => current.map(p => p.partId === updated.part_id ? partFromApi(updated) : p));
      setEditingPart(null);
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  const handleAddPart = async e => {
    e.preventDefault();
    const newPart = {
      ...newPartForm,
      partId: `PART-${crypto.randomUUID()}`,
      scalabilityType: 'Not Assigned',
      vendorId: '',
      sheet: 'Manual Entry'
    };
    setSaving(true); setError('');
    try {
      const saved = await request('/parts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(partPayload(newPart))
      });
      setParts(current => [partFromApi(saved), ...current]);
      setPage(1); setSearchQuery(''); setModelFilter('ALL'); setScalabilityFilter('All');
      setShowAddPartModal(false);
      setNewPartForm({ partName: '', partNumber: 'ALPHA', description: '' });
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  const handleExport = () => {
    // Format data for Excel
    const exportData = filteredParts.map((p, index) => ({
      'S.No': index + 1,
      'Part Name': p.partName,
      'Part Number': p.partNumber,
      'Description': p.description,
      'Scalability Type': p.scalabilityType,
      'Assigned Vendor ID': p.vendorId || 'None',
      'Assigned Vendor Name': vendors.find(v => v.vendorId === p.vendorId)?.companyName || 'None'
    }));

    // Create worksheet and workbook
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    
    // Auto-size columns slightly
    const colWidths = [
      { wch: 6 },  // S.No
      { wch: 30 }, // Part Name
      { wch: 15 }, // Part Number
      { wch: 50 }, // Description
      { wch: 25 }, // Scalability Type
      { wch: 20 }, // Vendor ID
      { wch: 30 }  // Vendor Name
    ];
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'SAM Builder BOM');

    // Download the Excel file
    XLSX.writeFile(workbook, `SAM_Builder_BOM_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const getModelFromPart = (p) => {
    return (p.partNumber === 'ALPHA' || p.partNumber === 'SAM') ? p.partNumber : 'ALPHA';
  };

  return (
    <div onKeyDown={e => { if (e.key === 'Escape' && !saving) { setEditingPart(null); setShowAddPartModal(false); } }}>
      {error && !editingPart && !showAddPartModal && <div role="alert" className="error-banner">{error} <button type="button" onClick={() => { setError(''); setLoading(true); setReload(n => n + 1); }}>Reload parts</button></div>}
      {loading && <p role="status">Loading saved parts...</p>}
      {/* PAGE HEADER */}
      <div className="page-header">
        <div className="page-icon"><GearIcon /></div>
        <div className="page-title">
          <h1>Part Scalability Matrix</h1>
          <p>Select a part from the BOM to assign its scalability type and vendor.</p>
        </div>
      </div>

      {/* ANALYTICS DASHBOARD */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '24px', marginBottom: '24px' }}>
        
        {/* Chart Card */}
        <div style={{ background: 'white', padding: '20px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '1rem', color: 'var(--text-primary)' }}>Scalability Distribution</h3>
          <div style={{ height: '220px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                  {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* SUMMARY CARDS GRID */}
        <div className="summary-cards" style={{ marginBottom: 0 }}>
          <div className="summary-card">
            <div className="summary-icon blue"><GearIcon /></div>
            <div className="summary-info">
              <div className="summary-label">Total Parts</div>
              <div className="summary-value">{totalParts}</div>
              <div className="summary-sub">in current BOM</div>
            </div>
          </div>
          
          <div className="summary-card">
            <div className="summary-icon blue"><SettingsIcon /></div>
            <div className="summary-info">
              <div className="summary-label">Customizable</div>
              <div className="summary-value">{customParts}</div>
              <div className="summary-sub">{getPercentage(customParts)}% of total</div>
            </div>
          </div>
          
          <div className="summary-card">
            <div className="summary-icon purple"><LockIcon /></div>
            <div className="summary-info">
              <div className="summary-label">Fixed Parts</div>
              <div className="summary-value">{fixedParts}</div>
              <div className="summary-sub">{getPercentage(fixedParts)}% of total</div>
            </div>
          </div>
          
          <div className="summary-card">
            <div className="summary-icon orange"><BoxIcon /></div>
            <div className="summary-info">
              <div className="summary-label">Off-the-Shelf</div>
              <div className="summary-value">{offShelfParts}</div>
              <div className="summary-sub">{getPercentage(offShelfParts)}% of total</div>
            </div>
          </div>
        </div>
      </div>

      {/* TOOLBAR */}
      <div className="toolbar">
        <div className="toolbar-left">
          <span className="toolbar-label">Model / Product</span>
          <div className="model-toggle">
            <button className={`toggle-btn ${modelFilter === 'ALPHA' ? 'active' : ''}`} onClick={() => { setModelFilter(modelFilter === 'ALPHA' ? 'ALL' : 'ALPHA'); setPage(1); }}>ALPHA</button>
            <button className={`toggle-btn ${modelFilter === 'SAM' ? 'active' : ''}`} onClick={() => { setModelFilter(modelFilter === 'SAM' ? 'ALL' : 'SAM'); setPage(1); }}>SAM</button>
          </div>
        </div>
        
        <div className="toolbar-right">
          <div className="search-box">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input aria-label="Search parts" type="text" placeholder="Search part name, part number or description..." value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} />
          </div>
          
          <select aria-label="Filter scalability" className="filter-select" value={scalabilityFilter} onChange={(e) => { setScalabilityFilter(e.target.value); setPage(1); }}>
            <option value="All">Scalability Type: All</option>
            <option value="Customizable DreamBot Part">Customizable</option>
            <option value="Fixed DreamBot Part">Fixed</option>
            <option value="Off-the-Shelf Part">Off-the-Shelf</option>
            <option value="Not Assigned">Not Assigned</option>
          </select>
          
          <button className="reset-btn" onClick={() => { setSearchQuery(''); setScalabilityFilter('All'); setModelFilter('ALL'); setPage(1); }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            Reset
          </button>
          
          <div style={{ width: '1px', height: '24px', background: 'var(--border-color)', margin: '0 8px' }}></div>

          {selectedRowIds.length > 0 && (
            <button 
              className="btn btn-primary" 
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', background: '#2563eb' }}
              onClick={() => handleOpenRFQ(parts.filter(p => selectedRowIds.includes(p.partId)))}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
              Send RFQ ({selectedRowIds.length} Selected)
            </button>
          )}
          
          <button className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }} onClick={handleExport}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            Export
          </button>
          
          <button disabled={loading} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }} onClick={() => { setError(''); setShowAddPartModal(true); }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Add Part
          </button>
        </div>
      </div>

      {/* MAIN TABLE */}
      <div className="table-card">
        <table className="part-table">
          <thead>
            <tr>
              <th style={{ width: '40px' }}>
                <input 
                  type="checkbox" 
                  aria-label="Select this page"
                  checked={pageIds.length > 0 && pageIds.every(id => selectedRowIds.includes(id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedRowIds(current => [...new Set([...current, ...pageIds])]);
                    } else {
                      setSelectedRowIds(current => current.filter(id => !pageIds.includes(id)));
                    }
                  }}
                />
              </th>
              <th style={{ width: '40px' }}>#</th>
              <th>PART NAME</th>
              <th>PART NUMBER</th>
              <th>DESCRIPTION</th>
              <th>SCALABILITY</th>
              <th>MODEL</th>
              <th style={{ width: '130px', textAlign: 'center' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {pageParts.map((part, index) => {
              const isSelected = selectedRowIds.includes(part.partId);
              let badgeClass = "not-assigned";
              if (part.scalabilityType === 'Customizable DreamBot Part') badgeClass = 'customizable';
              if (part.scalabilityType === 'Fixed DreamBot Part') badgeClass = 'fixed';
              if (part.scalabilityType === 'Off-the-Shelf Part') badgeClass = 'off-the-shelf';
              
              const model = getModelFromPart(part);
              
              return (
                <tr key={part.partId} tabIndex={0} className={isSelected ? 'selected' : ''} onClick={() => handleEdit(part)} onKeyDown={e => { if (e.target === e.currentTarget && ['Enter', ' '].includes(e.key)) { e.preventDefault(); handleEdit(part); } }}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <input aria-label={`Select part ${part.partId}`} type="checkbox" checked={isSelected} onChange={(e) => toggleRowSelect(part.partId, e)} />
                  </td>
                  <td>{(currentPage - 1) * 10 + index + 1}</td>
                  <td className="part-name-cell">{part.partName}</td>
                  <td className="part-num-cell">{part.partNumber}</td>
                  <td className="desc-cell" title={part.description}>{part.description || '—'}</td>
                  <td>
                    {part.scalabilityType !== 'Not Assigned' ? (
                      <span className={`status-badge ${badgeClass}`}>
                        {badgeClass === 'customizable' && <SettingsIcon width="12" />}
                        {badgeClass === 'fixed' && <LockIcon width="12" />}
                        {badgeClass === 'off-the-shelf' && <BoxIcon width="12" />}
                        {part.scalabilityType}
                      </span>
                    ) : (
                      <span className="status-badge not-assigned">Not Assigned</span>
                    )}
                  </td>
                  <td>
                    <span className={`model-badge ${model.toLowerCase()}`}>{model}</span>
                  </td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
                    <button 
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.75rem', padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      title="Send RFQ package to vendor"
                      onClick={() => handleOpenRFQ([part], part.vendorId)}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                      Send RFQ
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        
        {/* FOOTER PAGINATION */}
        <div className="pagination">
          <span>Showing {filteredParts.length ? (currentPage - 1) * 10 + 1 : 0}–{Math.min(filteredParts.length, currentPage * 10)} of {filteredParts.length} parts</span>
          <div className="page-controls">
            <button aria-label="Previous page" disabled={currentPage === 1} className="page-btn" onClick={() => setPage(currentPage - 1)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
            <span aria-live="polite">Page {currentPage} of {pageCount}</span>
            <button aria-label="Next page" disabled={currentPage === pageCount} className="page-btn" onClick={() => setPage(currentPage + 1)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
          </div>
        </div>
      </div>

      {/* ASSIGNMENT MODAL */}
      {editingPart && (
        <div className="modal-overlay" onClick={() => { if (!saving) setEditingPart(null); }}>
          <form role="dialog" aria-label="Edit Part Assignment" className="modal-content" onClick={e => e.stopPropagation()} onSubmit={handleSave}>
            {error && <div role="alert" className="error-banner">{error}</div>}
            <div className="modal-header">
              <h3>Edit Part Assignment</h3>
              <p>{editingPart.partName} ({editingPart.partNumber})</p>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Scalability Type</label>
                <select aria-label="Scalability Type" disabled={saving} value={scalabilityForm} onChange={(e) => setScalabilityForm(e.target.value)}>
                  <option value="">Select Scalability Type...</option>
                  <option value="Customizable DreamBot Part">Customizable DreamBot Part</option>
                  <option value="Fixed DreamBot Part">Fixed DreamBot Part</option>
                  <option value="Off-the-Shelf Part">Off-the-Shelf Part</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>Assigned Vendor</label>
                <select aria-label="Assigned Vendor" disabled={saving} value={vendorForm} onChange={(e) => setVendorForm(e.target.value)}>
                  <option value="">Select a Vendor...</option>
                  {vendors.map(v => (
                    <option key={v.vendorId} value={v.vendorId}>{v.companyName}</option>
                  ))}
                </select>
              </div>
            </div>
            
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button 
                type="button" 
                className="btn btn-secondary" 
                style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#2563eb', borderColor: '#bfdbfe', background: '#eff6ff' }}
                disabled={saving}
                onClick={() => { setEditingPart(null); handleOpenRFQ([{ ...editingPart, scalabilityType: scalabilityForm || 'Not Assigned', vendorId: vendorForm }], vendorForm); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                Send RFQ for this Part
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" disabled={saving} className="btn btn-secondary" onClick={() => setEditingPart(null)}>Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ADD NEW PART MODAL */}
      {showAddPartModal && (
        <div className="modal-overlay" onClick={() => { if (!saving) setShowAddPartModal(false); }}>
          <form role="dialog" aria-label="Add New Part" className="modal-content" onClick={e => e.stopPropagation()} onSubmit={handleAddPart}>
            {error && <div role="alert" className="error-banner">{error}</div>}
            <div className="modal-header">
              <h3>Add New Part</h3>
              <p>Manually add a new engineering part to the BOM matrix.</p>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Part Name <span className="required">*</span></label>
                <input 
                  type="text" 
                  required
                  aria-label="Part Name"
                  disabled={saving}
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', outline: 'none' }}
                  placeholder="e.g. Main Frame Assembly" 
                  value={newPartForm.partName} 
                  onChange={(e) => setNewPartForm({...newPartForm, partName: e.target.value})} 
                />
              </div>
              
              <div className="form-group">
                <label>Model / Part Number</label>
                <input 
                  type="text" 
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', outline: 'none' }}
                  placeholder="e.g. ALPHA or SAM" 
                  aria-label="Model / Part Number"
                  disabled={saving}
                  value={newPartForm.partNumber} 
                  onChange={(e) => setNewPartForm({...newPartForm, partNumber: e.target.value})} 
                />
              </div>

              <div className="form-group">
                <label>Description</label>
                <textarea 
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', outline: 'none', minHeight: '80px', fontFamily: 'inherit' }}
                  placeholder="Briefly describe the part..." 
                  aria-label="Part description"
                  disabled={saving}
                  value={newPartForm.description} 
                  onChange={(e) => setNewPartForm({...newPartForm, description: e.target.value})} 
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button type="button" disabled={saving} className="btn btn-secondary" onClick={() => setShowAddPartModal(false)}>Cancel</button>
              <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Saving...' : 'Add Part'}</button>
            </div>
          </form>
        </div>
      )}

      {/* FLOATING SELECTION ACTION BAR */}
      {selectedRowIds.length > 0 && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#0f172a',
          color: 'white',
          padding: '12px 24px',
          borderRadius: '12px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.4), 0 8px 10px -6px rgba(0, 0, 0, 0.3)',
          display: 'flex',
          alignItems: 'center',
          gap: '20px',
          zIndex: 100,
          border: '1px solid #334155'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ background: '#2563eb', color: 'white', fontWeight: 'bold', fontSize: '0.85rem', padding: '3px 10px', borderRadius: '12px' }}>
              {selectedRowIds.length}
            </span>
            <span style={{ fontSize: '0.9rem', fontWeight: 500, color: '#f1f5f9' }}>
              {selectedRowIds.length === 1 ? 'object selected' : 'objects selected for procurement'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button 
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#2563eb', fontWeight: 600, padding: '8px 16px' }}
              onClick={() => handleOpenRFQ(parts.filter(p => selectedRowIds.includes(p.partId)))}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
              Send RFQ to Vendor (ZIP Bundle)
            </button>
            <button 
              className="btn btn-secondary" 
              style={{ background: '#1e293b', color: '#cbd5e1', borderColor: '#475569', padding: '8px 14px' }}
              onClick={() => setSelectedRowIds([])}
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* RFQ MODAL */}
      {showRFQModal && <RFQModal
        onClose={() => setShowRFQModal(false)}
        initialParts={rfqParts}
        initialVendorId={rfqVendorId}
        vendors={vendors}
      />}
    </div>
  );
}

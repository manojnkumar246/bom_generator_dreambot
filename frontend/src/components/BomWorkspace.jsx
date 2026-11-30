import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Building2, ChevronRight, Download, FileSpreadsheet, FileUp, FolderKanban, GitBranch, Plus, RefreshCw, Search, Settings2, Upload, X } from 'lucide-react';
import { request } from '../api';
import './BomWorkspace.css';
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const money = (v, cur = 'INR') => v === null || v === undefined ? '—' : `${cur === 'INR' ? '₹' : cur + ' '}${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = v => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const emptyPart = { name: '', part_number: '', item_type: 'part', quantity: 1, parent_id: '', length_mm: '', width_mm: '', height_mm: '', material: '' };

export default function BomWorkspace({ onVendorsChanged }) {
  const [tab, setTab] = useState('designs');
  const [vendors, setVendors] = useState([]);
  const [designs, setDesigns] = useState([]);
  const [selected, setSelected] = useState(null);
  const [bom, setBom] = useState([]);
  const [summary, setSummary] = useState(null);
  const [designDetail, setDesignDetail] = useState(null);
  const [itemDetail, setItemDetail] = useState(null);
  const [itemLoading, setItemLoading] = useState(false);
  const itemRequest = useRef(0);
  const designRequest = useRef(0);
  const vendorRequest = useRef(0);
  const [designLoading, setDesignLoading] = useState(false);
  const [vendorLoading, setVendorLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [vendorForm, setVendorForm] = useState({ name: '', contact_name: '', email: '', phone: '', whatsapp_number: '', category: '' });
  const [designForm, setDesignForm] = useState({ name: '', version: 'v1', description: '' });
  const [stepFile, setStepFile] = useState(null);
  const [csvFile, setCsvFile] = useState(null);
  const [partForm, setPartForm] = useState(emptyPart);
  const [quoteForm, setQuoteForm] = useState({ vendor_id: '', unit_price: '', lead_time_days: '', moq: '' });
  const [expanded, setExpanded] = useState({});
  const [search, setSearch] = useState('');
  const [bomSearch, setBomSearch] = useState('');
  const [vendorParts, setVendorParts] = useState(null);

  const fail = e => setError(e.message);
  async function refresh(reloadDesign = true) {
    setError('');
    const [v, d] = await Promise.all([request('/api/vendors'), request('/api/designs')]);
    setVendors(v); setDesigns(d);
    await onVendorsChanged?.();
    if (vendorParts) {
      const current = v.find(vendor => vendor.id === vendorParts.vendor.id);
      if (current) await showVendorParts(current);
    }
    if (reloadDesign && selected) await loadDesign(selected, true);
  }
  async function loadDesign(id, keepState = false) {
    const requestId = ++designRequest.current;
    setDesignLoading(true);
    if (!keepState) {
      itemRequest.current += 1;
      setItemDetail(null); setItemLoading(false);
    }
    try {
    const [detail, data] = await Promise.all([request(`/api/designs/${id}`), request(`/api/designs/${id}/bom`)]);
    if (requestId !== designRequest.current) return;
    setSelected(Number(id));
    setDesignDetail(detail); setBom(data.items); setSummary(data.summary);
    if (!keepState) {
      itemRequest.current += 1;
      setItemLoading(false);
      setPartForm(emptyPart);
      setBomSearch('');
      setStepFile(null);
      setItemDetail(null);
      setExpanded(Object.fromEntries(data.items.filter(i => i.level === 0).map(i => [i.id, true])));
    } else if (itemDetail) await openItem(itemDetail.item.id);
    } catch (e) { if (requestId === designRequest.current) throw e; }
    finally { if (requestId === designRequest.current) setDesignLoading(false); }
  }
  async function openItem(id) {
    const requestId = ++itemRequest.current;
    setItemLoading(true);
    setItemDetail(null);
    try {
      const d = await request(`/api/bom-items/${id}`);
      if (requestId !== itemRequest.current) return;
      setItemDetail(d);
      setQuoteForm({ vendor_id: '', unit_price: '', lead_time_days: '', moq: '' });
      setPartForm(p => ({ ...p, parent_id: d.item.child_count || d.item.item_type === 'assembly' ? String(d.item.id) : p.parent_id }));
      setExpanded(p => ({ ...p, ...Object.fromEntries(d.path.map(x => [x.id, true])) }));
    } catch (e) { if (requestId === itemRequest.current) throw e; }
    finally { if (requestId === itemRequest.current) setItemLoading(false); }
  }
  useEffect(() => {
    let active = true;
    Promise.all([request('/api/vendors'), request('/api/designs')])
      .then(([v, d]) => { if (active) { setVendors(v); setDesigns(d); } })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  const childrenOf = useMemo(() => {
    const m = new Map();
    for (const i of bom) { const k = i.parent_id ? Number(i.parent_id) : 0; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
    return m;
  }, [bom]);
  const searchHits = useMemo(() => {
    const q = bomSearch.trim().toLowerCase();
    return q ? bom.filter(i => `${i.part_number || ''} ${i.name} ${i.vendor_name || ''} ${i.material || ''}`.toLowerCase().includes(q)) : null;
  }, [bom, bomSearch]);

  function row(item) {
    const kids = childrenOf.get(Number(item.id)) || [];
    const open = !!expanded[item.id];
    const active = itemDetail?.item?.id === item.id;
    return <React.Fragment key={item.id}>
      <tr className={`bom-row ${active ? 'active' : ''} ${kids.length ? 'is-assembly' : ''}`} onClick={() => openItem(item.id).catch(fail)}>
        <td>
          <div className="bom-name" style={{ paddingLeft: (searchHits ? 0 : item.level) * 18 }}>
            {!searchHits && (kids.length
              ? <button className="tiny" onClick={e => { e.stopPropagation(); setExpanded(p => ({ ...p, [item.id]: !p[item.id] })); }}>{open ? '−' : '+'}</button>
              : <span className="tiny placeholder">·</span>)}
            <span className={`node-icon ${kids.length ? 'assembly' : ''}`}><Boxes size={14} /></span>
            <span className="bom-title"><strong>{item.name}</strong><small>{item.item_no} · {item.part_number || 'no part number'}</small></span>
          </div>
        </td>
        <td className="num">{qty(item.quantity)}</td>
        <td className="num">{qty(item.total_qty)}</td>
        <td>{kids.length ? <span className="muted small">{kids.length} components</span>
          : item.vendor_name ? <span className="vendor-chip">{item.vendor_name}</span>
          : <span className="warn-chip">No vendor price</span>}</td>
        <td className="num">{money(item.unit_cost, item.currency || summary?.currency)}</td>
        <td className="num strong">{money(item.extended_cost, item.currency || summary?.currency)}{item.child_count > 0 && item.missing_price ? <span title="Some child parts have no price" className="warn-dot">!</span> : null}</td>
      </tr>
      {!searchHits && open && kids.map(row)}
    </React.Fragment>;
  }

  async function addVendor(e) {
    e.preventDefault(); setError(''); setNotice(''); setBusy(true);
    try { await request('/api/vendors', json('POST', vendorForm)); setVendorForm({ name: '', contact_name: '', email: '', phone: '', whatsapp_number: '', category: '' }); await refresh(); setNotice('Vendor saved.'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function importPriceList(e) {
    e.preventDefault(); const form = e.currentTarget; if (!csvFile) return; setError(''); setNotice(''); setBusy(true);
    try { const fd = new FormData(); fd.append('csvFile', csvFile); const r = await request('/api/vendor-parts/import', { method: 'POST', body: fd }); await refresh(); setCsvFile(null); form.reset(); setNotice(r.message); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function showVendorParts(v) {
    const requestId = ++vendorRequest.current;
    setVendorLoading(true); setVendorParts(null);
    try {
      const parts = await request(`/api/vendors/${v.id}/parts`);
      if (requestId === vendorRequest.current) setVendorParts({ vendor: v, parts });
    } catch (e) { if (requestId === vendorRequest.current) throw e; }
    finally { if (requestId === vendorRequest.current) setVendorLoading(false); }
  }
  async function addDesign(e) {
    e.preventDefault(); setError(''); setNotice(''); setBusy(true);
    try { const d = await request('/api/designs', json('POST', designForm)); setDesignForm({ name: '', version: 'v1', description: '' }); await refresh(false); await loadDesign(d.id); setNotice('Design created. Now upload its STEP file.'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function uploadStep(e) {
    e.preventDefault(); const form = e.currentTarget; if (!selected || !stepFile) return;
    setLoading(true); setError(''); setNotice('');
    try { const fd = new FormData(); fd.append('stepFile', stepFile); const r = await request(`/api/designs/${selected}/upload`, { method: 'POST', body: fd }); await refresh(false); await loadDesign(selected); form.reset(); setNotice(r.message); }
    catch (e) { fail(e); } finally { setLoading(false); }
  }
  async function addPart(e) {
    e.preventDefault(); if (!selected) return; setError(''); setNotice(''); setBusy(true);
    const payload = { ...partForm, parent_id: partForm.parent_id ? Number(partForm.parent_id) : null, quantity: Number(partForm.quantity) };
    for (const k of ['length_mm', 'width_mm', 'height_mm']) payload[k] = payload[k] === '' ? null : Number(payload[k]);
    try { await request(`/api/designs/${selected}/bom`, json('POST', payload)); setPartForm({ ...emptyPart, parent_id: partForm.parent_id }); await loadDesign(selected, true); setNotice('BOM item added.'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function chooseVendor(vendorId) {
    setBusy(true); setError('');
    try { await request(`/api/bom-items/${itemDetail.item.id}/vendor`, json('PUT', { vendor_id: vendorId })); await loadDesign(selected, true); setNotice('Vendor changed. Costs recalculated.'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function addQuote(e) {
    e.preventDefault(); setError(''); setNotice(''); setBusy(true);
    try {
      await request('/api/vendor-parts', json('POST', { ...quoteForm, part_number: itemDetail.item.part_number, currency: summary.currency }));
      await refresh(); setNotice('Quote saved.');
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function exportExcel() {
    try { const blob = await request(`/api/designs/${selected}/export.xlsx`); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${designDetail.name.replace(/[^a-z0-9_-]/gi, '_')}_${designDetail.version}_BOM.xlsx`; a.click(); URL.revokeObjectURL(url); }
    catch (e) { fail(e); }
  }
  const expandAll = () => setExpanded(Object.fromEntries(bom.filter(i => i.child_count).map(i => [i.id, true])));
  const filteredVendors = vendors.filter(v => `${v.name} ${v.category || ''} ${v.contact_name || ''}`.toLowerCase().includes(search.toLowerCase()));
  const cur = summary?.currency || 'INR';
  const it = itemDetail?.item;

  return <div className="bom-workspace">
    <div className="workspace-tabs" role="tablist" aria-label="BOM workspace">
      <button role="tab" aria-selected={tab === 'designs'} className={tab === 'designs' ? 'primary' : 'ghost'} onClick={() => setTab('designs')}><FolderKanban size={18} /> Design Machine BOM</button>
      <button role="tab" aria-selected={tab === 'vendors'} className={tab === 'vendors' ? 'primary' : 'ghost'} onClick={() => setTab('vendors')}><Building2 size={18} /> Supplier Pricing</button>
    </div>
    <div className="workspace-main">
      <header className="topbar"><div><div className="eyebrow">B2B PROCUREMENT & ASSEMBLY SYSTEM</div><h1>{tab === 'designs' ? 'Design Machine BOM' : 'Vendor Directory'}</h1><p>{tab === 'designs' ? 'Upload a STEP assembly, explore its full part hierarchy, choose vendors and export the costed BOM.' : 'Manage suppliers and import their price lists.'}</p></div><button className="icon-button" onClick={() => refresh().catch(fail)} disabled={busy || loading || designLoading || vendorLoading} title="Refresh"><RefreshCw size={18} /></button></header>
      {error && <div className="alert error" role="alert"><X size={17} />{error}<button onClick={() => setError('')}>Dismiss</button></div>}
      {notice && <div className="alert success" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
      {designLoading && <p role="status">Loading design...</p>}
      <fieldset className="workspace-fields" disabled={busy || loading || designLoading}>

      {tab === 'vendors' ? <div className="two-col">
        <div className="stack">
          <section className="panel"><div className="panel-head"><div><h2>Import vendor price list</h2><p>CSV columns: vendor_name, part_number, unit_price (required); vendor_category, contact_name, email, phone, currency, lead_time_days, moq (optional). New vendors are created automatically and every BOM part is matched to the cheapest quote.</p></div><FileSpreadsheet /></div>
            <form className="upload-form" onSubmit={importPriceList}><label className="file-drop"><Upload size={22} /><strong>{csvFile ? csvFile.name : 'Choose a price list CSV'}</strong><span>e.g. sample-data/engine-vendor-pricelist.csv</span><input type="file" accept=".csv" onChange={e => setCsvFile(e.target.files?.[0] || null)} /></label><button className="primary" disabled={!csvFile} type="submit">Import</button></form>
          </section>
          <section className="panel"><div className="panel-head"><div><h2>Add vendor</h2><p>Add a single supplier manually.</p></div><Building2 /></div>
            <form className="form-grid" onSubmit={addVendor}>
              <label>Vendor name *<input required value={vendorForm.name} onChange={e => setVendorForm({ ...vendorForm, name: e.target.value })} /></label>
              <label>Contact person<input value={vendorForm.contact_name} onChange={e => setVendorForm({ ...vendorForm, contact_name: e.target.value })} /></label>
              <label>Email<input type="email" value={vendorForm.email} onChange={e => setVendorForm({ ...vendorForm, email: e.target.value })} /></label>
              <label>Phone<input value={vendorForm.phone} onChange={e => setVendorForm({ ...vendorForm, phone: e.target.value })} /></label>
              <label>WhatsApp number<input value={vendorForm.whatsapp_number} onChange={e => setVendorForm({ ...vendorForm, whatsapp_number: e.target.value })} /></label>
              <label>Category<input placeholder="e.g. Castings" value={vendorForm.category} onChange={e => setVendorForm({ ...vendorForm, category: e.target.value })} /></label>
              <button className="primary full" type="submit"><Plus size={16} /> Save vendor</button>
            </form>
          </section>
        </div>
        <section className="panel"><div className="panel-head"><div><h2>Vendor directory <span className="count">{vendors.length}</span></h2><p>Click a vendor to see the parts and prices they quote.</p></div></div>
          <div className="search"><Search size={16} /><input placeholder="Search vendors..." value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="vendor-list">{filteredVendors.map(v => <button className={`vendor-card clickable ${vendorParts?.vendor.id === v.id ? 'selected' : ''}`} key={v.id} onClick={() => showVendorParts(v).catch(fail)}><div className="avatar">{v.name.slice(0, 1).toUpperCase()}</div><div className="vendor-info"><strong>{v.name}</strong><span>{v.category || 'Uncategorized'} · {v.contact_name || 'No contact'}</span><small>{v.email || v.phone || v.whatsapp_number || 'No contact details'}</small></div><span className="count">{v.part_count} parts</span></button>)}{!filteredVendors.length && <div className="empty">No vendors yet. Import a price list or add one.</div>}</div>
          {vendorLoading && <p role="status">Loading supplier prices...</p>}
          {vendorParts && <div className="vendor-parts"><h3>{vendorParts.vendor.name} — price list</h3>
            {vendorParts.parts.length ? <table className="data-table"><thead><tr><th>Part number</th><th>Description</th><th className="num">Unit price</th><th className="num">Lead time</th><th className="num">MOQ</th></tr></thead>
              <tbody>{vendorParts.parts.map(p => <tr key={p.id}><td>{p.part_number}</td><td>{p.part_name || <span className="muted">not in any BOM yet</span>}</td><td className="num">{money(p.unit_price, p.currency)}</td><td className="num">{p.lead_time_days ?? '—'} d</td><td className="num">{p.moq ?? '—'}</td></tr>)}</tbody></table>
              : <div className="empty">This vendor has no prices yet.</div>}</div>}
        </section>
      </div> : <div className="design-layout">
        <section className="panel design-list-panel"><div className="panel-head"><div><h2>Machine designs <span className="count">{designs.length}</span></h2><p>Each design/version has its own BOM.</p></div></div>
          <form className="create-design" onSubmit={addDesign}><label>Design name<input required placeholder="e.g. I4 1.6L Engine" value={designForm.name} onChange={e => setDesignForm({ ...designForm, name: e.target.value })} /></label><div className="inline-fields"><label>Version<input value={designForm.version} onChange={e => setDesignForm({ ...designForm, version: e.target.value })} /></label><label>Description<input placeholder="Optional" value={designForm.description} onChange={e => setDesignForm({ ...designForm, description: e.target.value })} /></label></div><button className="primary full" type="submit"><Plus size={16} /> Create design</button></form>
          <div className="design-list">{designs.map(d => <button className={`design-item ${Number(selected) === Number(d.id) ? 'selected' : ''}`} key={d.id} onClick={() => loadDesign(d.id).catch(fail)}><div className="design-symbol"><Boxes size={19} /></div><div className="design-info"><strong>{d.name}</strong><span>{d.version} · {d.original_filename || 'No CAD file yet'}</span></div><span className={`status ${d.analysis_status === 'completed' ? '' : 'pending'}`}>{d.analysis_status}</span></button>)}{!designs.length && <div className="empty">Create your first machine design.</div>}</div>
        </section>
        <section className="work-area">
          {!selected || !designDetail ? <div className="panel empty-work"><div className="empty-icon"><FileUp size={28} /></div><h2>Select or create a design</h2><p>Then upload its STEP assembly file, e.g. sample-data/engine-i4-1600.step.</p></div> : <>
            <section className="panel upload-panel"><div className="panel-head"><div><h2>{designDetail.name} <span className="version">{designDetail.version}</span></h2><p>{designDetail.original_filename || 'No STEP file uploaded yet'}</p></div><button className="primary" onClick={exportExcel} disabled={!bom.length}><Download size={16} /> Export Excel</button></div>
              <form className="upload-form" onSubmit={uploadStep}><label className="file-drop"><Upload size={22} /><strong>{stepFile ? stepFile.name : designDetail.original_filename ? 'Upload a new STEP revision (replaces CAD structure)' : 'Choose a STEP / STP assembly file'}</strong><span>Maximum 100 MB</span><input type="file" accept=".step,.stp" onChange={e => setStepFile(e.target.files?.[0] || null)} /></label><button className="primary" disabled={!stepFile || loading} type="submit">{loading ? 'Analyzing...' : 'Upload & Analyze'}</button></form>
              {designDetail.analysis && <div className={`analysis-note ${designDetail.analysis_status === 'completed' ? 'ok' : ''}`}><strong>CAD analysis: </strong>{designDetail.analysis_status}<p>{designDetail.analysis.message}{designDetail.analysis.units_detected ? ` Units: ${designDetail.analysis.units_detected}.` : ''}</p>{designDetail.analysis.geometry_warning && <p>{designDetail.analysis.geometry_warning}</p>}{designDetail.analysis.model_bounding_box_mm && <div className="dimensions"><span>Length <b>{designDetail.analysis.model_bounding_box_mm.length_mm} mm</b></span><span>Width <b>{designDetail.analysis.model_bounding_box_mm.width_mm} mm</b></span><span>Height <b>{designDetail.analysis.model_bounding_box_mm.height_mm} mm</b></span></div>}</div>}
            </section>

            {summary && bom.length > 0 && <div className="kpis">
              <div className="kpi"><span>Material cost / unit</span><strong>{money(summary.total_cost, cur)}</strong></div>
              <div className="kpi"><span>BOM lines</span><strong>{summary.bom_lines}</strong><small>{summary.assemblies} assemblies · {summary.max_depth + 1} levels</small></div>
              <div className="kpi"><span>Purchased parts</span><strong>{summary.unique_part_numbers}</strong><small>{summary.purchased_lines} lines</small></div>
              <div className="kpi"><span>Vendors used</span><strong>{summary.vendors_used}</strong></div>
              <div className={`kpi ${summary.unpriced_lines ? 'bad' : 'good'}`}><span>Missing prices</span><strong>{summary.unpriced_lines}</strong><small>{summary.priced_lines} priced</small></div>
            </div>}

            <div className="bom-split">
              <section className="panel tree-panel"><div className="panel-head"><div><h2><GitBranch size={18} /> BOM hierarchy</h2><p>Click any row to see its vendors, price and sub-components.</p></div>
                <div className="head-actions"><button className="ghost" onClick={expandAll}>Expand all</button><button className="ghost" onClick={() => setExpanded({})}>Collapse</button></div></div>
                <div className="search"><Search size={16} /><input placeholder="Search part number, name, vendor, material..." value={bomSearch} onChange={e => setBomSearch(e.target.value)} /></div>
                {bom.length ? <div className="table-wrap"><table className="data-table bom-table"><thead><tr><th>Component</th><th className="num">Qty</th><th className="num">Total</th><th>Vendor</th><th className="num">Unit cost</th><th className="num">Ext. cost</th></tr></thead>
                  <tbody>{(searchHits || childrenOf.get(0) || []).map(row)}</tbody></table></div>
                  : <div className="empty">Upload a STEP assembly file to build the BOM.</div>}
              </section>

              <section className="panel detail-panel">
                {!it ? <div className="empty">{itemLoading ? 'Loading component...' : 'Select a component in the BOM to see where it sits in the assembly, which vendors supply it and what it costs.'}</div> : <>
                  <div className="breadcrumb">{itemDetail.path.map(p => <React.Fragment key={p.id}><button onClick={() => openItem(p.id).catch(fail)}>{p.name}</button><ChevronRight size={13} /></React.Fragment>)}<span>{it.name}</span></div>
                  <h2 className="detail-title">{it.name}</h2>
                  <div className="detail-grid">
                    <div><span>Part number</span><b>{it.part_number || '—'}</b></div>
                    <div><span>Type</span><b>{it.child_count ? 'Assembly' : 'Purchased part'}</b></div>
                    <div><span>Item no.</span><b>{it.item_no}</b></div>
                    <div><span>Material</span><b>{it.material || '—'}</b></div>
                    <div><span>Qty per parent</span><b>{qty(it.quantity)}</b></div>
                    <div><span>Total qty per design</span><b>{qty(it.total_qty)}</b></div>
                    <div><span>{it.child_count ? 'Rolled-up cost / unit' : 'Unit price'}</span><b>{money(it.unit_cost, it.currency || cur)}</b></div>
                    <div><span>Extended cost</span><b>{money(it.extended_cost, it.currency || cur)}</b></div>
                  </div>

                  {itemDetail.children.length > 0 && <><h3>Components ({itemDetail.children.length})</h3>
                    <table className="data-table"><thead><tr><th>Component</th><th className="num">Qty</th><th>Vendor</th><th className="num">Cost</th></tr></thead>
                      <tbody>{itemDetail.children.map(c => <tr key={c.id} className="clickable" onClick={() => openItem(c.id).catch(fail)}><td><strong>{c.name}</strong><br /><small className="muted">{c.part_number}{c.child_count ? ` · ${c.child_count} components` : ''}</small></td><td className="num">{qty(c.quantity)}</td><td>{c.child_count ? <span className="muted small">assembly</span> : c.vendor_name || <span className="warn-chip">none</span>}</td><td className="num">{money(c.extended_cost === null ? null : c.unit_cost * c.quantity, cur)}</td></tr>)}</tbody></table></>}

                  {!it.child_count && <><h3>Sourcing — who can supply {it.part_number || 'this part'}</h3>
                    {!it.part_number ? <div className="empty">Add a part number to this item to match vendor prices.</div>
                      : itemDetail.quotes.length ? <table className="data-table"><thead><tr><th>Vendor</th><th className="num">Unit price</th><th className="num">Lead</th><th className="num">MOQ</th><th></th></tr></thead>
                        <tbody>{itemDetail.quotes.map(q => <tr key={q.vendor_id} className={q.selected ? 'selected-row' : ''}><td><strong>{q.vendor_name}</strong>{!q.is_active && <span className="warn-chip">Inactive</span>}<br /><small className="muted">{[q.contact_name, q.phone, q.email].filter(Boolean).join(' · ')}</small></td><td className="num">{money(q.unit_price, q.currency)}</td><td className="num">{q.lead_time_days ?? '—'} d</td><td className="num">{q.moq ?? '—'}</td><td>{q.selected ? <span className="vendor-chip">Selected</span> : <button className="ghost" disabled={!q.is_active || q.currency !== cur} title={q.currency !== cur ? `Design currency is ${cur}` : ''} onClick={() => chooseVendor(q.vendor_id)}>Use</button>}</td></tr>)}</tbody></table>
                        : <div className="empty warn">No vendor has quoted this part yet. Add a quote below or import a price list.</div>}
                    {it.part_number && <form className="quote-form" onSubmit={addQuote}>
                      <select aria-label="Quote vendor" required value={quoteForm.vendor_id} onChange={e => setQuoteForm({ ...quoteForm, vendor_id: e.target.value })}><option value="">Add / update quote from vendor…</option>{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
                      <input required type="number" min="0" step="0.01" placeholder={`Unit price ${cur}`} value={quoteForm.unit_price} onChange={e => setQuoteForm({ ...quoteForm, unit_price: e.target.value })} />
                      <input type="number" min="0" placeholder="Lead days" value={quoteForm.lead_time_days} onChange={e => setQuoteForm({ ...quoteForm, lead_time_days: e.target.value })} />
                      <input type="number" min="0" placeholder="MOQ" value={quoteForm.moq} onChange={e => setQuoteForm({ ...quoteForm, moq: e.target.value })} />
                      <button className="primary" type="submit"><Plus size={14} /> Save</button>
                    </form>}</>}

                  {itemDetail.where_used.length > 1 && <><h3>Also used in</h3><ul className="where-used">{itemDetail.where_used.map(w => <li key={w.design_id}>{w.design_name} {w.version}</li>)}</ul></>}
                </>}
              </section>
            </div>

            <details className="panel add-item"><summary><Settings2 size={16} /> Add a missing BOM item manually <span className="muted small">— only needed when the STEP file is missing a component (e.g. adhesives, labels, fluids)</span></summary>
              <form className="form-grid" onSubmit={addPart}>
                <label>Part / assembly name *<input required value={partForm.name} onChange={e => setPartForm({ ...partForm, name: e.target.value })} /></label>
                <label>Part number<input value={partForm.part_number} onChange={e => setPartForm({ ...partForm, part_number: e.target.value })} /></label>
                <label>Parent assembly<select aria-label="Parent assembly" value={partForm.parent_id} onChange={e => setPartForm({ ...partForm, parent_id: e.target.value })}><option value="">Top level</option>{bom.map(b => <option key={b.id} value={b.id}>{'\u00A0'.repeat(b.level * 3)}{b.item_no} {b.name}</option>)}</select></label>
                <label>Item type<select aria-label="Item type" value={partForm.item_type} onChange={e => setPartForm({ ...partForm, item_type: e.target.value })}><option value="part">Part</option><option value="assembly">Assembly</option></select></label>
                <label>Quantity per parent<input type="number" min="0.001" step="0.001" value={partForm.quantity} onChange={e => setPartForm({ ...partForm, quantity: e.target.value })} /></label>
                <label>Material<input value={partForm.material} onChange={e => setPartForm({ ...partForm, material: e.target.value })} /></label>
                <button className="primary full" type="submit"><Plus size={16} /> Add BOM item</button>
              </form>
            </details>
          </>}
        </section>
      </div>}
      </fieldset>
      <footer>SAM Builder · STEP BOM & Supplier Sourcing <span>Shared vendor directory · Persistent local database</span></footer>
    </div>
  </div>;
}

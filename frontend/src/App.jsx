import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import ScalerScreen from './components/ScalerScreen';
import VendorList from './components/VendorList';
import VendorRegistration from './components/VendorRegistration';
import ProductFileUpload from './components/ProductFileUpload';
import SamSizerScreen from './components/SamSizerScreen';
import './App.css';
import { API_URL, request } from './api';

const BomWorkspace = lazy(() => import('./components/BomWorkspace'));
const tabNames = { sizer: 'SAM Sizer', scaler: 'Scaler Tool', bom: 'BOM Generator', products: 'Products & Data', vendors: 'Vendors', register: 'Register Vendor' };
const initialTab = () => {
  const tab = new URLSearchParams(window.location.search).get('tab');
  return Object.hasOwn(tabNames, tab) ? tab : 'scaler';
};
const normalizedVendors = data => {
  if (!Array.isArray(data)) throw new Error('Invalid vendor-directory response.');
  return data.map(v => ({
    vendorId: v.vendor_id, companyName: v.company_name, cin: v.cin,
    gstNumber: v.gst_number, address: v.address, email: v.email || '',
    whatsappNumber: v.whatsapp_number || '', services: v.services.map(s => s.service_name),
    status: v.status
  }));
};

function App() {
  const [activeTab, setActiveTabState] = useState(initialTab);
  const [vendors, setVendors] = useState([]);
  const [vendorError, setVendorError] = useState('');
  const [headerPanel, setHeaderPanel] = useState('');
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState('');

  const refreshVendors = useCallback(async () => {
    setVendors(normalizedVendors(await request('/vendors')));
    setVendorError('');
  }, []);

  useEffect(() => {
    let active = true;
    request('/vendors').then(data => { if (active) setVendors(normalizedVendors(data)); })
      .catch(e => { if (active) setVendorError(e.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const changed = () => setActiveTabState(initialTab());
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    setHeaderPanel('');
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.pushState({}, '', url.toString());
  };
  const navKey = (e, tab) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); setActiveTab(tab); } };
  const checkHealth = async () => {
    setHeaderPanel('status'); setHealth(null); setHealthError('');
    try { setHealth(await request('/api/health')); } catch (e) { setHealthError(e.message); }
  };

  const handleAddVendor = async (newVendor) => {
    const services = await request('/services');
    const serviceIds = [];
    for (const name of newVendor.services) {
      let service = services.find(item => item.service_name === name);
      if (!service) {
        service = await request('/services', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ service_id: `SRV-${crypto.randomUUID()}`, service_name: name }),
        });
        services.push(service);
      }
      serviceIds.push(service.service_id);
    }
    await request('/vendors', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendor_id: newVendor.vendorId, company_name: newVendor.companyName,
        cin: newVendor.cin, gst_number: newVendor.gstNumber, address: newVendor.address,
        email: newVendor.email, whatsapp_number: newVendor.whatsapp_number,
        services: serviceIds,
      }),
    });
    await refreshVendors();
  };

  return (
    <div className="app-container">
      {/* LEFT SIDEBAR */}
      <nav className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-logo">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#3b82f6"/>
              <path d="M2 17L12 22L22 17M2 12L12 17L22 12" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <h2>SAM Builder</h2>
        </div>

        <div className="nav-section">
          <div className="nav-group-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
            Scaler Tool
          </div>
          <ul>
            <li role="button" aria-label="Open SAM Sizer" tabIndex={0} onKeyDown={e => navKey(e, 'sizer')} className={activeTab === 'sizer' ? 'active' : ''} onClick={() => setActiveTab('sizer')}>
              {activeTab === 'sizer' && <div className="nav-indicator"></div>}
              SAM Sizer
            </li>
            <li role="button" aria-label="Open BOM Generator" tabIndex={0} onKeyDown={e => navKey(e, 'bom')} className={activeTab === 'bom' ? 'active' : ''} onClick={() => setActiveTab('bom')}>
              {activeTab === 'bom' && <div className="nav-indicator"></div>}
              BOM Generator
            </li>
            <li role="button" aria-label="Open Part Scalability" tabIndex={0} onKeyDown={e => navKey(e, 'scaler')} className={activeTab === 'scaler' ? 'active' : ''} onClick={() => setActiveTab('scaler')}>
              {activeTab === 'scaler' && <div className="nav-indicator"></div>}
              Part Scalability
            </li>
            <li role="button" aria-label="Open Products and Data" tabIndex={0} onKeyDown={e => navKey(e, 'products')} className={activeTab === 'products' ? 'active' : ''} onClick={() => setActiveTab('products')}>
              {activeTab === 'products' && <div className="nav-indicator"></div>}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
              Products & Data
            </li>
          </ul>
        </div>

        <div className="nav-section" style={{ marginTop: '10px' }}>
          <ul>
            <li role="button" aria-label="Open Vendors" tabIndex={0} onKeyDown={e => navKey(e, 'vendors')} className={activeTab === 'vendors' ? 'active' : ''} onClick={() => setActiveTab('vendors')}>
              {activeTab === 'vendors' && <div className="nav-indicator"></div>}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
              Vendors
            </li>
            <li role="button" aria-label="Open Register Vendor" tabIndex={0} onKeyDown={e => navKey(e, 'register')} className={activeTab === 'register' ? 'active' : ''} onClick={() => setActiveTab('register')}>
              {activeTab === 'register' && <div className="nav-indicator"></div>}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>
              Register Vendor
            </li>
          </ul>
        </div>

        <div className="sidebar-footer">
          <div className="footer-logo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#3b82f6"/></svg>
          </div>
          <div className="footer-info">
            <div className="footer-title">SAM Builder</div>
            <div className="footer-sub">Robotics Configuration & BOM</div>
            <div className="footer-version">v1.0.0</div>
          </div>
        </div>
      </nav>

      {/* MAIN LAYOUT */}
      <div className="main-layout">
        
        {/* TOP HEADER */}
        <header className="top-header">
          <div className="breadcrumb">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
            <span>SAM Builder</span>
            <span className="separator">›</span>
            <span className="current">{tabNames[activeTab]}</span>
          </div>
          
          <div className="header-actions">
            <button className="icon-btn" aria-label="System status" aria-expanded={headerPanel === 'status'} onClick={() => headerPanel === 'status' ? setHeaderPanel('') : checkHealth()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
            </button>
            <button type="button" className="user-profile" aria-label="Workspace information" aria-expanded={headerPanel === 'workspace'} onClick={() => setHeaderPanel(headerPanel === 'workspace' ? '' : 'workspace')}>
              <span className="avatar">SB</span>
              <span className="user-name">Workspace</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            {headerPanel && <section role="dialog" aria-label={headerPanel === 'status' ? 'System status' : 'Workspace information'} className="header-panel">
              <button type="button" aria-label="Close workspace panel" className="btn btn-secondary" onClick={() => setHeaderPanel('')}>Close</button>
              {headerPanel === 'status' ? <><h2>System status</h2>{healthError ? <p role="alert">{healthError}</p> : health ? <p role="status">API connected. Database: {health.database}.</p> : <p role="status">Checking API...</p>}<button type="button" className="btn btn-primary" onClick={checkHealth}>Recheck connection</button></>
                : <><h2>Local workspace</h2><p>Your data is saved in this workspace's backend database.</p><p>No user is signed in. Customer authentication must be configured before public deployment.</p><a href={`${API_URL}/docs`} target="_blank" rel="noreferrer">API documentation</a></>}
            </section>}
          </div>
        </header>

        {/* CONTENT */}
        <main className="content">
          {vendorError && <div role="alert" className="error-banner">Unable to load vendors: {vendorError} <button type="button" onClick={() => refreshVendors().catch(e => setVendorError(e.message))}>Retry vendor directory</button></div>}
          {activeTab === 'bom' && <Suspense fallback={<p role="status">Loading BOM workspace...</p>}><BomWorkspace onVendorsChanged={refreshVendors} /></Suspense>}
          {activeTab === 'sizer' && <SamSizerScreen />}
          {activeTab === 'scaler' && <ScalerScreen vendors={vendors} />}
          {activeTab === 'vendors' && <VendorList vendors={vendors} onAddVendor={handleAddVendor} onVendorsChanged={refreshVendors} />}
          {activeTab === 'register' && (
            <div className="fade-in">
              <h2>Onboard New Vendor</h2>
              <p className="part-subtitle" style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>Register a new vendor and specify their manufacturing capabilities.</p>
              <div style={{ background: 'white', padding: '24px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
                <VendorRegistration onAddVendor={handleAddVendor} />
              </div>
            </div>
          )}
          {activeTab === 'products' && (
            <div className="fade-in">
              <h2>Product Management</h2>
              <p className="part-subtitle" style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>Upload product details and the 5 required data types for automated RFQs.</p>
              <div style={{ background: 'white', padding: '24px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
                <ProductFileUpload />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;

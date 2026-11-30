import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import ScalerScreen from './components/ScalerScreen';
import VendorList from './components/VendorList';
import VendorRegistration from './components/VendorRegistration';
import ProductFileUpload from './components/ProductFileUpload';
import { vendors as mockVendors } from './components/mockData';
import './App.css';
import { request } from './api';

const BomWorkspace = lazy(() => import('./components/BomWorkspace'));

function App() {
  const getInitialTab = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('tab') || 'scaler';
    } catch {
      return 'scaler';
    }
  };

  const [activeTab, setActiveTabState] = useState(getInitialTab);
  const [vendors, setVendors] = useState(mockVendors);

  const refreshVendors = useCallback(() => {
    return request('/vendors')
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          // Merge API vendors with mock vendors
          const merged = [...data];
          mockVendors.forEach(mv => {
            if (!merged.some(v => v.vendorId === mv.vendorId || v.vendor_id === mv.vendorId)) {
              merged.push(mv);
            }
          });
          const normalized = merged.map(v => ({
            vendorId: v.vendor_id || v.vendorId,
            companyName: v.company_name || v.companyName,
            cin: v.cin,
            gstNumber: v.gst_number || v.gstNumber,
            address: v.address,
            email: v.email || 'procurement@vendor-partner.com',
            whatsappNumber: v.whatsapp_number || v.whatsappNumber || '+919876543210',
            services: Array.isArray(v.services) ? v.services.map(s => typeof s === 'string' ? s : s.service_name) : ['General Machining'],
            rating: v.rating || 4.5,
            leadTime: v.leadTime || '7-10 Days',
            capacity: v.capacity || 'Available'
          }));
          setVendors(normalized);
        }
      })
      .catch(err => console.error('Unable to refresh vendors:', err));
  }, []);

  useEffect(() => { refreshVendors(); }, [refreshVendors]);

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.toString());
    } catch {}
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
        api_key: newVendor.api_key, services: serviceIds,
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
            <li className={activeTab === 'bom' ? 'active' : ''} onClick={() => setActiveTab('bom')}>
              {activeTab === 'bom' && <div className="nav-indicator"></div>}
              BOM Generator
            </li>
            <li className={activeTab === 'scaler' ? 'active' : ''} onClick={() => setActiveTab('scaler')}>
              {activeTab === 'scaler' && <div className="nav-indicator"></div>}
              Part Scalability
            </li>
            <li className={activeTab === 'products' ? 'active' : ''} onClick={() => setActiveTab('products')}>
              {activeTab === 'products' && <div className="nav-indicator"></div>}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
              Products & Data
            </li>
          </ul>
        </div>

        <div className="nav-section" style={{ marginTop: '10px' }}>
          <ul>
            <li className={activeTab === 'vendors' ? 'active' : ''} onClick={() => setActiveTab('vendors')}>
              {activeTab === 'vendors' && <div className="nav-indicator"></div>}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
              Vendors
            </li>
            <li className={activeTab === 'register' ? 'active' : ''} onClick={() => setActiveTab('register')}>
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
            <span className="current">{{ scaler: 'Scaler Tool', bom: 'BOM Generator', products: 'Products & Data', vendors: 'Vendors', register: 'Register Vendor' }[activeTab]}</span>
          </div>
          
          <div className="header-actions">
            <button className="icon-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
            </button>
            <div className="user-profile">
              <div className="avatar">AV</div>
              <span className="user-name">Anil Vyas</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </div>
          </div>
        </header>

        {/* CONTENT */}
        <main className="content">
          {activeTab === 'bom' && <Suspense fallback={<p role="status">Loading BOM workspace...</p>}><BomWorkspace onVendorsChanged={refreshVendors} /></Suspense>}
          {activeTab === 'scaler' && <ScalerScreen vendors={vendors} />}
          {activeTab === 'vendors' && <VendorList vendors={vendors} onAddVendor={handleAddVendor} />}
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

import React, { useState, useEffect } from 'react';
import ScalerScreen from './components/ScalerScreen';
import VendorList from './components/VendorList';
import VendorRegistration from './components/VendorRegistration';
import ProductFileUpload from './components/ProductFileUpload';
import SamSizerScreen from './components/SamSizerScreen';
import CadBomScreen from './components/CadBomScreen';
import RfqRecordsScreen from './components/RfqRecordsScreen';
import { vendors as mockVendors } from './components/mockData';
import './App.css';

function App() {
  const getInitialTab = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('tab') || 'sizer';
    } catch {
      return 'sizer';
    }
  };

  const [activeTab, setActiveTabState] = useState(getInitialTab);
  const [vendors, setVendors] = useState(mockVendors);

  useEffect(() => {
    fetch('http://localhost:8000/vendors')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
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
      .catch(() => console.log('Loaded mock vendors'));
  }, []);

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleAddVendor = (newVendor) => {
    setVendors([newVendor, ...vendors]);
  };

  const getBreadcrumbTitle = () => {
    switch (activeTab) {
      case 'sizer': return 'SAM Robot Sizer & URDF';
      case 'scaler': return 'Part Scalability & Scaler Tool';
      case 'cad-bom': return 'CAD Assembly & STEP BOM';
      case 'products': return 'Product Data Management';
      case 'vendors': return 'Vendors Directory';
      case 'register': return 'Vendor Onboarding';
      case 'rfqs': return 'Dispatched RFQ Packages';
      default: return 'SAM Builder Platform';
    }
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

        {/* SECTION 1: ROBOT SYNTHESIS & SIZING */}
        <div className="nav-section">
          <div className="nav-group-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
            </svg>
            Design & Synthesis
          </div>
          <ul>
            <li className={activeTab === 'sizer' ? 'active' : ''} onClick={() => setActiveTab('sizer')}>
              {activeTab === 'sizer' && <div className="nav-indicator"></div>}
              SAM Robot Sizer
            </li>
            <li className={activeTab === 'cad-bom' ? 'active' : ''} onClick={() => setActiveTab('cad-bom')}>
              {activeTab === 'cad-bom' && <div className="nav-indicator"></div>}
              CAD STEP BOM
            </li>
          </ul>
        </div>

        {/* SECTION 2: SCALER & PARTS */}
        <div className="nav-section" style={{ marginTop: '12px' }}>
          <div className="nav-group-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
            Parts & Configuration
          </div>
          <ul>
            <li className={activeTab === 'scaler' ? 'active' : ''} onClick={() => setActiveTab('scaler')}>
              {activeTab === 'scaler' && <div className="nav-indicator"></div>}
              Part Scalability
            </li>
            <li className={activeTab === 'products' ? 'active' : ''} onClick={() => setActiveTab('products')}>
              {activeTab === 'products' && <div className="nav-indicator"></div>}
              Products & Data
            </li>
          </ul>
        </div>

        {/* SECTION 3: SOURCING & PROCUREMENT */}
        <div className="nav-section" style={{ marginTop: '12px' }}>
          <div className="nav-group-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
              <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
              <line x1="12" y1="22.08" x2="12" y2="12"></line>
            </svg>
            Procurement & RFQ
          </div>
          <ul>
            <li className={activeTab === 'vendors' ? 'active' : ''} onClick={() => setActiveTab('vendors')}>
              {activeTab === 'vendors' && <div className="nav-indicator"></div>}
              Vendors Directory
            </li>
            <li className={activeTab === 'register' ? 'active' : ''} onClick={() => setActiveTab('register')}>
              {activeTab === 'register' && <div className="nav-indicator"></div>}
              Register Vendor
            </li>
            <li className={activeTab === 'rfqs' ? 'active' : ''} onClick={() => setActiveTab('rfqs')}>
              {activeTab === 'rfqs' && <div className="nav-indicator"></div>}
              Dispatched RFQs
            </li>
          </ul>
        </div>

        <div className="sidebar-footer">
          <div className="footer-logo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 2L2 7L12 12L22 7L12 2Z" fill="#3b82f6"/></svg>
          </div>
          <div className="footer-info">
            <div className="footer-title">Dreambot SAM Platform</div>
            <div className="footer-sub">Sizing • CAD BOM • Scaler</div>
            <div className="footer-version">v2.0 Unified</div>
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
            <span className="current">{getBreadcrumbTitle()}</span>
          </div>
          
          <div className="header-actions">
            <span style={{ fontSize: '0.8rem', background: '#ecfdf5', color: '#059669', padding: '4px 10px', borderRadius: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }}></span>
              FastAPI :8000 Active
            </span>
            <div className="user-profile">
              <div className="avatar">AV</div>
              <span className="user-name">Anil Vyas</span>
            </div>
          </div>
        </header>

        {/* CONTENT AREA */}
        <main className="content">
          {activeTab === 'sizer' && <SamSizerScreen />}
          {activeTab === 'cad-bom' && <CadBomScreen />}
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
          {activeTab === 'rfqs' && <RfqRecordsScreen />}
        </main>
      </div>
    </div>
  );
}

export default App;

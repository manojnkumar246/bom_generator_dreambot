import React, { useState } from 'react';
import { availableServices } from './mockData';

export default function VendorRegistration({ onAddVendor }) {
  const [formData, setFormData] = useState({
    companyName: '',
    cin: '',
    gstNumber: '',
    address: '',
    services: [],
    email: '',
    whatsapp_number: '',
    api_key: ''
  });
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleCheckboxChange = (service) => {
    setFormData(prev => ({
      ...prev,
      services: prev.services.includes(service)
        ? prev.services.filter(s => s !== service)
        : [...prev.services, service]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.companyName) {
      alert("Company Name is required!");
      return;
    }
    const newVendor = {
      ...formData,
      vendorId: `VEN-${Date.now()}`
    };
    setSaving(true);
    setError('');
    try {
      await onAddVendor(newVendor);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
      setFormData({ companyName: '', cin: '', gstNumber: '', address: '', services: [], email: '', whatsapp_number: '', api_key: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="form-container" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
        {success && <div className="success-banner">Vendor successfully registered!</div>}
        {error && <div role="alert">{error}</div>}
        
        <div className="form-grid">
          <div className="form-group full-width">
            <label>Company Name <span className="required">*</span></label>
            <input type="text" name="companyName" placeholder="e.g. ABC Engineering Pvt Ltd" value={formData.companyName} onChange={handleChange} required />
          </div>
          <div className="form-group">
            <label>CIN</label>
            <input type="text" name="cin" placeholder="e.g. U29299PN2000PTC015" value={formData.cin} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label>GST Number</label>
            <input type="text" name="gstNumber" placeholder="e.g. 27AADCA1234B1Z5" value={formData.gstNumber} onChange={handleChange} />
          </div>
          <div className="form-group full-width">
            <label>Registered Address</label>
            <input type="text" name="address" placeholder="Full company address" value={formData.address} onChange={handleChange} />
          </div>
        </div>

        <div className="services-section" style={{ marginTop: '20px' }}>
          <h3>Contact & Integrations (Optional)</h3>
          <p className="section-desc">Add these if you want to automatically send RFQs to this vendor.</p>
          <div className="form-grid">
            <div className="form-group">
              <label>Email Address</label>
              <input type="email" name="email" placeholder="vendor@example.com" value={formData.email} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>WhatsApp Number</label>
              <input type="text" name="whatsapp_number" placeholder="+1234567890" value={formData.whatsapp_number} onChange={handleChange} />
            </div>
            <div className="form-group full-width">
              <label>API Key</label>
              <input type="text" name="api_key" placeholder="API Key (Optional)" value={formData.api_key} onChange={handleChange} />
            </div>
          </div>
        </div>
        
        <div className="services-section">
          <h3>Services Offered</h3>
          <p className="section-desc">Select all manufacturing capabilities provided by this vendor.</p>
          <div className="checkbox-grid">
            {availableServices.map(service => (
              <label key={service} className={`service-card ${formData.services.includes(service) ? 'selected' : ''}`}>
                <input 
                  type="checkbox" 
                  checked={formData.services.includes(service)}
                  onChange={() => handleCheckboxChange(service)}
                />
                <span className="service-name">{service}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary submit-btn" disabled={saving}>{saving ? 'Saving...' : 'Register Vendor'}</button>
        </div>
      </form>
    </>
  );
}

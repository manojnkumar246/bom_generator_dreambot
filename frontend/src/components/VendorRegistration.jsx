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
    whatsapp_number: ''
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
    if (!formData.companyName.trim()) {
      setError('Company Name is required.');
      return;
    }
    const newVendor = {
      ...formData,
      companyName: formData.companyName.trim(),
      vendorId: `VEN-${crypto.randomUUID()}`
    };
    setSaving(true);
    setError('');
    try {
      await onAddVendor(newVendor);
      setSuccess(true);
      setFormData({ companyName: '', cin: '', gstNumber: '', address: '', services: [], email: '', whatsapp_number: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="form-container" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
        {success && <div role="status" className="success-banner">Vendor successfully registered!</div>}
        {error && <div role="alert">{error}</div>}
        <fieldset className="form-fields" disabled={saving}>
        <div className="form-grid">
          <div className="form-group full-width">
            <label>Company Name <span className="required">*</span></label>
            <input aria-label="Company Name" type="text" maxLength={160} name="companyName" placeholder="e.g. ABC Engineering Pvt Ltd" value={formData.companyName} onChange={handleChange} required />
          </div>
          <div className="form-group">
            <label>CIN</label>
            <input aria-label="CIN" type="text" name="cin" placeholder="e.g. U29299PN2000PTC015" value={formData.cin} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label>GST Number</label>
            <input aria-label="GST Number" type="text" name="gstNumber" placeholder="e.g. 27AADCA1234B1Z5" value={formData.gstNumber} onChange={handleChange} />
          </div>
          <div className="form-group full-width">
            <label>Registered Address</label>
            <input aria-label="Registered Address" type="text" name="address" placeholder="Full company address" value={formData.address} onChange={handleChange} />
          </div>
        </div>

        <div className="services-section" style={{ marginTop: '20px' }}>
          <h3>Vendor Contact (Optional)</h3>
          <p className="section-desc">These contacts are used for manual email and WhatsApp drafts. No message is sent automatically.</p>
          <div className="form-grid">
            <div className="form-group">
              <label>Email Address</label>
              <input aria-label="Email Address" type="email" name="email" placeholder="vendor@example.com" value={formData.email} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>WhatsApp Number</label>
              <input aria-label="WhatsApp Number" type="tel" name="whatsapp_number" placeholder="+1234567890" value={formData.whatsapp_number} onChange={handleChange} />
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
        </fieldset>
      </form>
    </>
  );
}

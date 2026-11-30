import React, { useState } from 'react';

export default function ProductFileUpload() {
  const [productName, setProductName] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [files, setFiles] = useState({
    GLB: null,
    Guide: null,
    BOM: null,
    Gerber: null,
    Images: null
  });
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleFileChange = (type, e) => {
    setFiles(prev => ({ ...prev, [type]: e.target.files[0] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!productName) {
      alert("Product Name is required!");
      return;
    }
    
    setLoading(true);

    try {
      // 1. Create Product
      const productRes = await fetch('http://localhost:8000/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          id: `PROD-${Date.now()}`,
          name: productName, 
          description: productDescription 
        })
      });
      const product = await productRes.json();

      // 2. Upload Files
      for (const [type, file] of Object.entries(files)) {
        if (file) {
          const formData = new FormData();
          formData.append('file_type', type);
          formData.append('file', file);
          
          await fetch(`http://localhost:8000/products/${product.id}/files`, {
            method: 'POST',
            body: formData
          });
        }
      }

      setSuccess(true);
      setTimeout(() => setSuccess(false), 4000);
      setProductName('');
      setProductDescription('');
      setFiles({ GLB: null, Guide: null, BOM: null, Gerber: null, Images: null });
      
    } catch (err) {
      alert("Error creating product and uploading files");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="form-container" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
      {success && <div className="success-banner">Product and files successfully uploaded! Ready for RFQ.</div>}
      
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="form-group full-width">
            <label>Product Name <span className="required">*</span></label>
            <input 
              type="text" 
              placeholder="e.g. SAM Robot Arm v2" 
              value={productName} 
              onChange={e => setProductName(e.target.value)} 
              required 
            />
          </div>
          <div className="form-group full-width">
            <label>Description</label>
            <input 
              type="text" 
              placeholder="Optional description of the product" 
              value={productDescription} 
              onChange={e => setProductDescription(e.target.value)} 
            />
          </div>
        </div>

        <div className="services-section" style={{ marginTop: '20px' }}>
          <h3>Required RFQ Files</h3>
          <p className="section-desc">Upload the 5 essential data types required to automatically generate an RFQ for vendors.</p>
          
          <div className="form-grid" style={{ marginTop: '16px' }}>
            <div className="form-group">
              <label>1. 3D Model (.GLB)</label>
              <input type="file" accept=".glb" onChange={(e) => handleFileChange('GLB', e)} />
            </div>
            
            <div className="form-group">
              <label>2. Step-by-step Guide (PDF/Doc)</label>
              <input type="file" accept=".pdf,.doc,.docx" onChange={(e) => handleFileChange('Guide', e)} />
            </div>

            <div className="form-group">
              <label>3. Bill of Materials (BOM)</label>
              <input type="file" accept=".csv,.xlsx" onChange={(e) => handleFileChange('BOM', e)} />
            </div>

            <div className="form-group">
              <label>4. Gerber Files (PCBs) - ZIP</label>
              <input type="file" accept=".zip" onChange={(e) => handleFileChange('Gerber', e)} />
            </div>

            <div className="form-group full-width">
              <label>5. Images / Renders</label>
              <input type="file" accept="image/*" onChange={(e) => handleFileChange('Images', e)} />
            </div>
          </div>
        </div>

        <div className="form-actions" style={{ marginTop: '24px' }}>
          <button type="submit" className="btn btn-primary submit-btn" disabled={loading}>
            {loading ? 'Uploading...' : 'Save Product & Upload Data'}
          </button>
        </div>
      </form>
    </div>
  );
}

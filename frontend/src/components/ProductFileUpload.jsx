import React, { useEffect, useRef, useState } from 'react';
import { API_URL, request } from '../api';

const fileTypes = [
  ['GLB', '3D Model', '.glb'],
  ['Guide', 'Guide / documentation', '.pdf,.doc,.docx'],
  ['BOM', 'Bill of Materials', '.csv,.xlsx'],
  ['Gerber', 'Gerber archive', '.zip'],
  ['Images', 'Image / render', '.png,.jpg,.jpeg,.webp,.gif,.bmp'],
];

export default function ProductFileUpload() {
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const form = useRef(null);

  useEffect(() => {
    let active = true;
    request('/products').then(data => { if (active) setProducts(data); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setListLoading(false); });
    return () => { active = false; };
  }, []);

  async function refresh() {
    setListLoading(true); setError('');
    try { setProducts(await request('/products')); }
    catch (e) { setError(e.message); }
    finally { setListLoading(false); }
  }
  function choose(id) {
    setProductId(id); setSuccess(''); setError('');
    const product = products.find(p => p.id === id);
    setName(product?.name || ''); setDescription(product?.description || '');
    form.current.reset();
  }
  async function submit(e) {
    e.preventDefault(); setLoading(true); setError(''); setSuccess('');
    try {
      const body = new FormData();
      body.append('name', name.trim()); body.append('description', description);
      if (productId) body.append('product_id', productId);
      for (const [type] of fileTypes) {
        const file = form.current.elements.namedItem(type).files[0];
        if (file) { body.append('file_types', type); body.append('files', file); }
      }
      await request('/products/upload', { method: 'POST', body });
      const saved = await request('/products');
      setProducts(saved);
      setProductId(''); setName(''); setDescription('');
      form.current.reset();
      setSuccess('Product and selected files successfully uploaded. Package data is saved; nothing has been sent to a supplier.');
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }
  return <div>
    {success && <div role="status" className="success-banner">{success}</div>}
    {error && <div role="alert" className="error-banner">{error}</div>}
    <form ref={form} onSubmit={submit}>
      <fieldset className="form-fields" disabled={loading}>
        <div className="form-grid">
          <label className="form-group full-width">Create or update product
            <select aria-label="Create or update product" value={productId} onChange={e => choose(e.target.value)}>
              <option value="">Create new product</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
            </select>
          </label>
          <label className="form-group full-width">Product Name *
            <input required maxLength={200} placeholder="e.g. SAM Robot Arm v2" value={name} onChange={e => setName(e.target.value)} />
          </label>
          <label className="form-group full-width">Description
            <input placeholder="Optional description of the product" value={description} onChange={e => setDescription(e.target.value)} />
          </label>
        </div>
        <h3>RFQ attachments</h3>
        <p>Upload genuine engineering files. Only uploaded attachments are included in RFQs; missing formats are never fabricated. Maximum combined upload: 100 MB.</p>
        <div className="form-grid">{fileTypes.map(([type, label, accept]) => <label key={type} className="form-group">{label}<input type="file" name={type} accept={accept} /></label>)}</div>
        <div className="form-actions"><button type="submit" className="btn btn-primary">{loading ? 'Uploading...' : 'Save Product & Upload Data'}</button></div>
      </fieldset>
    </form>
    <section className="saved-records">
      <div className="section-toolbar"><h3>Saved products</h3><button className="btn btn-secondary" disabled={listLoading || loading} onClick={refresh}>{listLoading ? 'Loading...' : 'Refresh products'}</button></div>
      {!listLoading && !products.length && <p>No products saved yet.</p>}
      {products.map(product => <article className="product-card" key={product.id}>
        <div className="section-toolbar"><div><h4>{product.name}</h4><small>{product.id}</small></div><button className="btn btn-secondary" disabled={loading} onClick={() => { choose(product.id); form.current.scrollIntoView({ behavior: 'smooth' }); }}>Edit / add files</button></div>
        {product.description && <p>{product.description}</p>}
        {!product.files.length ? <p>No files attached. Add files before preparing a product RFQ.</p> : <ul>{product.files.map(file => <li key={file.id}>
          {file.file_type}: <a href={`${API_URL}/products/${encodeURIComponent(product.id)}/files/${file.id}`} download>{file.filename || file.file_type}</a>
        </li>)}</ul>}
      </article>)}
    </section>
  </div>;
}

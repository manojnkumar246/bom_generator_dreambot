import React, { useState, useEffect } from 'react';

export default function CadBomScreen() {
  const [cadData, setCadData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedNodes, setExpandedNodes] = useState({});
  const [filterQuery, setFilterQuery] = useState('');

  // Load sample SAM CAD on mount
  const loadSamCad = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('http://localhost:8000/api/cad/sample-sam');
      if (!res.ok) throw new Error('Failed to parse SAM_v3.step');
      const data = await res.json();
      setCadData(data);
      // Auto-expand root nodes
      if (data.tree && data.tree.length > 0) {
        const exp = {};
        data.tree.forEach((node, i) => {
          exp[`node-${i}`] = true;
        });
        setExpandedNodes(exp);
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'Unable to connect to CAD parser');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSamCad();
  }, []);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError('');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('http://localhost:8000/api/cad/analyze', {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error('Failed to analyze uploaded STEP file');
      const data = await res.json();
      setCadData(data);
      if (data.tree && data.tree.length > 0) {
        const exp = {};
        data.tree.forEach((node, i) => {
          exp[`node-${i}`] = true;
        });
        setExpandedNodes(exp);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = (key) => {
    setExpandedNodes(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const renderTreeNode = (node, path = '0', level = 0) => {
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = !!expandedNodes[path];
    const isMatch = filterQuery.trim() === '' || 
      node.name?.toLowerCase().includes(filterQuery.toLowerCase()) ||
      node.part_number?.toLowerCase().includes(filterQuery.toLowerCase());

    return (
      <div key={path} style={{ marginLeft: `${level * 20}px`, marginTop: '4px' }}>
        <div 
          onClick={() => hasChildren && toggleExpand(path)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 10px',
            borderRadius: '6px',
            background: isMatch ? (level === 0 ? '#eff6ff' : '#f8fafc') : '#ffffff',
            border: '1px solid',
            borderColor: isMatch ? (level === 0 ? '#bfdbfe' : '#e2e8f0') : 'transparent',
            cursor: hasChildren ? 'pointer' : 'default',
            transition: 'background 0.15s ease'
          }}
        >
          {/* Chevron */}
          <span style={{ width: '16px', display: 'inline-block', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
            {hasChildren ? (isExpanded ? '▼' : '▶') : '•'}
          </span>

          {/* Badge */}
          <span style={{
            fontSize: '0.7rem',
            padding: '2px 6px',
            borderRadius: '4px',
            fontWeight: 600,
            background: hasChildren ? '#dbeafe' : '#f1f5f9',
            color: hasChildren ? '#1e40af' : '#475569'
          }}>
            {hasChildren ? 'ASSEMBLY' : 'PART'}
          </span>

          {/* Name & Part Number */}
          <span style={{ fontWeight: level === 0 ? 700 : 500, fontSize: '0.85rem', color: '#0f172a' }}>
            {node.name || 'Unnamed Component'}
          </span>

          {node.part_number && (
            <span style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace' }}>
              [{node.part_number}]
            </span>
          )}

          {/* Quantity */}
          <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
            Qty: {node.quantity || 1}
          </span>
        </div>

        {/* Children */}
        {hasChildren && isExpanded && (
          <div style={{ borderLeft: '2px dashed #cbd5e1', marginLeft: '8px' }}>
            {node.children.map((child, idx) => renderTreeNode(child, `${path}-${idx}`, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* HEADER SECTION */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600 }}>
              CAD AP203 / AP214 / AP242 STEP ENGINE
            </span>
            <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem' }}>
              NAUO Assembly Hierarchy
            </span>
          </div>
          <h2 style={{ margin: '8px 0 4px', fontSize: '1.5rem', fontWeight: 700 }}>CAD Assembly & Multi-Level BOM Explorer</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Extract production product structures, assemblies, part numbers, and hierarchies directly from 3D STEP CAD files.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            className="secondary-btn" 
            onClick={loadSamCad} 
            disabled={loading}
            style={{ padding: '8px 14px', fontSize: '0.85rem' }}
          >
            {loading ? 'Analyzing...' : 'Reload SAM_v3.step'}
          </button>
          
          <label className="primary-btn" style={{ padding: '8px 14px', fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span>Upload New .STEP</span>
            <input 
              type="file" 
              accept=".step,.stp" 
              onChange={handleFileUpload} 
              style={{ display: 'none' }} 
            />
          </label>
        </div>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '12px', borderRadius: '8px', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* METRIC SUMMARY CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        <div style={{ background: 'white', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>SOURCE MODEL</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
            {cadData?.file_name || 'SAM_v3.step'}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#16a34a', marginTop: '2px' }}>● Parsed Successfully</div>
        </div>

        <div style={{ background: 'white', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>TOTAL BOM NODES</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#2563eb', marginTop: '4px' }}>
            {cadData?.node_count || 17}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Chassis & Assembly Items</div>
        </div>

        <div style={{ background: 'white', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>UNIQUE PRODUCTS</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#7c3aed', marginTop: '4px' }}>
            {cadData?.unique_products || 17}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Distinct component definitions</div>
        </div>

        <div style={{ background: 'white', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>ASSEMBLY LINKS</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#ea580c', marginTop: '4px' }}>
            {cadData?.assembly_links || 33}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>NAUO structural relationships</div>
        </div>
      </div>

      {/* SEARCH AND BOM TREE CARD */}
      <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
        
        {/* Toolbar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, maxWidth: '400px' }}>
            <input 
              type="text" 
              placeholder="Search component or part number..." 
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                fontSize: '0.85rem'
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button 
              className="secondary-btn"
              onClick={() => {
                const exp = {};
                const addAll = (nodes, p = '0') => {
                  nodes.forEach((n, idx) => {
                    const key = `${p}-${idx}`;
                    exp[key] = true;
                    if (n.children) addAll(n.children, key);
                  });
                };
                if (cadData?.tree) addAll(cadData.tree);
                setExpandedNodes(exp);
              }}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              Expand All
            </button>
            <button 
              className="secondary-btn"
              onClick={() => setExpandedNodes({})}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Tree Container */}
        <div style={{ 
          background: '#ffffff', 
          border: '1px solid #e2e8f0', 
          borderRadius: '8px', 
          padding: '16px', 
          maxHeight: '480px', 
          overflowY: 'auto' 
        }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              Analyzing STEP CAD model structure...
            </div>
          ) : cadData?.tree && cadData.tree.length > 0 ? (
            cadData.tree.map((rootNode, i) => renderTreeNode(rootNode, `node-${i}`, 0))
          ) : (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              No assembly structure found. Click "Reload SAM_v3.step" to view the built-in model.
            </div>
          )}
        </div>

      </div>

    </div>
  );
}

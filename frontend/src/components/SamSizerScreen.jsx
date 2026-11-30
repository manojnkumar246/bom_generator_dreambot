import React, { useState, useEffect, useRef } from 'react';

const BASELINE = {
  length: 0.5,
  width: 0.4,
  height: 0.3,
  payload: 10.0,
  runtime: 2.0,
  mass: 25.0
};

export default function SamSizerScreen() {
  const [prompt, setPrompt] = useState('Build SAM robot carrying 35kg with 5.5 hours runtime');
  const [payload, setPayload] = useState(35.0);
  const [runtime, setRuntime] = useState(5.5);
  const [scaleHeightWithPayload, setScaleHeightWithPayload] = useState(false);
  const [sizingData, setSizingData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeCodeTab, setActiveCodeTab] = useState('urdf');
  const [copied, setCopied] = useState(false);

  // 3D Canvas rotation state
  const [rotation, setRotation] = useState({ x: 0.55, y: -0.65 });
  const isDraggingRef = useRef(false);
  const lastMouseRef = useRef({ x: 0, y: 0 });
  const canvasRef = useRef(null);

  // Quick suggestions
  const suggestions = [
    { label: '10kg / 2 hrs (Baseline)', p: 10, r: 2, prompt: 'Build compact delivery SAM carrying 10kg for 2 hours' },
    { label: '35kg / 5.5 hrs (Standard)', p: 35, r: 5.5, prompt: 'Build SAM robot with 35kg payload and 5.5 hours runtime' },
    { label: '50kg / 6 hrs (Industrial)', p: 50, r: 6, prompt: 'Industrial heavy courier carrying 50kg for 6 hours' },
    { label: '80kg / 4 hrs (Double Alpha)', p: 80, r: 4, prompt: 'High capacity AGV carrying 80kg payload for 4 hours' },
    { label: '15kg / 10 hrs (Endurance)', p: 15, r: 10, prompt: 'Ultra-endurance scout robot with 15kg payload and 10 hours runtime' },
  ];

  // Fetch sizing from backend
  const computeSizing = async (p = payload, r = runtime, promptStr = null) => {
    setLoading(true);
    try {
      const body = {
        payload_kg: p,
        runtime_hrs: r,
        scale_height_with_payload: scaleHeightWithPayload
      };
      if (promptStr) {
        body.prompt = promptStr;
      }
      const res = await fetch('http://localhost:8000/api/v1/build-sam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('Failed to compute');
      const data = await res.json();
      setSizingData(data);
      if (data.input_requirements?.payload_kg) {
        setPayload(data.input_requirements.payload_kg);
      }
      if (data.input_requirements?.runtime_hrs) {
        setRuntime(data.input_requirements.runtime_hrs);
      }
    } catch (err) {
      console.warn('Backend sizing offline, fallback to client mathematical model:', err);
      // Client-side math fallback
      const alpha = Math.cbrt(p / BASELINE.payload);
      const deltaE = Math.max(0, r - BASELINE.runtime);
      const battMul = 1.0 + 0.15 * deltaE;
      const L = BASELINE.length * alpha;
      const W = BASELINE.width * alpha;
      const H = scaleHeightWithPayload ? BASELINE.height * alpha * battMul : BASELINE.height * battMul;
      const mass = BASELINE.mass * (alpha ** 3) + p;
      const Ixx = (1 / 12) * mass * (W * W + H * H);
      const Iyy = (1 / 12) * mass * (L * L + H * H);
      const Izz = (1 / 12) * mass * (L * L + W * W);

      setSizingData({
        status: 'success',
        input_requirements: { payload_kg: p, runtime_hrs: r, raw_prompt: promptStr },
        scaled_dimensions: {
          length_m: parseFloat(L.toFixed(4)),
          width_m: parseFloat(W.toFixed(4)),
          height_m: parseFloat(H.toFixed(4)),
          volume_m3: parseFloat((L * W * H).toFixed(6))
        },
        scale_factors: {
          alpha: parseFloat(alpha.toFixed(4)),
          alpha_cubed: parseFloat((alpha ** 3).toFixed(4)),
          delta_energy_runtime_hrs: parseFloat(deltaE.toFixed(2)),
          battery_height_multiplier: parseFloat(battMul.toFixed(3))
        },
        urdf_bounding: {
          box_size: [parseFloat(L.toFixed(4)), parseFloat(W.toFixed(4)), parseFloat(H.toFixed(4))],
          origin_xyz: [0, 0, parseFloat((H / 2).toFixed(4))],
          estimated_total_mass_kg: parseFloat(mass.toFixed(2)),
          inertia_tensor: {
            ixx: parseFloat(Ixx.toFixed(5)),
            iyy: parseFloat(Iyy.toFixed(5)),
            izz: parseFloat(Izz.toFixed(5)),
            ixy: 0, ixz: 0, iyz: 0
          },
          urdf_xml_snippet: `<!-- Generated Dreambot SAM URDF Link -->
<link name="base_link">
  <inertial>
    <origin xyz="0 0 ${parseFloat((H / 2).toFixed(4))}" rpy="0 0 0"/>
    <mass value="${parseFloat(mass.toFixed(2))}"/>
    <inertia ixx="${parseFloat(Ixx.toFixed(5))}" ixy="0.0" ixz="0.0" iyy="${parseFloat(Iyy.toFixed(5))}" iyz="0.0" izz="${parseFloat(Izz.toFixed(5))}"/>
  </inertial>
  <visual>
    <origin xyz="0 0 ${parseFloat((H / 2).toFixed(4))}" rpy="0 0 0"/>
    <geometry>
      <box size="${parseFloat(L.toFixed(4))} ${parseFloat(W.toFixed(4))} ${parseFloat(H.toFixed(4))}"/>
    </geometry>
    <material name="dreambot_cyan">
      <color rgba="0.15 0.58 0.95 0.85"/>
    </material>
  </visual>
  <collision>
    <origin xyz="0 0 ${parseFloat((H / 2).toFixed(4))}" rpy="0 0 0"/>
    <geometry>
      <box size="${parseFloat(L.toFixed(4))} ${parseFloat(W.toFixed(4))} ${parseFloat(H.toFixed(4))}"/>
    </geometry>
  </collision>
</link>`
        }
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    computeSizing(payload, runtime);
  }, [scaleHeightWithPayload]);

  const handlePromptSubmit = (e) => {
    e?.preventDefault();
    if (!prompt.trim()) return;
    computeSizing(payload, runtime, prompt);
  };

  // Canvas 3D rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    const L = sizingData?.scaled_dimensions?.length_m || 0.6;
    const W = sizingData?.scaled_dimensions?.width_m || 0.45;
    const H = sizingData?.scaled_dimensions?.height_m || 0.35;

    // Projection helpers
    const cx = width / 2;
    const cy = height / 2 + 30;
    const scale = 220;

    const rotX = rotation.x;
    const rotY = rotation.y;

    const project = (x, y, z) => {
      // Rotate around Y
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;

      // Rotate around X
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;

      return {
        x: cx + x1 * scale,
        y: cy - y2 * scale,
        z: z2
      };
    };

    // Render loop
    ctx.clearRect(0, 0, width, height);

    // Ground Plane Grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      const p1 = project(i * 0.2, 0, -0.8);
      const p2 = project(i * 0.2, 0, 0.8);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const q1 = project(-0.8, 0, i * 0.2);
      const q2 = project(0.8, 0, i * 0.2);
      ctx.beginPath();
      ctx.moveTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.stroke();
    }

    // Box Vertices (centered on X/Z, resting on Y=0)
    const hl = L / 2;
    const hw = W / 2;
    const vertices = [
      project(-hl, 0, -hw), // 0: bottom-back-left
      project(hl, 0, -hw),  // 1: bottom-back-right
      project(hl, 0, hw),   // 2: bottom-front-right
      project(-hl, 0, hw),  // 3: bottom-front-left
      project(-hl, H, -hw), // 4: top-back-left
      project(hl, H, -hw),  // 5: top-back-right
      project(hl, H, hw),   // 6: top-front-right
      project(-hl, H, hw)   // 7: top-front-left
    ];

    const faces = [
      [0, 1, 2, 3], // bottom
      [4, 5, 6, 7], // top
      [0, 1, 5, 4], // back
      [2, 3, 7, 6], // front
      [0, 3, 7, 4], // left
      [1, 2, 6, 5]  // right
    ];

    // Shading faces
    faces.forEach((f, idx) => {
      ctx.fillStyle = idx === 1 ? 'rgba(59, 130, 246, 0.35)' : 'rgba(59, 130, 246, 0.18)';
      ctx.beginPath();
      ctx.moveTo(vertices[f[0]].x, vertices[f[0]].y);
      for (let j = 1; j < f.length; j++) {
        ctx.lineTo(vertices[f[j]].x, vertices[f[j]].y);
      }
      ctx.closePath();
      ctx.fill();
    });

    // Box Edges
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    edges.forEach(([u, v]) => {
      ctx.beginPath();
      ctx.moveTo(vertices[u].x, vertices[u].y);
      ctx.lineTo(vertices[v].x, vertices[v].y);
      ctx.stroke();
    });

    // Center of Mass sphere
    const com = project(0, H / 2, 0);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(com.x, com.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // COM Label
    ctx.fillStyle = '#0f172a';
    ctx.font = '11px Inter, sans-serif';
    ctx.fillText('CoM (Z=H/2)', com.x + 8, com.y + 4);

    // Dimension labels
    ctx.fillStyle = '#3b82f6';
    ctx.font = 'bold 12px Inter, sans-serif';
    const topCenter = project(0, H, 0);
    ctx.fillText(`${(L * 1000).toFixed(0)}mm × ${(W * 1000).toFixed(0)}mm × ${(H * 1000).toFixed(0)}mm`, topCenter.x - 70, topCenter.y - 12);

  }, [sizingData, rotation]);

  // Drag handlers for 3D orbit
  const handleMouseDown = (e) => {
    isDraggingRef.current = true;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = (e) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastMouseRef.current.x;
    const dy = e.clientY - lastMouseRef.current.y;
    setRotation(prev => ({
      x: Math.max(0.1, Math.min(1.4, prev.x + dy * 0.008)),
      y: prev.y + dx * 0.008
    }));
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const copyCode = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadUrdf = () => {
    const xml = sizingData?.urdf_bounding?.urdf_xml_snippet || '';
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sam_${payload}kg_${runtime}hrs.urdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* HEADER SECTION */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ background: '#eff6ff', color: '#2563eb', padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600 }}>
              DREAMBOT AUTONOMOUS MOBILE SIZING ENGINE
            </span>
            <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem' }}>
              Volumetric Scaling v1.0
            </span>
          </div>
          <h2 style={{ margin: '8px 0 4px', fontSize: '1.5rem', fontWeight: 700 }}>SAM Robot Sizer & URDF Synthesizer</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Dynamically size Dreambot chassis dimensions, moments of inertia, and production URDF envelopes from operational requirements.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            className="secondary-btn" 
            onClick={() => setRotation({ x: 0.55, y: -0.65 })}
            style={{ padding: '8px 14px', fontSize: '0.85rem' }}
          >
            Reset 3D View
          </button>
          <button 
            className="primary-btn" 
            onClick={downloadUrdf}
            style={{ padding: '8px 14px', fontSize: '0.85rem' }}
          >
            Download .URDF
          </button>
        </div>
      </div>

      {/* NATURAL LANGUAGE PROMPT CARD */}
      <div style={{ background: 'white', borderRadius: '10px', padding: '18px 20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Natural Language Synthesis (LLM / Heuristic Regex Engine)
        </div>
        <form onSubmit={handlePromptSubmit} style={{ display: 'flex', gap: '10px' }}>
          <input 
            type="text" 
            value={prompt} 
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Build SAM robot carrying 40kg for 6 hours..."
            style={{ 
              flex: 1, 
              padding: '10px 14px', 
              borderRadius: '6px', 
              border: '1px solid var(--border-color)', 
              fontSize: '0.95rem',
              outline: 'none'
            }}
          />
          <button type="submit" className="primary-btn" disabled={loading} style={{ padding: '10px 20px', whiteSpace: 'nowrap' }}>
            {loading ? 'Synthesizing...' : 'Synthesize & Size'}
          </button>
        </form>
        
        {/* Quick Chips */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Presets:</span>
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setPrompt(s.prompt);
                setPayload(s.p);
                setRuntime(s.r);
                computeSizing(s.p, s.r, s.prompt);
              }}
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '4px 12px',
                fontSize: '0.8rem',
                cursor: 'pointer',
                color: '#334155',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => e.target.style.borderColor = '#94a3b8'}
              onMouseLeave={(e) => e.target.style.borderColor = '#e2e8f0'}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* TWO-COLUMN WORKBENCH */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        
        {/* LEFT COLUMN: CONTROLS & METRICS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          {/* Controls Card */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1.05rem', fontWeight: 600 }}>Operational Parameters</h3>
            
            {/* Payload Slider */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 500 }}>Target Carrying Payload (M)</label>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#2563eb' }}>{payload} kg</span>
              </div>
              <input 
                type="range" 
                min="5" 
                max="150" 
                step="1" 
                value={payload}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setPayload(val);
                  computeSizing(val, runtime);
                }}
                style={{ width: '100%', accentColor: '#2563eb' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <span>5 kg (Light)</span>
                <span>Baseline: 10 kg</span>
                <span>150 kg (Heavy Duty)</span>
              </div>
            </div>

            {/* Runtime Slider */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 500 }}>Mission Battery Runtime (E)</label>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#2563eb' }}>{runtime} hrs</span>
              </div>
              <input 
                type="range" 
                min="1" 
                max="16" 
                step="0.5" 
                value={runtime}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setRuntime(val);
                  computeSizing(payload, val);
                }}
                style={{ width: '100%', accentColor: '#2563eb' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <span>1 hr (Shift)</span>
                <span>Baseline: 2 hrs</span>
                <span>16 hrs (Continuous)</span>
              </div>
            </div>

            {/* Checkbox Coupled Height */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', cursor: 'pointer', marginTop: '10px' }}>
              <input 
                type="checkbox" 
                checked={scaleHeightWithPayload} 
                onChange={(e) => setScaleHeightWithPayload(e.target.checked)}
              />
              <span>Scale height coupled with volumetric payload factor (α)</span>
            </label>
          </div>

          {/* Sizing Metrics Output */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1.05rem', fontWeight: 600 }}>Computed Dimensions & Scale Factors</h3>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '16px' }}>
              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>LENGTH (L)</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '4px 0' }}>
                  {sizingData?.scaled_dimensions?.length_m ? `${(sizingData.scaled_dimensions.length_m * 1000).toFixed(0)} mm` : '—'}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>
                  {sizingData?.scaled_dimensions?.length_m ? `${sizingData.scaled_dimensions.length_m} m` : ''}
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>WIDTH (W)</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '4px 0' }}>
                  {sizingData?.scaled_dimensions?.width_m ? `${(sizingData.scaled_dimensions.width_m * 1000).toFixed(0)} mm` : '—'}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>
                  {sizingData?.scaled_dimensions?.width_m ? `${sizingData.scaled_dimensions.width_m} m` : ''}
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>HEIGHT (H)</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '4px 0' }}>
                  {sizingData?.scaled_dimensions?.height_m ? `${(sizingData.scaled_dimensions.height_m * 1000).toFixed(0)} mm` : '—'}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>
                  {sizingData?.scaled_dimensions?.height_m ? `${sizingData.scaled_dimensions.height_m} m` : ''}
                </div>
              </div>
            </div>

            {/* Scaling Law Formula Box */}
            <div style={{ background: '#eff6ff', borderRadius: '8px', padding: '12px 16px', border: '1px solid #bfdbfe', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600, color: '#1e40af' }}>Volumetric Exponent (α):</span>
                <span style={{ fontWeight: 700, color: '#1d4ed8' }}>{sizingData?.scale_factors?.alpha || '1.0'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600, color: '#1e40af' }}>Total Mass Estimate:</span>
                <span style={{ fontWeight: 700, color: '#1d4ed8' }}>{sizingData?.urdf_bounding?.estimated_total_mass_kg || '—'} kg</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600, color: '#1e40af' }}>Enclosed Chassis Volume:</span>
                <span style={{ fontWeight: 700, color: '#1d4ed8' }}>{sizingData?.scaled_dimensions?.volume_m3 || '—'} m³</span>
              </div>
            </div>

            {/* Inertia Matrix */}
            <div style={{ marginTop: '16px' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                ANALYTICAL INERTIA TENSOR (kg·m²)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', textAlign: 'center', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                <div style={{ background: '#f1f5f9', padding: '6px', borderRadius: '4px' }}>Ixx: {sizingData?.urdf_bounding?.inertia_tensor?.ixx || 0}</div>
                <div style={{ background: '#f1f5f9', padding: '6px', borderRadius: '4px' }}>Iyy: {sizingData?.urdf_bounding?.inertia_tensor?.iyy || 0}</div>
                <div style={{ background: '#f1f5f9', padding: '6px', borderRadius: '4px' }}>Izz: {sizingData?.urdf_bounding?.inertia_tensor?.izz || 0}</div>
              </div>
            </div>

          </div>
        </div>

        {/* RIGHT COLUMN: 3D CANVAS & URDF PREVIEW */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          {/* 3D Visualizer Canvas */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>Interactive 3D Bounding Envelope</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Drag mouse to orbit view</span>
            </div>
            
            <div 
              style={{ 
                position: 'relative', 
                background: '#f8fafc', 
                borderRadius: '8px', 
                border: '1px solid #e2e8f0', 
                overflow: 'hidden',
                cursor: 'grab' 
              }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              <canvas 
                ref={canvasRef} 
                width={500} 
                height={320} 
                style={{ width: '100%', height: '320px', display: 'block' }}
              />
              <div style={{ position: 'absolute', bottom: '10px', left: '12px', fontSize: '0.75rem', color: '#64748b', background: 'rgba(255,255,255,0.85)', padding: '2px 8px', borderRadius: '4px' }}>
                Dreambot SAM Footprint & Envelope
              </div>
            </div>
          </div>

          {/* URDF Code Inspector */}
          <div style={{ background: 'white', borderRadius: '10px', padding: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button 
                  onClick={() => setActiveCodeTab('urdf')} 
                  style={{ 
                    padding: '6px 12px', 
                    borderRadius: '4px', 
                    border: 'none', 
                    background: activeCodeTab === 'urdf' ? '#2563eb' : '#f1f5f9',
                    color: activeCodeTab === 'urdf' ? 'white' : '#475569',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  URDF XML
                </button>
                <button 
                  onClick={() => setActiveCodeTab('json')} 
                  style={{ 
                    padding: '6px 12px', 
                    borderRadius: '4px', 
                    border: 'none', 
                    background: activeCodeTab === 'json' ? '#2563eb' : '#f1f5f9',
                    color: activeCodeTab === 'json' ? 'white' : '#475569',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  URDF JSON
                </button>
              </div>

              <button 
                onClick={() => copyCode(activeCodeTab === 'urdf' ? (sizingData?.urdf_bounding?.urdf_xml_snippet || '') : JSON.stringify(sizingData?.urdf_bounding || {}, null, 2))}
                style={{
                  background: copied ? '#22c55e' : '#f1f5f9',
                  color: copied ? 'white' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '4px',
                  padding: '4px 10px',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  fontWeight: 500
                }}
              >
                {copied ? 'Copied!' : 'Copy to Clipboard'}
              </button>
            </div>

            <pre style={{ 
              margin: 0, 
              background: '#0f172a', 
              color: '#38bdf8', 
              padding: '14px', 
              borderRadius: '6px', 
              fontSize: '0.75rem', 
              fontFamily: 'monospace', 
              overflowX: 'auto',
              maxHeight: '180px',
              whiteSpace: 'pre-wrap'
            }}>
              {activeCodeTab === 'urdf' 
                ? (sizingData?.urdf_bounding?.urdf_xml_snippet || 'Loading URDF XML...')
                : JSON.stringify(sizingData?.urdf_bounding || {}, null, 2)
              }
            </pre>
          </div>

        </div>

      </div>

    </div>
  );
}

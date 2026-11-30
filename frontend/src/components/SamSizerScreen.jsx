import React, { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../api';

const presets = [
  { label: '10 kg / 2 h (baseline)', payload: 10, runtime: 2 },
  { label: '35 kg / 5.5 h', payload: 35, runtime: 5.5 },
  { label: '50 kg / 6 h', payload: 50, runtime: 6 },
  { label: '80 kg / 4 h', payload: 80, runtime: 4 },
  { label: '15 kg / 10 h', payload: 15, runtime: 10 },
];
const defaultView = { x: 0.55, y: -0.65 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function drawEnvelope(canvas, dims, view) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const { length, depth, tall } = dims;
  const extent = Math.max(length, depth, tall, 0.4);
  const scale = Math.min(width, height) * 0.32 / extent;
  const project = (x, y, z) => {
    const x1 = x * Math.cos(view.y) + z * Math.sin(view.y);
    const z1 = -x * Math.sin(view.y) + z * Math.cos(view.y);
    return { x: width / 2 + x1 * scale, y: height * 0.62 - (y * Math.cos(view.x) - z1 * Math.sin(view.x)) * scale };
  };
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  const reach = extent * 1.4;
  for (let i = -4; i <= 4; i += 1) {
    const offset = (i / 4) * reach;
    [[project(offset, 0, -reach), project(offset, 0, reach)], [project(-reach, 0, offset), project(reach, 0, offset)]]
      .forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
  }
  const hl = length / 2;
  const hw = depth / 2;
  const v = [
    project(-hl, 0, -hw), project(hl, 0, -hw), project(hl, 0, hw), project(-hl, 0, hw),
    project(-hl, tall, -hw), project(hl, tall, -hw), project(hl, tall, hw), project(-hl, tall, hw),
  ];
  const faces = [[0, 1, 2, 3], [0, 1, 5, 4], [2, 3, 7, 6], [0, 3, 7, 4], [1, 2, 6, 5], [4, 5, 6, 7]];
  faces.forEach((face, index) => {
    ctx.fillStyle = index === 5 ? 'rgba(37, 99, 235, 0.35)' : 'rgba(37, 99, 235, 0.16)';
    ctx.beginPath();
    face.forEach((i, n) => (n ? ctx.lineTo(v[i].x, v[i].y) : ctx.moveTo(v[i].x, v[i].y)));
    ctx.closePath();
    ctx.fill();
  });
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => {
    ctx.beginPath(); ctx.moveTo(v[a].x, v[a].y); ctx.lineTo(v[b].x, v[b].y); ctx.stroke();
  });
  const com = project(0, tall / 2, 0);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.arc(com.x, com.y, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = '12px sans-serif';
  ctx.fillText('Centre of mass (H/2)', com.x + 10, com.y + 4);
}

export default function SamSizerScreen() {
  const [payload, setPayload] = useState('35');
  const [runtime, setRuntime] = useState('5.5');
  const [coupleHeight, setCoupleHeight] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeTab, setCodeTab] = useState('urdf');
  const [view, setView] = useState(defaultView);
  const canvasRef = useRef(null);
  const drag = useRef(null);
  const latest = useRef(0);

  const compute = useCallback(async body => {
    const id = ++latest.current;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const data = await request('/api/v1/build-sam', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (id !== latest.current) return;
      setResult(data);
      setPayload(String(data.input_requirements.payload_kg));
      setRuntime(String(data.input_requirements.runtime_hrs));
      if (data.parsed_from_prompt) setNote(`Prompt understood: ${data.input_requirements.payload_kg} kg for ${data.input_requirements.runtime_hrs} h.`);
    } catch (e) {
      if (id === latest.current) setError(e.message);
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    request('/api/v1/build-sam', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload_kg: 35, runtime_hrs: 5.5, scale_height_with_payload: false }),
    }).then(data => { if (active && latest.current === 0) setResult(data); })
      .catch(e => { if (active && latest.current === 0) setError(e.message); });
    return () => { active = false; };
  }, []);

  const dims = result?.scaled_dimensions;
  useEffect(() => {
    if (canvasRef.current && dims) drawEnvelope(canvasRef.current, { length: dims.length_m, depth: dims.width_m, tall: dims.height_m }, view);
  }, [dims, view]);

  const submitValues = event => {
    event.preventDefault();
    const p = Number(payload);
    const r = Number(runtime);
    if (payload.trim() === '' || runtime.trim() === '' || !Number.isFinite(p) || !Number.isFinite(r)) {
      setError('Enter numeric payload and runtime values.');
      return;
    }
    compute({ payload_kg: p, runtime_hrs: r, scale_height_with_payload: coupleHeight });
  };
  const submitPrompt = event => {
    event.preventDefault();
    if (!prompt.trim()) { setError('Describe the robot first, for example "carry 35 kg for 5 hours".'); return; }
    compute({ prompt, scale_height_with_payload: coupleHeight });
  };
  const toggleCoupling = checked => {
    setCoupleHeight(checked);
    if (result) compute({ payload_kg: result.input_requirements.payload_kg, runtime_hrs: result.input_requirements.runtime_hrs, scale_height_with_payload: checked });
  };

  const urdf = result?.urdf_bounding;
  const codeText = !urdf ? '' : codeTab === 'urdf' ? urdf.urdf_xml_snippet : JSON.stringify(urdf, null, 2);
  const [copyState, setCopyState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(codeText); setCopyState('Copied'); } catch { setCopyState('Copy blocked by browser'); }
    setTimeout(() => setCopyState(''), 2000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([urdf.urdf_xml_snippet], { type: 'application/xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sam_${result.input_requirements.payload_kg}kg_${result.input_requirements.runtime_hrs}h.urdf`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const orbitKey = event => {
    const step = 0.1;
    const moves = { ArrowLeft: [0, -step], ArrowRight: [0, step], ArrowUp: [-step, 0], ArrowDown: [step, 0] };
    if (!moves[event.key]) return;
    event.preventDefault();
    setView(old => ({ x: clamp(old.x + moves[event.key][0], 0.1, 1.4), y: old.y + moves[event.key][1] }));
  };

  return (
    <div className="sizer">
      <div className="page-header"><div><h1>SAM Robot Sizer</h1>
        <p>Scale the baseline SAM chassis for a required payload and runtime, then export a URDF link with mass and inertia.</p></div></div>
      {error && <div className="alert error" role="alert">{error}</div>}
      {note && <div className="alert success" role="status">{note}</div>}
      <div className="sizer-grid">
        <section className="sizer-card">
          <h3>Requirements</h3>
          <form onSubmit={submitValues} className="sizer-form" noValidate>
            <label>Payload (kg)<input type="number" step="any" min="0.1" max="2000" value={payload} onChange={e => setPayload(e.target.value)} /></label>
            <label>Runtime (hours)<input type="number" step="any" min="0" max="72" value={runtime} onChange={e => setRuntime(e.target.value)} /></label>
            <label className="inline"><input type="checkbox" checked={coupleHeight} onChange={e => toggleCoupling(e.target.checked)} /> Scale height with payload</label>
            <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Calculating...' : 'Calculate size'}</button>
          </form>
          <div className="sizer-presets" role="group" aria-label="Example requirements">
            {presets.map(p => (
              <button type="button" key={p.label} className="secondary-btn" disabled={busy}
                onClick={() => compute({ payload_kg: p.payload, runtime_hrs: p.runtime, scale_height_with_payload: coupleHeight })}>{p.label}</button>
            ))}
          </div>
          <form onSubmit={submitPrompt} className="sizer-form">
            <label>Or describe it in words
              <textarea rows={2} maxLength={1000} value={prompt} placeholder="e.g. carry 35 kg for 5 hours" onChange={e => setPrompt(e.target.value)} /></label>
            <button type="submit" className="secondary-btn" disabled={busy}>Read prompt and calculate</button>
          </form>
        </section>
        <section className="sizer-card">
          <h3>Computed dimensions</h3>
          {!result ? <p>{busy ? 'Calculating...' : 'No result yet.'}</p> : (
            <dl className="sizer-metrics">
              <div><dt>Length</dt><dd>{(dims.length_m * 1000).toFixed(0)} mm</dd></div>
              <div><dt>Width</dt><dd>{(dims.width_m * 1000).toFixed(0)} mm</dd></div>
              <div><dt>Height</dt><dd>{(dims.height_m * 1000).toFixed(0)} mm</dd></div>
              <div><dt>Volume</dt><dd>{dims.volume_m3} m³</dd></div>
              <div><dt>Scale factor α</dt><dd>{result.scale_factors.alpha}</dd></div>
              <div><dt>Battery height multiplier</dt><dd>{result.scale_factors.battery_height_multiplier}</dd></div>
              <div><dt>Estimated mass</dt><dd>{urdf.estimated_total_mass_kg} kg</dd></div>
              <div><dt>Inertia Ixx / Iyy / Izz</dt><dd>{urdf.inertia_tensor.ixx} / {urdf.inertia_tensor.iyy} / {urdf.inertia_tensor.izz}</dd></div>
            </dl>
          )}
        </section>
      </div>
      <section className="sizer-card">
        <div className="sizer-row"><h3>3D bounding envelope</h3>
          <button type="button" className="secondary-btn" onClick={() => setView(defaultView)}>Reset view</button></div>
        <canvas ref={canvasRef} width={720} height={420} tabIndex={0} className="sizer-canvas"
          aria-label="Rotatable 3D bounding envelope. Drag or use arrow keys to rotate."
          onKeyDown={orbitKey}
          onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => {
            if (!drag.current) return;
            const dx = e.clientX - drag.current.x;
            const dy = e.clientY - drag.current.y;
            drag.current = { x: e.clientX, y: e.clientY };
            setView(old => ({ x: clamp(old.x + dy * 0.008, 0.1, 1.4), y: old.y + dx * 0.008 }));
          }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
        <p className="sizer-hint">Drag to rotate, or focus the view and use the arrow keys. The envelope is a simple box, not a detailed CAD model.</p>
      </section>
      {urdf && (
        <section className="sizer-card">
          <div className="sizer-row">
            <div role="tablist" aria-label="Export format" className="sizer-tabs">
              <button role="tab" aria-selected={codeTab === 'urdf'} onClick={() => setCodeTab('urdf')}>URDF</button>
              <button role="tab" aria-selected={codeTab === 'json'} onClick={() => setCodeTab('json')}>JSON</button>
            </div>
            <div className="sizer-actions">
              <button type="button" className="secondary-btn" onClick={copy}>Copy</button>
              <button type="button" className="primary-btn" onClick={download}>Download URDF</button>
            </div>
          </div>
          {copyState && <p role="status">{copyState}</p>}
          <pre className="sizer-code" aria-label="Generated export">{codeText}</pre>
        </section>
      )}
    </div>
  );
}

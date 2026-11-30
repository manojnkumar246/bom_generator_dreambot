/**
 * Dreambot SAM Builder - Interactive Frontend Logic & 3D Canvas Visualizer
 */

const BASELINE = {
  length: 0.5,
  width: 0.4,
  height: 0.3,
  payload: 10.0,
  runtime: 2.0
};

let state = {
  payload: 25.0,
  runtime: 4.5,
  scaleHeightWithPayload: false,
  apiData: null,
  viewAngleX: 0.55,
  viewAngleY: -0.65,
  isDragging: false,
  lastMouseX: 0,
  lastMouseY: 0
};

// DOM References
const promptInput = document.getElementById('prompt-input');
const btnParseBuild = document.getElementById('btn-parse-build');
const inputPayload = document.getElementById('input-payload');
const rangePayload = document.getElementById('range-payload');
const inputRuntime = document.getElementById('input-runtime');
const rangeRuntime = document.getElementById('range-runtime');
const chkVolumetricHeight = document.getElementById('chk-volumetric-height');
const btnRecompute = document.getElementById('btn-recompute');
const btnResetView = document.getElementById('btn-reset-view');

const payloadRatioPreview = document.getElementById('payload-ratio-preview');
const deltaEPreview = document.getElementById('delta-e-preview');

const valLength = document.getElementById('val-length');
const valWidth = document.getElementById('val-width');
const valHeight = document.getElementById('val-height');
const valAlpha = document.getElementById('val-alpha');
const valAlphaCubed = document.getElementById('val-alpha-cubed');
const deltaL = document.getElementById('delta-l');
const deltaW = document.getElementById('delta-w');
const deltaH = document.getElementById('delta-h');
const subHeightDesc = document.getElementById('sub-height-desc');

const overlayMass = document.getElementById('overlay-mass');
const overlayVol = document.getElementById('overlay-vol');

const codeUrdfXml = document.getElementById('code-urdf-xml');
const codeUrdfJson = document.getElementById('code-urdf-json');
const codeRawApi = document.getElementById('code-raw-api');
const btnCopyCode = document.getElementById('btn-copy-code');

const canvas = document.getElementById('robot-canvas');
const ctx = canvas.getContext('2d');

// Initialize event listeners
function init() {
  setupCanvasEvents();
  setupInputSync();
  setupTabs();
  setupSuggestions();

  // Initial build calculation
  fetchBuildSam();
  window.requestAnimationFrame(renderLoop);
}

// Input synchronization between sliders & numeric inputs
function setupInputSync() {
  rangePayload.addEventListener('input', (e) => {
    state.payload = parseFloat(e.target.value);
    inputPayload.value = state.payload;
    updateMetaBadges();
    debouncedFetch();
  });

  inputPayload.addEventListener('change', (e) => {
    state.payload = Math.max(1, parseFloat(e.target.value) || 10);
    rangePayload.value = state.payload;
    updateMetaBadges();
    fetchBuildSam();
  });

  rangeRuntime.addEventListener('input', (e) => {
    state.runtime = parseFloat(e.target.value);
    inputRuntime.value = state.runtime;
    updateMetaBadges();
    debouncedFetch();
  });

  inputRuntime.addEventListener('change', (e) => {
    state.runtime = Math.max(0.5, parseFloat(e.target.value) || 2);
    rangeRuntime.value = state.runtime;
    updateMetaBadges();
    fetchBuildSam();
  });

  chkVolumetricHeight.addEventListener('change', (e) => {
    state.scaleHeightWithPayload = e.target.checked;
    fetchBuildSam();
  });

  btnRecompute.addEventListener('click', () => {
    fetchBuildSam();
  });

  btnParseBuild.addEventListener('click', () => {
    const text = promptInput.value.trim();
    if (text) {
      fetchBuildSam(text);
    }
  });

  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const text = promptInput.value.trim();
      if (text) fetchBuildSam(text);
    }
  });

  btnResetView.addEventListener('click', () => {
    state.viewAngleX = 0.55;
    state.viewAngleY = -0.65;
  });

  btnCopyCode.addEventListener('click', () => {
    const activeTab = document.querySelector('.tab-content.active pre code');
    if (activeTab) {
      navigator.clipboard.writeText(activeTab.textContent).then(() => {
        const originalText = btnCopyCode.innerHTML;
        btnCopyCode.innerHTML = `<span style="color:#00e676">✓ Copied!</span>`;
        setTimeout(() => { btnCopyCode.innerHTML = originalText; }, 1800);
      });
    }
  });
}

function updateMetaBadges() {
  const ratio = (state.payload / BASELINE.payload).toFixed(1);
  payloadRatioPreview.textContent = `${ratio}× baseline`;

  const deltaE = Math.max(0, state.runtime - BASELINE.runtime).toFixed(1);
  deltaEPreview.textContent = `+${deltaE} hrs extra`;
}

function setupSuggestions() {
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const p = chip.getAttribute('data-prompt');
      promptInput.value = p;
      fetchBuildSam(p);
    });
  });
}

function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetId = btn.getAttribute('data-tab');
      document.getElementById(targetId).classList.add('active');
    });
  });
}

// Debounce helper for slider changes
let debounceTimeout = null;
function debouncedFetch() {
  clearTimeout(debounceTimeout);
  debounceTimeout = setTimeout(() => {
    fetchBuildSam();
  }, 120);
}

// Call /api/v1/build-sam
async function fetchBuildSam(promptText = null) {
  try {
    const reqBody = {
      payload_kg: promptText ? null : state.payload,
      runtime_hrs: promptText ? null : state.runtime,
      prompt: promptText,
      scale_height_with_payload: state.scaleHeightWithPayload
    };

    const res = await fetch('/api/v1/build-sam', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody)
    });

    if (!res.ok) {
      const err = await res.json();
      console.error("API Error", err);
      return;
    }

    const data = await res.json();
    state.apiData = data;

    // Sync input sliders if prompt was parsed
    if (data.input_requirements) {
      state.payload = data.input_requirements.payload_kg;
      state.runtime = data.input_requirements.runtime_hrs;
      inputPayload.value = state.payload;
      rangePayload.value = Math.min(150, state.payload);
      inputRuntime.value = state.runtime;
      rangeRuntime.value = Math.min(16, state.runtime);
      updateMetaBadges();
    }

    updateUI(data);
  } catch (error) {
    console.error("Error communicating with SAM Builder API:", error);
  }
}

// Update UI metrics & code views
function updateUI(data) {
  const dims = data.scaled_dimensions;
  const factors = data.scale_factors;
  const urdf = data.urdf_bounding;

  valLength.innerHTML = `${dims.length_m.toFixed(3)} <span class="unit">m</span>`;
  valWidth.innerHTML = `${dims.width_m.toFixed(3)} <span class="unit">m</span>`;
  valHeight.innerHTML = `${dims.height_m.toFixed(3)} <span class="unit">m</span>`;
  valAlpha.textContent = factors.alpha.toFixed(3);
  valAlphaCubed.textContent = `Vol factor: ${(factors.alpha ** 3).toFixed(2)}×`;

  const pctL = Math.round(((dims.length_m - BASELINE.length) / BASELINE.length) * 100);
  const pctW = Math.round(((dims.width_m - BASELINE.width) / BASELINE.width) * 100);
  const pctH = Math.round(((dims.height_m - BASELINE.height) / BASELINE.height) * 100);

  deltaL.textContent = `${pctL >= 0 ? '+' : ''}${pctL}%`;
  deltaW.textContent = `${pctW >= 0 ? '+' : ''}${pctW}%`;
  deltaH.textContent = `${pctH >= 0 ? '+' : ''}${pctH}%`;

  const batteryHDiff = (dims.height_m - BASELINE.height).toFixed(3);
  subHeightDesc.textContent = `Battery deck +${batteryHDiff} m`;

  overlayMass.textContent = `${urdf.estimated_total_mass_kg} kg`;
  overlayVol.textContent = `${dims.volume_m3.toFixed(4)} m³`;

  // Code snippets
  codeUrdfXml.textContent = urdf.urdf_xml_snippet;
  codeUrdfJson.textContent = JSON.stringify(urdf, null, 2);
  codeRawApi.textContent = JSON.stringify(data, null, 2);
}

// Canvas Mouse Controls
function setupCanvasEvents() {
  canvas.addEventListener('mousedown', (e) => {
    state.isDragging = true;
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
  });

  window.addEventListener('mouseup', () => {
    state.isDragging = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (!state.isDragging) return;
    const dx = e.clientX - state.lastMouseX;
    const dy = e.clientY - state.lastMouseY;

    state.viewAngleY += dx * 0.008;
    state.viewAngleX = Math.max(0.1, Math.min(1.4, state.viewAngleX + dy * 0.008));

    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
  });
}

// 3D Isometric / Perspective Projection Math
function project3D(x, y, z, cx, cy, scale) {
  // Rotate around Y axis
  const cosY = Math.cos(state.viewAngleY);
  const sinY = Math.sin(state.viewAngleY);
  const x1 = x * cosY - y * sinY;
  const y1 = x * sinY + y * cosY;

  // Rotate around X axis
  const cosX = Math.cos(state.viewAngleX);
  const sinX = Math.sin(state.viewAngleX);
  const y2 = y1 * cosX - z * sinX;
  const z2 = y1 * sinX + z * cosX;

  // Isometric / simple orthographic with perspective distance
  const px = cx + x1 * scale;
  const py = cy - z2 * scale + y2 * 0.2 * scale;
  return { x: px, y: py, depth: y2 };
}

function renderLoop() {
  renderCanvas();
  window.requestAnimationFrame(renderLoop);
}

function renderCanvas() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2 + 50;
  const scale = 240; // pixel scale per meter

  // Draw Ground Grid
  drawGroundGrid(cx, cy, scale);

  // Draw Coordinate Axes
  drawAxes(cx, cy, scale);

  // Baseline dimensions (Ghost)
  drawBox(BASELINE.length, BASELINE.width, BASELINE.height, cx, cy, scale, {
    strokeColor: 'rgba(120, 144, 156, 0.45)',
    fillColor: 'rgba(120, 144, 156, 0.04)',
    lineWidth: 1.5,
    dash: [4, 4]
  });

  // Current Scaled Robot dimensions
  let currentL = BASELINE.length;
  let currentW = BASELINE.width;
  let currentH = BASELINE.height;

  if (state.apiData && state.apiData.scaled_dimensions) {
    currentL = state.apiData.scaled_dimensions.length_m;
    currentW = state.apiData.scaled_dimensions.width_m;
    currentH = state.apiData.scaled_dimensions.height_m;
  }

  // Draw Main Scaled Chassis Box
  drawBox(currentL, currentW, currentH, cx, cy, scale, {
    strokeColor: '#00e5ff',
    fillColor: 'rgba(0, 229, 255, 0.12)',
    topFillColor: 'rgba(0, 229, 255, 0.25)',
    lineWidth: 2,
    dash: []
  });

  // If battery extension exists, draw the battery layer at the base
  const deltaE = Math.max(0, state.runtime - BASELINE.runtime);
  if (deltaE > 0) {
    const batteryExtraHeight = BASELINE.height * 0.15 * deltaE;
    drawBox(currentL * 0.96, currentW * 0.96, batteryExtraHeight, cx, cy, scale, {
      strokeColor: '#ff9100',
      fillColor: 'rgba(255, 145, 0, 0.22)',
      topFillColor: 'rgba(255, 145, 0, 0.35)',
      lineWidth: 1.5,
      dash: []
    });
  }
}

function drawGroundGrid(cx, cy, scale) {
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.setLineDash([]);

  const gridSize = 1.2;
  const step = 0.2;

  for (let x = -gridSize; x <= gridSize; x += step) {
    const p1 = project3D(x, -gridSize, 0, cx, cy, scale);
    const p2 = project3D(x, gridSize, 0, cx, cy, scale);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  for (let y = -gridSize; y <= gridSize; y += step) {
    const p1 = project3D(-gridSize, y, 0, cx, cy, scale);
    const p2 = project3D(gridSize, y, 0, cx, cy, scale);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
}

function drawAxes(cx, cy, scale) {
  const origin = project3D(0, 0, 0, cx, cy, scale);
  const axisLen = 0.35;

  // X Axis (Red / Forward)
  const xAxis = project3D(axisLen, 0, 0, cx, cy, scale);
  ctx.strokeStyle = '#ff5252';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(xAxis.x, xAxis.y);
  ctx.stroke();

  // Y Axis (Green / Left)
  const yAxis = project3D(0, axisLen, 0, cx, cy, scale);
  ctx.strokeStyle = '#69f0ae';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(yAxis.x, yAxis.y);
  ctx.stroke();

  // Z Axis (Blue / Up)
  const zAxis = project3D(0, 0, axisLen, cx, cy, scale);
  ctx.strokeStyle = '#448aff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(zAxis.x, zAxis.y);
  ctx.stroke();
}

function drawBox(l, w, h, cx, cy, scale, style) {
  const halfL = l / 2;
  const halfW = w / 2;

  // 8 vertices of box resting on z = 0 plane
  const v = [
    project3D(-halfL, -halfW, 0, cx, cy, scale), // 0: bottom back-left
    project3D(halfL, -halfW, 0, cx, cy, scale),  // 1: bottom front-left
    project3D(halfL, halfW, 0, cx, cy, scale),   // 2: bottom front-right
    project3D(-halfL, halfW, 0, cx, cy, scale),  // 3: bottom back-right
    project3D(-halfL, -halfW, h, cx, cy, scale), // 4: top back-left
    project3D(halfL, -halfW, h, cx, cy, scale),  // 5: top front-left
    project3D(halfL, halfW, h, cx, cy, scale),   // 6: top front-right
    project3D(-halfL, halfW, h, cx, cy, scale)   // 7: top back-right
  ];

  ctx.setLineDash(style.dash || []);
  ctx.strokeStyle = style.strokeColor;
  ctx.lineWidth = style.lineWidth || 1.5;

  // Draw Top Face
  if (style.topFillColor) {
    ctx.fillStyle = style.topFillColor;
    ctx.beginPath();
    ctx.moveTo(v[4].x, v[4].y);
    ctx.lineTo(v[5].x, v[5].y);
    ctx.lineTo(v[6].x, v[6].y);
    ctx.lineTo(v[7].x, v[7].y);
    ctx.closePath();
    ctx.fill();
  }

  // Draw Side Faces
  if (style.fillColor) {
    ctx.fillStyle = style.fillColor;
    // Front face
    ctx.beginPath();
    ctx.moveTo(v[1].x, v[1].y);
    ctx.lineTo(v[2].x, v[2].y);
    ctx.lineTo(v[6].x, v[6].y);
    ctx.lineTo(v[5].x, v[5].y);
    ctx.closePath();
    ctx.fill();

    // Side face
    ctx.beginPath();
    ctx.moveTo(v[2].x, v[2].y);
    ctx.lineTo(v[3].x, v[3].y);
    ctx.lineTo(v[7].x, v[7].y);
    ctx.lineTo(v[6].x, v[6].y);
    ctx.closePath();
    ctx.fill();
  }

  // Draw 12 Edges
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0], // bottom
    [4, 5], [5, 6], [6, 7], [7, 4], // top
    [0, 4], [1, 5], [2, 6], [3, 7]  // pillars
  ];

  for (let edge of edges) {
    ctx.beginPath();
    ctx.moveTo(v[edge[0]].x, v[edge[0]].y);
    ctx.lineTo(v[edge[1]].x, v[edge[1]].y);
    ctx.stroke();
  }
}

// Start application
document.addEventListener('DOMContentLoaded', init);

import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import axios from 'axios';
import ExcelJS from 'exceljs';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve('uploads');
await fs.mkdir(UPLOAD_DIR, { recursive: true });
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '2mb' }));

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'b2b_app',
  password: process.env.DB_PASSWORD || 'local_app_change_me',
  database: process.env.DB_NAME || 'b2b_procurement',
  waitForConnections: true, connectionLimit: 10, queueLimit: 0
});

// Brings databases created from the original schema up to date.
async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS vendor_parts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    vendor_id BIGINT UNSIGNED NOT NULL,
    part_number VARCHAR(120) NOT NULL,
    unit_price DECIMAL(14,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    lead_time_days INT NULL,
    moq INT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_vendor_part (vendor_id, part_number),
    INDEX idx_vendor_parts_pn (part_number),
    CONSTRAINT fk_vp_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE)`);
  const [cols] = await pool.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bom_items' AND COLUMN_NAME='selected_vendor_id'");
  if (!cols.length) {
    await pool.query('ALTER TABLE bom_items ADD COLUMN selected_vendor_id BIGINT UNSIGNED NULL, ADD INDEX idx_bom_part_number (part_number), ADD CONSTRAINT fk_bom_selected_vendor FOREIGN KEY (selected_vendor_id) REFERENCES vendors(id) ON DELETE SET NULL');
  }
}
for (let attempt = 1; ; attempt++) {
  try { await migrate(); break; }
  catch (e) { if (attempt >= 20) throw e; console.log(`Waiting for database (${e.code || e.message})`); await new Promise(r => setTimeout(r, 3000)); }
}

const stepUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['.step', '.stp'].includes(path.extname(file.originalname).toLowerCase());
    cb(ok ? null : new Error('Only .step and .stp files are accepted'), ok);
  }
});
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = path.extname(file.originalname).toLowerCase() === '.csv';
    cb(ok ? null : new Error('Only .csv files are accepted'), ok);
  }
});

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const round2 = v => (v === null ? null : Math.round(v * 100) / 100);

// Picks the cheapest quote for BOM items that have a part number but no chosen vendor.
async function autoAssignVendors(designId = null) {
  await pool.query(`
    UPDATE bom_items b
    JOIN (SELECT vp.part_number, vp.vendor_id FROM vendor_parts vp
          JOIN (SELECT part_number, MIN(unit_price) p FROM vendor_parts GROUP BY part_number) m
            ON m.part_number = vp.part_number AND m.p = vp.unit_price
          JOIN vendors v ON v.id = vp.vendor_id AND v.is_active = 1) best ON best.part_number = b.part_number
    SET b.selected_vendor_id = best.vendor_id
    WHERE b.selected_vendor_id IS NULL ${designId ? 'AND b.design_id = ?' : ''}`, designId ? [designId] : []);
}

// Loads a design's BOM with vendor pricing, quantities and cost roll-up.
async function loadBom(designId) {
  const [rows] = await pool.execute(`
    SELECT b.*, v.name AS vendor_name, vp.unit_price, vp.currency, vp.lead_time_days, vp.moq,
           (SELECT COUNT(*) FROM vendor_parts q WHERE q.part_number = b.part_number) AS quote_count
    FROM bom_items b
    LEFT JOIN vendors v ON v.id = b.selected_vendor_id
    LEFT JOIN vendor_parts vp ON vp.vendor_id = b.selected_vendor_id AND vp.part_number = b.part_number
    WHERE b.design_id = ? ORDER BY b.id`, [designId]);
  const items = rows.map(r => ({ ...r, quantity: Number(r.quantity), unit_price: num(r.unit_price), quote_count: Number(r.quote_count) }));
  const kids = new Map();
  for (const i of items) { const k = i.parent_id ? Number(i.parent_id) : 0; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(i); }
  const ordered = [];
  const walk = (parentKey, level, prefix, parentTotal) => {
    (kids.get(parentKey) || []).forEach((i, idx) => {
      i.level = level;
      i.item_no = prefix ? `${prefix}.${idx + 1}` : `${idx + 1}`;
      i.total_qty = i.quantity * parentTotal;
      i.child_count = (kids.get(Number(i.id)) || []).length;
      ordered.push(i);
      walk(Number(i.id), level + 1, i.item_no, i.total_qty);
    });
  };
  walk(0, 0, '', 1);
  const unitCost = i => {
    if (i._uc !== undefined) return i._uc;
    const children = kids.get(Number(i.id)) || [];
    if (!children.length) { i.missing_price = i.unit_price === null; i._uc = i.unit_price; return i._uc; }
    let sum = 0, missing = false;
    for (const c of children) { const uc = unitCost(c); if (uc === null || c.missing_price) missing = true; sum += (uc || 0) * c.quantity; }
    i.missing_price = missing;
    i._uc = sum;
    return sum;
  };
  for (const i of ordered) {
    i.unit_cost = round2(unitCost(i));
    i.extended_cost = i.unit_cost === null ? null : round2(i.unit_cost * i.total_qty);
  }
  ordered.forEach(i => delete i._uc);
  const leaves = ordered.filter(i => !i.child_count);
  const roots = kids.get(0) || [];
  const summary = {
    total_cost: round2(roots.reduce((s, r) => s + (r.extended_cost || 0), 0)),
    currency: leaves.find(i => i.currency)?.currency || 'INR',
    bom_lines: ordered.length,
    purchased_lines: leaves.length,
    unique_part_numbers: new Set(leaves.map(i => i.part_number).filter(Boolean)).size,
    priced_lines: leaves.filter(i => i.unit_price !== null).length,
    unpriced_lines: leaves.filter(i => i.unit_price === null).length,
    vendors_used: new Set(leaves.map(i => i.selected_vendor_id).filter(Boolean)).size,
    assemblies: ordered.filter(i => i.child_count).length,
    max_depth: ordered.reduce((m, i) => Math.max(m, i.level), 0)
  };
  return { items: ordered, summary };
}

app.get('/', (_req, res) => {
  res.json({
    service: 'b2b-procurement-api',
    endpoints: [
      'GET  /api/health',
      'GET  /api/vendors', 'POST /api/vendors', 'PUT  /api/vendors/:id', 'GET  /api/vendors/:id/parts',
      'POST /api/vendor-parts', 'POST /api/vendor-parts/import (multipart field: csvFile)',
      'GET  /api/designs', 'POST /api/designs', 'GET  /api/designs/:id',
      'POST /api/designs/:id/upload (multipart field: stepFile)',
      'GET  /api/designs/:id/bom', 'POST /api/designs/:id/bom',
      'GET  /api/bom-items/:id', 'PUT  /api/bom-items/:id/vendor',
      'GET  /api/designs/:id/export.xlsx'
    ]
  });
});

app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, service: 'b2b-procurement-api', database: 'connected' }); }
  catch (e) { res.status(503).json({ ok: false, error: 'Database unavailable', detail: e.message }); }
});

// ---------- Vendors ----------
app.get('/api/vendors', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT v.*, COUNT(vp.id) AS part_count FROM vendors v
      LEFT JOIN vendor_parts vp ON vp.vendor_id = v.id GROUP BY v.id ORDER BY v.name`);
    res.json(rows);
  } catch (e) { next(e); }
});
app.post('/api/vendors', async (req, res, next) => {
  try {
    const { name, contact_name, email, phone, whatsapp_number, category, notes } = req.body;
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Vendor name is required' });
    const [r] = await pool.execute(
      'INSERT INTO vendors (name,contact_name,email,phone,whatsapp_number,category,notes) VALUES (?,?,?,?,?,?,?)',
      [name.trim(), contact_name || null, email || null, phone || null, whatsapp_number || null, category || null, notes || null]);
    const [rows] = await pool.execute('SELECT * FROM vendors WHERE id=?', [r.insertId]); res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});
app.put('/api/vendors/:id', async (req, res, next) => {
  try {
    const { name, contact_name, email, phone, whatsapp_number, category, notes, is_active } = req.body;
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Vendor name is required' });
    const [r] = await pool.execute(
      'UPDATE vendors SET name=?,contact_name=?,email=?,phone=?,whatsapp_number=?,category=?,notes=?,is_active=? WHERE id=?',
      [name.trim(), contact_name || null, email || null, phone || null, whatsapp_number || null, category || null, notes || null, is_active === false ? 0 : 1, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Vendor not found' });
    const [rows] = await pool.execute('SELECT * FROM vendors WHERE id=?', [req.params.id]); res.json(rows[0]);
  } catch (e) { next(e); }
});
app.get('/api/vendors/:id/parts', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT vp.*, (SELECT b.name FROM bom_items b WHERE b.part_number = vp.part_number LIMIT 1) AS part_name
      FROM vendor_parts vp WHERE vp.vendor_id = ? ORDER BY vp.part_number`, [req.params.id]);
    res.json(rows);
  } catch (e) { next(e); }
});

// ---------- Vendor price lists ----------
async function upsertQuote(conn, { vendor_id, part_number, unit_price, currency, lead_time_days, moq }) {
  await conn.execute(`INSERT INTO vendor_parts (vendor_id,part_number,unit_price,currency,lead_time_days,moq) VALUES (?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE unit_price=VALUES(unit_price), currency=VALUES(currency), lead_time_days=VALUES(lead_time_days), moq=VALUES(moq)`,
    [vendor_id, part_number, unit_price, currency, lead_time_days, moq]);
}
function validateQuote(q) {
  const part_number = String(q.part_number || '').trim();
  const unit_price = Number(q.unit_price);
  if (!part_number) return 'Part number is required';
  if (!Number.isFinite(unit_price) || unit_price < 0) return 'Unit price must be a non-negative number';
  if (q.currency && !/^[A-Za-z]{3}$/.test(q.currency)) return 'Currency must be a 3-letter code';
  return null;
}
app.post('/api/vendor-parts', async (req, res, next) => {
  try {
    const err = validateQuote(req.body);
    if (err) return res.status(400).json({ error: err });
    const [v] = await pool.execute('SELECT id FROM vendors WHERE id=?', [req.body.vendor_id]);
    if (!v.length) return res.status(400).json({ error: 'Vendor not found' });
    await upsertQuote(pool, {
      vendor_id: v[0].id, part_number: String(req.body.part_number).trim(), unit_price: Number(req.body.unit_price),
      currency: (req.body.currency || 'INR').toUpperCase(), lead_time_days: num(req.body.lead_time_days), moq: num(req.body.moq)
    });
    await autoAssignVendors();
    res.status(201).json({ message: 'Quote saved' });
  } catch (e) { next(e); }
});

function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(f => f.trim())) rows.push(row);
  return rows;
}

app.post('/api/vendor-parts/import', csvUpload.single('csvFile'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'Select a CSV price list first' });
  const rows = parseCsv(req.file.buffer.toString('utf8').replace(/^\uFEFF/, ''));
  if (rows.length < 2) return res.status(400).json({ error: 'CSV has no data rows' });
  const header = rows[0].map(h => h.trim().toLowerCase());
  for (const col of ['vendor_name', 'part_number', 'unit_price']) {
    if (!header.includes(col)) return res.status(400).json({ error: `CSV is missing required column: ${col}` });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const vendorIds = new Map(); let created = 0, quotes = 0; const errors = [];
    for (let r = 1; r < rows.length && r <= 20000; r++) {
      const rec = Object.fromEntries(header.map((h, i) => [h, (rows[r][i] ?? '').trim()]));
      const err = !rec.vendor_name ? 'vendor_name is required' : validateQuote(rec);
      if (err) { errors.push(`Row ${r + 1}: ${err}`); continue; }
      const key = rec.vendor_name.toLowerCase();
      if (!vendorIds.has(key)) {
        const [found] = await conn.execute('SELECT id FROM vendors WHERE LOWER(name)=? LIMIT 1', [key]);
        if (found.length) vendorIds.set(key, found[0].id);
        else {
          const [ins] = await conn.execute('INSERT INTO vendors (name,category,contact_name,email,phone) VALUES (?,?,?,?,?)',
            [rec.vendor_name.slice(0, 160), rec.vendor_category || null, rec.contact_name || null, rec.email || null, rec.phone || null]);
          vendorIds.set(key, ins.insertId); created++;
        }
      }
      await upsertQuote(conn, {
        vendor_id: vendorIds.get(key), part_number: rec.part_number.slice(0, 120), unit_price: Number(rec.unit_price),
        currency: (rec.currency || 'INR').toUpperCase(), lead_time_days: num(rec.lead_time_days), moq: num(rec.moq)
      });
      quotes++;
    }
    await conn.commit();
    await autoAssignVendors();
    res.json({ message: `Imported ${quotes} prices from ${vendorIds.size} vendors (${created} new vendors).`, quotes, vendors: vendorIds.size, created_vendors: created, errors: errors.slice(0, 20) });
  } catch (e) { await conn.rollback(); next(e); }
  finally { conn.release(); }
});

// ---------- Designs ----------
app.get('/api/designs', async (_req, res, next) => {
  try { const [rows] = await pool.query('SELECT id,name,version,description,original_filename,file_status,analysis_status,created_at FROM machine_designs ORDER BY created_at DESC'); res.json(rows); } catch (e) { next(e); }
});
app.post('/api/designs', async (req, res, next) => {
  try {
    const { name, version = 'v1', description = '' } = req.body;
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Design name is required' });
    const [r] = await pool.execute('INSERT INTO machine_designs (name,version,description) VALUES (?,?,?)', [name.trim(), String(version).trim() || 'v1', description || null]);
    const [rows] = await pool.execute('SELECT * FROM machine_designs WHERE id=?', [r.insertId]); res.status(201).json(rows[0]);
  } catch (e) { if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A design with this name and version already exists' }); next(e); }
});

async function insertTree(conn, designId, parentId, node, depth) {
  if (depth > 50) return 0;
  const [r] = await conn.execute(
    'INSERT INTO bom_items (design_id,parent_id,part_number,name,item_type,quantity,material,source_label) VALUES (?,?,?,?,?,?,?,?)',
    [designId, parentId, node.part_number ? String(node.part_number).slice(0, 120) : null,
     String(node.name || node.part_number || 'Unnamed STEP product').slice(0, 180),
     node.item_type === 'assembly' ? 'assembly' : 'part', Number(node.quantity) || 1,
     node.material ? String(node.material).slice(0, 120) : null, parentId ? '__STEP__' : '__STEP_ROOT__']);
  let count = 1;
  for (const c of node.children || []) count += await insertTree(conn, designId, r.insertId, c, depth + 1);
  return count;
}

app.post('/api/designs/:id/upload', stepUpload.single('stepFile'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Select a STEP file first' });
    const [designs] = await pool.execute('SELECT * FROM machine_designs WHERE id=?', [req.params.id]);
    if (!designs.length) { await fs.unlink(req.file.path); return res.status(404).json({ error: 'Design not found' }); }
    await pool.execute('UPDATE machine_designs SET original_filename=?,stored_filename=?,file_path=?,file_status=?,analysis_status=? WHERE id=?',
      [req.file.originalname, req.file.filename, req.file.path, 'uploaded', 'processing', req.params.id]);
    let analysis;
    try {
      const response = await axios.post(`${process.env.CAD_WORKER_URL || 'http://127.0.0.1:8001'}/analyze`,
        { file_path: req.file.path }, { timeout: 180000 });
      analysis = response.data;
    } catch (err) {
      analysis = { status: 'failed', message: `CAD analysis failed: ${err.response?.data?.detail || err.message}`, tree: [] };
    }
    const tree = Array.isArray(analysis.tree) ? analysis.tree : [];
    const conn = await pool.getConnection();
    let inserted = 0;
    try {
      await conn.beginTransaction();
      // Re-uploading replaces the previous CAD-generated structure.
      await conn.execute("DELETE FROM bom_items WHERE design_id=? AND parent_id IS NULL AND source_label='__STEP_ROOT__'", [req.params.id]);
      for (const root of tree) inserted += await insertTree(conn, req.params.id, null, root, 0);
      const storedAnalysis = { ...analysis, tree: undefined, bom_nodes_created: inserted };
      await conn.execute('UPDATE machine_designs SET analysis_json=?,analysis_status=? WHERE id=?',
        [JSON.stringify(storedAnalysis), analysis.status === 'ok' ? 'completed' : analysis.status === 'failed' ? 'failed' : 'partial', req.params.id]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; }
    finally { conn.release(); }
    await autoAssignVendors(req.params.id);
    const { summary } = await loadBom(req.params.id);
    res.json({ design_id: Number(req.params.id), analysis: { ...analysis, tree: undefined }, bom_nodes_created: inserted, summary,
      message: inserted ? `${analysis.message} ${summary.priced_lines} of ${summary.purchased_lines} purchased lines matched to vendor prices.` : analysis.message });
  } catch (e) { next(e); }
});

app.get('/api/designs/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM machine_designs WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Design not found' });
    let analysis = rows[0].analysis_json;
    if (typeof analysis === 'string') { try { analysis = JSON.parse(analysis); } catch {} }
    res.json({ ...rows[0], analysis });
  } catch (e) { next(e); }
});
app.get('/api/designs/:id/bom', async (req, res, next) => {
  try { res.json(await loadBom(req.params.id)); } catch (e) { next(e); }
});
app.post('/api/designs/:id/bom', async (req, res, next) => {
  try {
    const { parent_id = null, name, part_number = null, item_type = 'part', quantity = 1, length_mm = null, width_mm = null, height_mm = null, material = null } = req.body;
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Part name is required' });
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) return res.status(400).json({ error: 'Quantity must be greater than zero' });
    const [d] = await pool.execute('SELECT id FROM machine_designs WHERE id=?', [req.params.id]);
    if (!d.length) return res.status(404).json({ error: 'Design not found' });
    if (parent_id) {
      const [p] = await pool.execute('SELECT id FROM bom_items WHERE id=? AND design_id=?', [parent_id, req.params.id]);
      if (!p.length) return res.status(400).json({ error: 'Parent item must belong to this design' });
      await pool.execute("UPDATE bom_items SET item_type='assembly' WHERE id=?", [parent_id]);
    }
    const type = ['assembly', 'part', 'unknown'].includes(item_type) ? item_type : 'part';
    const [r] = await pool.execute(
      'INSERT INTO bom_items (design_id,parent_id,part_number,name,item_type,quantity,length_mm,width_mm,height_mm,material) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [req.params.id, parent_id, part_number ? String(part_number).trim() : null, String(name).trim(), type, qty, length_mm, width_mm, height_mm, material || null]);
    await autoAssignVendors(req.params.id);
    const [rows] = await pool.execute('SELECT * FROM bom_items WHERE id=?', [r.insertId]); res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// ---------- BOM item detail & sourcing ----------
app.get('/api/bom-items/:id', async (req, res, next) => {
  try {
    const [found] = await pool.execute('SELECT design_id FROM bom_items WHERE id=?', [req.params.id]);
    if (!found.length) return res.status(404).json({ error: 'BOM item not found' });
    const { items } = await loadBom(found[0].design_id);
    const byId = new Map(items.map(i => [Number(i.id), i]));
    const item = byId.get(Number(req.params.id));
    const pathUp = []; let cur = item;
    while (cur?.parent_id && pathUp.length < 60) { cur = byId.get(Number(cur.parent_id)); if (cur) pathUp.unshift({ id: cur.id, name: cur.name, part_number: cur.part_number }); }
    const children = items.filter(i => Number(i.parent_id) === Number(item.id));
    let quotes = [];
    let whereUsed = [];
    if (item.part_number) {
      [quotes] = await pool.execute(`SELECT vp.vendor_id, v.name AS vendor_name, v.contact_name, v.email, v.phone, v.category, v.is_active,
          vp.unit_price, vp.currency, vp.lead_time_days, vp.moq
        FROM vendor_parts vp JOIN vendors v ON v.id = vp.vendor_id WHERE vp.part_number = ? ORDER BY vp.unit_price`, [item.part_number]);
      [whereUsed] = await pool.execute(`SELECT d.id AS design_id, d.name AS design_name, d.version, SUM(b.quantity) AS quantity
        FROM bom_items b JOIN machine_designs d ON d.id = b.design_id WHERE b.part_number = ? GROUP BY d.id, d.name, d.version`, [item.part_number]);
    }
    res.json({ item, path: pathUp, children, quotes: quotes.map(q => ({ ...q, unit_price: Number(q.unit_price), selected: Number(q.vendor_id) === Number(item.selected_vendor_id) })), where_used: whereUsed });
  } catch (e) { next(e); }
});
app.put('/api/bom-items/:id/vendor', async (req, res, next) => {
  try {
    const vendorId = req.body.vendor_id ? Number(req.body.vendor_id) : null;
    const [items] = await pool.execute('SELECT id, part_number FROM bom_items WHERE id=?', [req.params.id]);
    if (!items.length) return res.status(404).json({ error: 'BOM item not found' });
    if (vendorId) {
      const [q] = await pool.execute('SELECT 1 FROM vendor_parts WHERE vendor_id=? AND part_number=?', [vendorId, items[0].part_number]);
      if (!q.length) return res.status(400).json({ error: 'This vendor has no price for this part number. Add a quote first.' });
    }
    await pool.execute('UPDATE bom_items SET selected_vendor_id=? WHERE id=?', [vendorId, req.params.id]);
    res.json({ message: 'Vendor updated' });
  } catch (e) { next(e); }
});

// ---------- Excel export ----------
const MONEY = '#,##0.00';
function styleHeader(ws) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2457A7' } };
  row.alignment = { vertical: 'middle', wrapText: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

app.get('/api/designs/:id/export.xlsx', async (req, res, next) => {
  try {
    const [designs] = await pool.execute('SELECT * FROM machine_designs WHERE id=?', [req.params.id]);
    if (!designs.length) return res.status(404).json({ error: 'Design not found' });
    const design = designs[0];
    let analysis = design.analysis_json;
    if (typeof analysis === 'string') { try { analysis = JSON.parse(analysis); } catch { analysis = null; } }
    const { items, summary } = await loadBom(req.params.id);
    const [vendors] = await pool.query('SELECT * FROM vendors ORDER BY name');
    const partNumbers = [...new Set(items.map(i => i.part_number).filter(Boolean))];
    const [quotes] = partNumbers.length
      ? await pool.query(`SELECT vp.*, v.name AS vendor_name FROM vendor_parts vp JOIN vendors v ON v.id = vp.vendor_id
          WHERE vp.part_number IN (?) ORDER BY vp.part_number, vp.unit_price`, [partNumbers])
      : [[]];
    const cur = summary.currency;

    const wb = new ExcelJS.Workbook();
    wb.creator = 'B2B Procurement & Assembly System';
    wb.created = new Date();

    // Summary
    const s = wb.addWorksheet('Summary');
    s.columns = [{ width: 32 }, { width: 50 }];
    s.addRow(['Design BOM & Procurement Summary']).font = { bold: true, size: 14 };
    s.addRow([]);
    [
      ['Design', design.name], ['Version', design.version], ['Description', design.description || ''],
      ['STEP file', design.original_filename || 'Not uploaded'], ['Analysis status', design.analysis_status],
      ['CAD units', analysis?.units_detected || 'Not detected'],
      ['Total BOM lines', summary.bom_lines], ['Assemblies / sub-assemblies', summary.assemblies],
      ['Hierarchy depth (levels)', summary.max_depth + 1], ['Purchased part lines', summary.purchased_lines],
      ['Unique part numbers', summary.unique_part_numbers], ['Lines with vendor price', summary.priced_lines],
      ['Lines missing vendor price', summary.unpriced_lines], ['Vendors used', summary.vendors_used],
      [`Total material cost per unit (${cur})`, summary.total_cost], ['Generated', new Date().toISOString().replace('T', ' ').slice(0, 19)]
    ].forEach(r => { const row = s.addRow(r); row.getCell(1).font = { bold: true }; });
    s.getCell(`B${s.rowCount - 1}`).numFmt = MONEY;
    if (summary.unpriced_lines) s.addRow(['Action needed', 'Some parts have no vendor price. See "Purchase List" rows marked NO PRICE.']).getCell(2).font = { color: { argb: 'FFC00000' }, bold: true };

    // Multi-level BOM with Excel outline grouping
    const m = wb.addWorksheet('Multi-Level BOM', { properties: { outlineProperties: { summaryBelow: false } } });
    m.columns = [
      { header: 'Item No', key: 'item_no', width: 11 }, { header: 'Level', key: 'level', width: 7 },
      { header: 'Part Number', key: 'part_number', width: 14 }, { header: 'Description', key: 'name', width: 46 },
      { header: 'Type', key: 'item_type', width: 11 }, { header: 'Qty per Parent', key: 'quantity', width: 10 },
      { header: 'Total Qty', key: 'total_qty', width: 10 }, { header: 'Material', key: 'material', width: 26 },
      { header: 'Vendor', key: 'vendor_name', width: 30 }, { header: 'Unit Cost', key: 'unit_cost', width: 13 },
      { header: 'Currency', key: 'currency', width: 9 }, { header: 'Extended Cost', key: 'extended_cost', width: 15 },
      { header: 'Lead Time (days)', key: 'lead_time_days', width: 11 }, { header: 'Status', key: 'status', width: 16 }
    ];
    for (const i of items) {
      const row = m.addRow({
        ...i, currency: i.currency || cur,
        vendor_name: i.child_count ? '(roll-up of children)' : (i.vendor_name || ''),
        status: i.child_count ? (i.missing_price ? 'Incomplete cost' : 'Costed') : (i.unit_price === null ? 'NO PRICE' : 'Sourced')
      });
      row.outlineLevel = Math.min(i.level, 7);
      row.getCell('name').alignment = { indent: Math.min(i.level * 2, 15) };
      row.getCell('unit_cost').numFmt = MONEY;
      row.getCell('extended_cost').numFmt = MONEY;
      if (i.child_count) { row.font = { bold: true }; row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i.level === 0 ? 'FFD9E2F3' : 'FFF2F2F2' } }; }
      if (!i.child_count && i.unit_price === null) row.getCell('status').font = { color: { argb: 'FFC00000' }, bold: true };
    }
    styleHeader(m);

    // Purchase list: leaf parts aggregated by part number
    const p = wb.addWorksheet('Purchase List');
    p.columns = [
      { header: 'Part Number', key: 'pn', width: 14 }, { header: 'Description', key: 'name', width: 38 },
      { header: 'Material', key: 'material', width: 26 }, { header: 'Total Qty per Unit', key: 'qty', width: 12 },
      { header: 'Vendor', key: 'vendor', width: 30 }, { header: 'Unit Price', key: 'price', width: 12 },
      { header: 'Currency', key: 'cur', width: 9 }, { header: 'Line Cost', key: 'cost', width: 14 },
      { header: 'Lead Time (days)', key: 'lead', width: 11 }, { header: 'MOQ', key: 'moq', width: 9 },
      { header: 'Alternative Quotes', key: 'alts', width: 11 }, { header: 'Status', key: 'status', width: 14 }
    ];
    const purchase = new Map();
    for (const i of items.filter(x => !x.child_count)) {
      const key = `${i.part_number || i.name}|${i.selected_vendor_id || ''}`;
      const e = purchase.get(key) || { pn: i.part_number, name: i.name, material: i.material, qty: 0, vendor: i.vendor_name, price: i.unit_price, cur: i.currency || cur, lead: i.lead_time_days, moq: i.moq, alts: Math.max(0, i.quote_count - (i.unit_price === null ? 0 : 1)), vendor_id: i.selected_vendor_id };
      e.qty += i.total_qty;
      purchase.set(key, e);
    }
    const purchaseRows = [...purchase.values()].sort((a, b) => String(a.pn).localeCompare(String(b.pn)));
    for (const e of purchaseRows) {
      e.cost = e.price === null ? null : round2(e.price * e.qty);
      const row = p.addRow({ ...e, status: e.price === null ? 'NO PRICE' : 'Sourced' });
      row.getCell('price').numFmt = MONEY; row.getCell('cost').numFmt = MONEY;
      if (e.price === null) row.getCell('status').font = { color: { argb: 'FFC00000' }, bold: true };
    }
    const tp = p.addRow({ name: 'TOTAL', cost: round2(purchaseRows.reduce((t, e) => t + (e.cost || 0), 0)) });
    tp.font = { bold: true }; tp.getCell('cost').numFmt = MONEY;
    styleHeader(p);

    // Purchase orders grouped by vendor
    const po = wb.addWorksheet('POs by Vendor');
    po.columns = [
      { header: 'Vendor / Part Number', key: 'pn', width: 34 }, { header: 'Description', key: 'name', width: 38 },
      { header: 'Qty', key: 'qty', width: 10 }, { header: 'Unit Price', key: 'price', width: 12 },
      { header: 'Currency', key: 'cur', width: 9 }, { header: 'Line Total', key: 'cost', width: 14 },
      { header: 'Lead Time (days)', key: 'lead', width: 11 }, { header: 'Contact', key: 'contact', width: 40 }
    ];
    const vendorById = new Map(vendors.map(v => [Number(v.id), v]));
    const byVendor = new Map();
    for (const e of purchaseRows) { const k = e.vendor_id ? Number(e.vendor_id) : 0; if (!byVendor.has(k)) byVendor.set(k, []); byVendor.get(k).push(e); }
    const vendorOrder = [...byVendor.keys()].sort((a, b) => (a === 0) - (b === 0) || String(vendorById.get(a)?.name).localeCompare(String(vendorById.get(b)?.name)));
    for (const k of vendorOrder) {
      const v = vendorById.get(k);
      const lines = byVendor.get(k);
      const head = po.addRow({ pn: v ? v.name : 'NO VENDOR ASSIGNED', contact: v ? [v.contact_name, v.email, v.phone].filter(Boolean).join(' | ') : 'Add vendor prices for these parts' });
      head.font = { bold: true, color: { argb: v ? 'FF1F3864' : 'FFC00000' } };
      head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } };
      for (const e of lines) {
        const row = po.addRow({ pn: `    ${e.pn || ''}`, name: e.name, qty: e.qty, price: e.price, cur: e.cur, cost: e.cost, lead: e.lead });
        row.getCell('price').numFmt = MONEY; row.getCell('cost').numFmt = MONEY;
      }
      const sub = po.addRow({ name: 'Vendor subtotal', cost: round2(lines.reduce((t, e) => t + (e.cost || 0), 0)), lead: lines.reduce((mx, e) => Math.max(mx, e.lead || 0), 0) || null });
      sub.font = { bold: true, italic: true }; sub.getCell('cost').numFmt = MONEY;
      po.addRow({});
    }
    styleHeader(po);

    // All quotes for comparison
    const q = wb.addWorksheet('Sourcing Options');
    q.columns = [
      { header: 'Part Number', key: 'part_number', width: 14 }, { header: 'Description', key: 'name', width: 38 },
      { header: 'Vendor', key: 'vendor_name', width: 30 }, { header: 'Unit Price', key: 'unit_price', width: 12 },
      { header: 'Currency', key: 'currency', width: 9 }, { header: 'Lead Time (days)', key: 'lead_time_days', width: 11 },
      { header: 'MOQ', key: 'moq', width: 9 }, { header: 'Selected', key: 'selected', width: 10 }, { header: 'Cheapest', key: 'cheapest', width: 10 }
    ];
    const nameByPn = new Map(items.filter(i => i.part_number).map(i => [i.part_number, i.name]));
    const selectedPairs = new Set(items.filter(i => i.selected_vendor_id).map(i => `${i.part_number}|${i.selected_vendor_id}`));
    const minByPn = new Map();
    for (const x of quotes) minByPn.set(x.part_number, Math.min(minByPn.get(x.part_number) ?? Infinity, Number(x.unit_price)));
    for (const x of quotes) {
      const sel = selectedPairs.has(`${x.part_number}|${x.vendor_id}`);
      const row = q.addRow({ ...x, unit_price: Number(x.unit_price), name: nameByPn.get(x.part_number), selected: sel ? 'YES' : '', cheapest: Number(x.unit_price) === minByPn.get(x.part_number) ? 'YES' : '' });
      row.getCell('unit_price').numFmt = MONEY;
      if (sel) row.font = { bold: true };
    }
    styleHeader(q);

    // Vendor directory
    const vd = wb.addWorksheet('Vendor Directory');
    vd.columns = [
      { header: 'Vendor', key: 'name', width: 32 }, { header: 'Category', key: 'category', width: 30 },
      { header: 'Contact', key: 'contact_name', width: 20 }, { header: 'Email', key: 'email', width: 34 },
      { header: 'Phone', key: 'phone', width: 18 }, { header: 'WhatsApp', key: 'whatsapp_number', width: 18 },
      { header: 'Parts in this BOM', key: 'parts', width: 12 }, { header: 'Order value', key: 'value', width: 14 }, { header: 'Active', key: 'active', width: 8 }
    ];
    for (const v of vendors) {
      const lines = byVendor.get(Number(v.id)) || [];
      const row = vd.addRow({ ...v, parts: lines.length, value: round2(lines.reduce((t, e) => t + (e.cost || 0), 0)), active: v.is_active ? 'Yes' : 'No' });
      row.getCell('value').numFmt = MONEY;
    }
    styleHeader(vd);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${design.name.replace(/[^a-z0-9_-]/gi, '_')}_${String(design.version).replace(/[^a-z0-9_-]/gi, '_')}_BOM.xlsx"`);
    await wb.xlsx.write(res); res.end();
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err instanceof multer.MulterError ? 400 : (err.message?.startsWith('Only ') ? 400 : 500);
  res.status(status).json({ error: err.message || 'Unexpected server error' });
});

const server = app.listen(PORT, () => console.log(`API listening on ${PORT}`));
async function shutdown() { server.close(); await pool.end(); process.exit(0); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

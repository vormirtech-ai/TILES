// Tilekhana — tile showroom server. Zero dependencies: Node 18+ only.
// Run: node server.js   (reads .env in this folder if present)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// ---------- env ----------
const ENV_FILE = path.join(__dirname, '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const PORT = Number(process.env.PORT || 5173);
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-flash-latest';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'tilekhana-admin';
const RENDERS_PER_HOUR = Number(process.env.RENDERS_PER_HOUR || 15);

// ---------- tiny JSON store ----------
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : require('./seed.js');
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
save();

const id = () => crypto.randomBytes(6).toString('hex');
const ref = (prefix) => prefix + '-' + Date.now().toString(36).slice(-4).toUpperCase() + crypto.randomBytes(1).toString('hex').toUpperCase();

// ---------- helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json' };
function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req, limit = 20e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Upload is larger than 20 MB'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Body is not valid JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// ---------- slots ----------
function slotsFor(date, type) {
  const s = db.settings;
  const d = new Date(date + 'T00:00:00');
  if (isNaN(d)) throw bad('Pick a valid date');
  if (s.weeklyOff.includes(d.getDay())) return { closed: true, slots: [] };
  const kind = s.visitTypes.find((v) => v.id === type);
  if (!kind) throw bad('Unknown visit type');
  const now = new Date();
  const slots = [];
  for (let h = s.openHour; h < s.closeHour; h++) {
    const time = String(h).padStart(2, '0') + ':00';
    const start = new Date(date + 'T' + time + ':00');
    const taken = db.bookings.filter((b) => b.date === date && b.time === time && b.type === type && b.status !== 'cancelled').length;
    slots.push({ time, left: Math.max(0, kind.capacity - taken), past: start < new Date(now.getTime() + 60 * 60e3) });
  }
  return { closed: false, slots };
}

// ---------- Gemini ----------
const renderLog = new Map(); // ip -> timestamps
function allowRender(ip) {
  const hourAgo = Date.now() - 3600e3;
  const list = (renderLog.get(ip) || []).filter((t) => t > hourAgo);
  if (list.length >= RENDERS_PER_HOUR) return false;
  list.push(Date.now()); renderLog.set(ip, list); return true;
}
// Walk any response shape and return the first base64 image it contains.
function findImage(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.output_image?.data) return { data: node.output_image.data, mime: node.output_image.mime_type || 'image/png' };
  const inline = node.inlineData || node.inline_data;
  if (inline?.data && /^image\//.test(inline.mimeType || inline.mime_type || '')) return { data: inline.data, mime: inline.mimeType || inline.mime_type };
  if (node.type === 'image' && typeof node.data === 'string' && node.data.length > 500) return { data: node.data, mime: node.mime_type || node.mimeType || 'image/png' };
  for (const v of Object.values(node)) { const hit = findImage(v); if (hit) return hit; }
  return null;
}
function findText(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (typeof node.text === 'string') out.push(node.text);
  for (const [k, v] of Object.entries(node)) if (k !== 'text') findText(v, out);
  return out;
}
// Instruction for Gemini. Images arrive in this order: room photo, (optional) same photo with the
// surface to re-tile painted magenta, tile sample.
function tilePrompt(t, surfaceKey, hasGuide) {
  const clip = (v) => String(v ?? '').slice(0, 60);
  const surface = surfaceKey === 'wall' ? 'wall' : 'floor';
  const shiny = /gloss|polish/i.test(t.finish);
  const [w, h] = String(t.size).split(/\s*x\s*/i).map(Number);
  const across = w ? Math.max(2, Math.round(3000 / Math.max(w, h || w))) : 0;
  return [
    'You are retouching a real photograph for a tile showroom. The result must look like an unedited photo of the same room after new tiles were laid.',
    hasGuide
      ? `Image 1 is the customer's room. Image 2 is the same photo with the ${surface} to be re-tiled painted solid magenta. Image 3 is the exact tile design.`
      : `Image 1 is the customer's room. Image 2 is the exact tile design.`,
    hasGuide
      ? `Return image 1 with only the magenta area, plus any part of the same ${surface} that continues behind objects, covered with the tile. Everything else must stay identical to image 1.`
      : `Return image 1 with only the ${surface} covered with the tile. Everything else must stay identical to image 1.`,
    'Do not move, remove, add or restyle anything: furniture, rugs, decor, people, walls, ceiling, doors, windows, skirting, camera angle, crop and image size all stay exactly as they are. Objects on the surface stay in front of the new tiles.',
    `Tile: ${clip(t.name)}, ${clip(t.material)}, ${clip(t.finish)} finish, ${clip(t.size)} mm per tile, laid in a ${clip(t.layout) || 'straight grid'} pattern with thin ${clip(t.grout) || 'matching'} grout lines. Copy the colour, veining and pattern from the tile image faithfully; do not invent a different design.`,
    `Lay whole tiles in the room's true perspective, following its vanishing lines, so they get smaller toward the back.${across ? ` At this size about ${across} tiles fit across 3 metres.` : ''} Grout lines stay straight and evenly spaced, and tiles are cut cleanly at the edges.`,
    `Keep the room's existing lighting exactly: same light direction, colour temperature, exposure and shadows. Furniture contact shadows and soft corner shading fall onto the new tiles. ${shiny ? 'The tiles are shiny: show soft, blurred reflections of windows, lamps and nearby furniture.' : 'The tiles are matt: no mirror reflections.'}`,
    hasGuide ? 'No magenta may remain anywhere in the result.' : '',
    'Photorealistic, natural camera noise, no text, no watermark, no border.',
  ].filter(Boolean).join(' ');
}
const ASPECTS = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '5:4', '4:5'];
async function gemini(model, parts, wantImage, aspect) {
  if (!GEMINI_KEY) throw Object.assign(new Error('Photoreal rendering is not set up yet. Add GEMINI_API_KEY to the .env file.'), { status: 503 });
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY };
  // 1) Interactions API (current docs)
  const input = parts.map((p) => (p.text ? { type: 'text', text: p.text } : { type: 'image', mime_type: p.mime, data: p.data }));
  const body = { model, input };
  if (wantImage) body.response_format = { type: 'image', image_size: '1K', ...(aspect && { aspect_ratio: aspect }) };
  let r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', headers: { ...headers, 'Api-Revision': '2026-05-20' }, body: JSON.stringify(body) });
  let json = await r.json().catch(() => ({}));
  // 2) Fallback: classic generateContent
  if (!r.ok && (r.status === 404 || r.status === 400)) {
    const gc = { contents: [{ parts: parts.map((p) => (p.text ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } })) }] };
    if (wantImage) gc.generationConfig = { responseModalities: ['TEXT', 'IMAGE'], ...(aspect && { imageConfig: { aspectRatio: aspect } }) };
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers, body: JSON.stringify(gc) });
    json = await r.json().catch(() => ({}));
  }
  if (!r.ok) {
    const msg = json?.error?.message || `Gemini returned ${r.status}`;
    console.error(`Gemini ${model} ${r.status}: ${msg}`);
    if (/free tier is not available|billing/i.test(msg)) throw Object.assign(new Error('Photoreal rendering is not available right now: the shop\'s Gemini account needs billing turned on. The live preview still works.'), { status: 503 });
    if (r.status === 429 || /quota/i.test(msg)) throw Object.assign(new Error('Too many renders right now. Try again in a minute, or use the live preview.'), { status: 503 });
    throw Object.assign(new Error('Gemini could not render this photo. Try again, or use the live preview.'), { status: 502 });
  }
  return json;
}
function splitDataUrl(u) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(u || '');
  if (!m) throw bad('Image must be a base64 data URL');
  return { mime: m[1], data: m[2] };
}

// ---------- invoices ----------
function fy(d = new Date()) { const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String(y + 1).slice(-2)}`; }
function nextInvoiceNo() {
  const f = fy();
  db.settings.invoiceCounter = db.settings.invoiceCounter || {};
  db.settings.invoiceCounter[f] = (db.settings.invoiceCounter[f] || 0) + 1;
  return `TK/${f}/${String(db.settings.invoiceCounter[f]).padStart(4, '0')}`;
}
function totals(o) {
  const sub = o.items.reduce((a, i) => a + i.qtySqft * i.rate, 0);
  const discount = Math.min(sub, Number(o.discount || 0));
  const taxable = sub - discount + Number(o.freight || 0); // delivery billed with the goods is taxed at the goods' rate
  const gst = (taxable * Number(o.gstRate ?? db.settings.gstRate)) / 100;
  const total = Math.round(taxable + gst);
  const paid = (o.payments || []).reduce((a, p) => a + Number(p.amount || 0), 0);
  return { sub, discount, taxable, gst, total, paid, due: Math.max(0, total - paid) };
}
function cleanItems(items) {
  if (!Array.isArray(items) || !items.length) throw bad('Add at least one tile');
  return items.slice(0, 50).map((i) => {
    const t = db.tiles.find((x) => x.id === i.tileId);
    if (!t) throw bad('One of the tiles is no longer in the catalogue');
    const boxes = Math.max(1, Math.ceil(Number(i.boxes) || 1));
    return { tileId: t.id, name: t.name, size: t.size, hsn: t.hsn || '6907', boxes, qtySqft: +(boxes * t.boxSqft).toFixed(2), rate: Number(i.rate ?? t.price) };
  });
}

// ---------- admin auth ----------
const sessions = new Map(); // token -> expiry
function isAdmin(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  const exp = sessions.get(t);
  return exp && exp > Date.now();
}

// ---------- routes ----------
async function api(req, res, url) {
  const p = url.pathname; const m = req.method;
  const ip = req.socket.remoteAddress;

  // public
  if (m === 'GET' && p === '/api/catalog') {
    const { shopName, phone, whatsapp, address, visitTypes, wastagePct, weeklyOff, openHour, closeHour } = db.settings;
    return send(res, 200, { tiles: db.tiles.filter((t) => t.active !== false), settings: { shopName, phone, whatsapp, address, visitTypes, wastagePct, weeklyOff, openHour, closeHour }, gemini: Boolean(GEMINI_KEY) });
  }
  if (m === 'GET' && p === '/api/slots') return send(res, 200, slotsFor(str(url.searchParams.get('date'), 10), str(url.searchParams.get('type'), 30)));
  if (m === 'POST' && p === '/api/bookings') {
    const b = await readBody(req);
    const name = str(b.name, 80), phone = str(b.phone, 20).replace(/[^\d+]/g, '');
    if (!name) throw bad('Add your name');
    if (phone.replace(/\D/g, '').length < 10) throw bad('Add a 10-digit mobile number');
    const kind = db.settings.visitTypes.find((v) => v.id === b.type);
    if (kind?.home && !str(b.address)) throw bad('Add the site address so we know where to come');
    const avail = slotsFor(str(b.date, 10), str(b.type, 30));
    const slot = avail.slots.find((s) => s.time === b.time);
    if (!slot || slot.past || slot.left < 1) throw Object.assign(new Error('That slot was just taken. Pick another time.'), { status: 409 });
    const booking = { id: id(), ref: ref('BK'), type: kind.id, date: b.date, time: b.time, name, phone, email: str(b.email, 120), address: str(b.address, 400), note: str(b.note, 600), tiles: (b.tiles || []).filter((x) => db.tiles.some((t) => t.id === x)).slice(0, 20), status: 'new', createdAt: new Date().toISOString() };
    db.bookings.push(booking); save();
    return send(res, 201, booking);
  }
  if (m === 'POST' && p === '/api/enquiries') {
    const b = await readBody(req);
    const name = str(b.name, 80), phone = str(b.phone, 20);
    if (!name || phone.replace(/\D/g, '').length < 10) throw bad('Add your name and a 10-digit mobile number');
    const order = { id: id(), ref: ref('EQ'), status: 'enquiry', customer: { name, phone, email: str(b.email, 120), address: str(b.address, 400), gstin: '' }, items: cleanItems(b.items), discount: 0, freight: 0, gstRate: db.settings.gstRate, interstate: false, payments: [], note: str(b.note, 600), createdAt: new Date().toISOString() };
    db.orders.push(order); save();
    return send(res, 201, { ref: order.ref, totals: totals(order) });
  }
  if (m === 'POST' && p === '/api/visualize') {
    if (!allowRender(ip)) throw Object.assign(new Error(`You have made ${RENDERS_PER_HOUR} renders this hour. Try again later or use the live preview.`), { status: 429 });
    const b = await readBody(req);
    const room = splitDataUrl(b.room), swatch = splitDataUrl(b.swatch);
    const t = db.tiles.find((x) => x.id === b.tileId);
    if (!t) throw bad('Pick a tile first');
    const guide = b.guide ? splitDataUrl(b.guide) : null;
    const prompt = tilePrompt(t, b.surface, Boolean(guide));
    const aspect = ASPECTS.includes(b.aspect) ? b.aspect : undefined;
    const json = await gemini(IMAGE_MODEL, [{ text: prompt }, room, ...(guide ? [guide] : []), swatch], true, aspect);
    const img = findImage(json);
    if (!img) throw Object.assign(new Error('Gemini answered without an image. Try a clearer, brighter photo of the room.'), { status: 502 });
    return send(res, 200, { image: `data:${img.mime};base64,${img.data}`, model: IMAGE_MODEL });
  }
  if (m === 'POST' && p === '/api/detect-surface') {
    const b = await readBody(req);
    const room = splitDataUrl(b.room);
    const surface = b.surface === 'wall' ? 'the largest visible wall' : 'the visible floor';
    const prompt = `Find ${surface} in this photo. Return ONLY JSON like {"corners":[[x,y],[x,y],[x,y],[x,y]]} giving a 4-corner quadrilateral that covers it, in order top-left, top-right, bottom-right, bottom-left, with x and y on a 0-1000 scale of image width and height. Corners may lie outside 0-1000 if the surface runs off the frame.`;
    const json = await gemini(TEXT_MODEL, [{ text: prompt }, room], false);
    const text = findText(json).join('\n');
    const mm = text.match(/\{[\s\S]*"corners"[\s\S]*\}/);
    let corners;
    try { corners = JSON.parse(mm[0]).corners; } catch { throw Object.assign(new Error('Could not find the surface automatically. Drag the four corners instead.'), { status: 422 }); }
    if (!Array.isArray(corners) || corners.length !== 4) throw Object.assign(new Error('Could not find the surface automatically. Drag the four corners instead.'), { status: 422 });
    return send(res, 200, { corners: corners.map(([x, y]) => [Number(x) / 1000, Number(y) / 1000]) });
  }

  // admin
  if (m === 'POST' && p === '/api/admin/login') {
    const b = await readBody(req);
    const a = Buffer.from(String(b.password || '')), e = Buffer.from(ADMIN_PASSWORD);
    if (a.length !== e.length || !crypto.timingSafeEqual(a, e)) { await new Promise((r) => setTimeout(r, 600)); throw Object.assign(new Error('That password is not right'), { status: 401 }); }
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + 12 * 3600e3);
    return send(res, 200, { token });
  }
  if (!p.startsWith('/api/admin/')) return send(res, 404, { error: 'Not found' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Sign in again' });
  const seg = p.slice('/api/admin/'.length).split('/');

  if (m === 'GET' && seg[0] === 'all') return send(res, 200, { tiles: db.tiles, bookings: db.bookings, orders: db.orders.map((o) => ({ ...o, totals: totals(o) })), settings: db.settings });

  if (seg[0] === 'bookings' && m === 'PATCH') {
    const b = db.bookings.find((x) => x.id === seg[1]); if (!b) throw bad('Booking not found');
    const body = await readBody(req);
    for (const k of ['status', 'staffNote', 'date', 'time']) if (body[k] !== undefined) b[k] = str(body[k], 600);
    save(); return send(res, 200, b);
  }
  if (seg[0] === 'orders') {
    if (m === 'POST' && !seg[1]) {
      const body = await readBody(req);
      const o = { id: id(), ref: ref('OR'), status: 'confirmed', customer: { name: str(body.customer?.name, 80), phone: str(body.customer?.phone, 20), email: str(body.customer?.email, 120), address: str(body.customer?.address, 400), gstin: str(body.customer?.gstin, 15).toUpperCase() }, items: cleanItems(body.items), discount: Number(body.discount || 0), freight: Number(body.freight || 0), gstRate: Number(body.gstRate ?? db.settings.gstRate), interstate: Boolean(body.interstate), payments: [], note: str(body.note, 600), createdAt: new Date().toISOString() };
      if (!o.customer.name) throw bad('Add the customer name');
      db.orders.push(o); save(); return send(res, 201, { ...o, totals: totals(o) });
    }
    const o = db.orders.find((x) => x.id === seg[1]); if (!o) throw bad('Order not found');
    if (m === 'PATCH') {
      const body = await readBody(req);
      if (body.customer) Object.assign(o.customer, Object.fromEntries(Object.entries(body.customer).map(([k, v]) => [k, k === 'gstin' ? str(v, 15).toUpperCase() : str(v, 400)])));
      if (body.items) o.items = cleanItems(body.items);
      for (const k of ['discount', 'freight', 'gstRate']) if (body[k] !== undefined) o[k] = Number(body[k]) || 0;
      if (body.interstate !== undefined) o.interstate = Boolean(body.interstate);
      if (body.status) o.status = str(body.status, 20);
      if (body.note !== undefined) o.note = str(body.note, 600);
      if (body.payment) { const amt = Number(body.payment.amount); if (!(amt > 0)) throw bad('Enter the amount received'); o.payments.push({ amount: amt, mode: str(body.payment.mode, 20) || 'Cash', on: new Date().toISOString(), note: str(body.payment.note, 120) }); }
      if (body.issueInvoice && !o.invoiceNo) { o.invoiceNo = nextInvoiceNo(); o.invoiceDate = new Date().toISOString(); if (o.status === 'enquiry') o.status = 'confirmed'; }
      save(); return send(res, 200, { ...o, totals: totals(o) });
    }
  }
  if (seg[0] === 'tiles') {
    const body = m === 'GET' ? {} : await readBody(req);
    const fields = ['name', 'collection', 'material', 'finish', 'size', 'pattern', 'layout', 'grout', 'hsn'];
    const apply = (t) => {
      for (const k of fields) if (body[k] !== undefined) t[k] = str(body[k], 80);
      for (const k of ['price', 'boxSqft', 'pcsPerBox', 'stockBoxes']) if (body[k] !== undefined) t[k] = Number(body[k]) || 0;
      if (Array.isArray(body.colors)) t.colors = body.colors.slice(0, 4).map((c) => str(c, 9));
      if (Array.isArray(body.use)) t.use = body.use.filter((u) => ['floor', 'wall'].includes(u));
      if (body.active !== undefined) t.active = Boolean(body.active);
    };
    if (m === 'POST') { const t = { id: id(), use: ['floor'], colors: ['#e8e6e1', '#9a9a9a'], active: true }; apply(t); if (!t.name) throw bad('Name the tile'); db.tiles.push(t); save(); return send(res, 201, t); }
    const t = db.tiles.find((x) => x.id === seg[1]); if (!t) throw bad('Tile not found');
    if (m === 'PATCH') { apply(t); save(); return send(res, 200, t); }
  }
  if (seg[0] === 'settings' && m === 'PATCH') {
    const body = await readBody(req);
    for (const k of ['shopName', 'address', 'gstin', 'phone', 'whatsapp', 'state', 'bank', 'terms']) if (body[k] !== undefined) db.settings[k] = str(body[k], 600);
    for (const k of ['gstRate', 'wastagePct', 'openHour', 'closeHour']) if (body[k] !== undefined) db.settings[k] = Number(body[k]);
    if (Array.isArray(body.weeklyOff)) db.settings.weeklyOff = body.weeklyOff.map(Number).filter((n) => n >= 0 && n <= 6);
    if (Array.isArray(body.visitTypes)) db.settings.visitTypes.forEach((v) => { const u = body.visitTypes.find((x) => x.id === v.id); if (u) v.capacity = Math.max(0, Number(u.capacity) || 0); });
    save(); return send(res, 200, db.settings);
  }
  return send(res, 404, { error: 'Not found' });
}

const PUBLIC = path.join(__dirname, 'public');
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
    if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'Forbidden' });
    if (url.pathname === '/admin') file = path.join(PUBLIC, 'admin.html');
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Something broke on the server. Try again.' });
  }
}).listen(PORT, () => {
  console.log(`Tilekhana running on http://localhost:${PORT}  (admin: /admin)`);
  if (!GEMINI_KEY) console.log('GEMINI_API_KEY not set: live preview works, photoreal render is off.');
  if (!process.env.ADMIN_PASSWORD) console.log('ADMIN_PASSWORD not set: using the default "tilekhana-admin". Change it before going live.');
});

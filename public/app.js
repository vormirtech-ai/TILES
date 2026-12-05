(() => {
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body && JSON.stringify(opts.body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Could not reach the shop. Check your connection.');
  return j;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); }
function radioGroup(el, onPick) {
  el.addEventListener('click', (e) => { const b = e.target.closest('[role=radio]'); if (!b || b.disabled) return; $$('[role=radio]', el).forEach((x) => x.setAttribute('aria-checked', x === b)); onPick(b.dataset.v, b); });
  el.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const items = $$('[role=radio]:not(:disabled)', el); const i = items.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); const n = items[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; n.focus(); n.click();
  });
}

let TILES = [], SET = {}, GEMINI = false;
// STATIC: the public copy on GitHub Pages has no server. Bookings and quotes go to the shop's WhatsApp instead,
// so no customer data is stored online; the shop's own data stays on the shop computer.
let STATIC = false;
async function loadCatalog() {
  try { if (location.hostname.endsWith('github.io')) throw 0; return await api('/api/catalog'); }
  catch {
    STATIC = true;
    const r = await fetch('catalog.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('Could not load the catalogue. Refresh the page.');
    return r.json();
  }
}
// Gemini calls: the local server on the shop computer, or the render worker for the public site.
const renderPath = (p) => (STATIC ? SET.renderUrl.replace(/\/$/, '') + p : '/api' + p);
const waLink = (text) => `https://wa.me/${SET.whatsapp}?text=${encodeURIComponent(text)}`;
const localRef = (p) => p + '-' + Date.now().toString(36).slice(-5).toUpperCase();
const state = { tile: null, shortlist: JSON.parse(localStorage.getItem('tk-shortlist') || '[]') };

// ================= boot =================
loadCatalog().then((d) => {
  TILES = d.tiles; SET = d.settings; GEMINI = STATIC ? Boolean(SET.renderUrl) : d.gemini;
  if (!GEMINI) document.body.classList.add('no-render');
  if (STATIC) document.body.classList.add('static');
  state.tile = TILES[0];
  initHero(); initCatalog(); initViz(); initBooking(); renderShortlist(); initFooter();
}).catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<p class="error" style="padding:16px">${esc(e.message)}</p>`); });

// ================= hero =================
function initHero() {
  const picks = ['athangudi-lotus', 'makrana', 'teak', 'kota', 'terrazzo-bombay', 'nero'].map((id) => TILES.find((t) => t.id === id)).filter(Boolean);
  const floor = $('#heroFloor'), next = $('#heroFloorNext');
  const bg = (el, t) => { const p = TileArt.patch(t); el.style.backgroundImage = `url(${TileArt.url(t)})`; el.style.backgroundSize = `${p.mmW * 0.5}px ${p.mmH * 0.5}px`; };
  const caption = (t) => { $('#heroCaption').textContent = `${t.name}, ${t.size} mm, ${inr(t.price)}/sq ft`; };
  bg(floor, picks[0]); caption(picks[0]);
  $('#heroPicker').innerHTML = picks.map((t, i) => `<button type="button" class="chip" role="radio" aria-checked="${i === 0}" data-v="${t.id}" aria-label="${esc(t.name)}" style="background-image:url(${TileArt.swatch(t, 112)})"></button>`).join('');
  radioGroup($('#heroPicker'), (id) => {
    const t = TILES.find((x) => x.id === id);
    bg(next, t); next.classList.remove('go'); void next.offsetWidth; next.classList.add('go');
    next.addEventListener('animationend', () => { bg(floor, t); next.classList.remove('go'); }, { once: true });
    caption(t);
  });
}

// ================= catalogue =================
const filt = { use: '', look: '', finish: '', sort: '', text: '' };
function initCatalog() {
  const uniq = (k) => [...new Set(TILES.map((t) => t[k]))];
  $('#fLook').insertAdjacentHTML('beforeend', uniq('collection').map((v) => `<option>${esc(v)}</option>`).join(''));
  $('#fFinish').insertAdjacentHTML('beforeend', uniq('finish').map((v) => `<option>${esc(v)}</option>`).join(''));
  radioGroup($('#fUse'), (v) => { filt.use = v; drawCatalog(); });
  $('#fLook').onchange = (e) => { filt.look = e.target.value; drawCatalog(); };
  $('#fFinish').onchange = (e) => { filt.finish = e.target.value; drawCatalog(); };
  $('#fSort').onchange = (e) => { filt.sort = e.target.value; drawCatalog(); };
  $('#fText').oninput = (e) => { filt.text = e.target.value.toLowerCase(); drawCatalog(); };
  $('#catGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return;
    const t = TILES.find((x) => x.id === card.dataset.id);
    if (e.target.closest('.card-swatch')) openTile(t);
    else if (e.target.closest('.room-btn')) viewInRoom(t);
    else if (e.target.closest('.add')) toggleShortlist(t);
  });
  drawCatalog();
}
function drawCatalog() {
  let list = TILES.filter((t) => (!filt.use || t.use.includes(filt.use)) && (!filt.look || t.collection === filt.look) && (!filt.finish || t.finish === filt.finish) && (!filt.text || (t.name + t.collection + t.material).toLowerCase().includes(filt.text)));
  if (filt.sort) list = [...list].sort((a, b) => (filt.sort === 'low' ? a.price - b.price : b.price - a.price));
  $('#catNote').textContent = `${list.length} of ${TILES.length} tiles`;
  $('#catGrid').innerHTML = list.length ? list.map((t) => {
    const inList = state.shortlist.some((s) => s.id === t.id);
    const stock = t.stockBoxes <= 40 ? `<span class="stock">${t.stockBoxes ? `Only ${t.stockBoxes} boxes left` : 'Out of stock'}</span>` : '';
    return `<li class="card" data-id="${t.id}">
      <button type="button" class="card-swatch" style="background-image:url(${TileArt.swatch(t, 440)})" aria-label="Details for ${esc(t.name)}">${stock}</button>
      <div class="card-body"><span class="card-name">${esc(t.name)}</span><span class="card-meta">${esc(t.size)} mm, ${esc(t.finish.toLowerCase())} ${esc(t.material.toLowerCase())}</span><span class="card-price">${inr(t.price)} <small>per sq ft</small></span></div>
      <div class="card-actions"><button type="button" class="btn btn-quiet room-btn">View in room</button><button type="button" class="btn btn-quiet add" aria-pressed="${inList}" aria-label="${inList ? 'Remove from' : 'Add to'} shortlist: ${esc(t.name)}">${inList ? 'Saved' : 'Save'}</button></div>
    </li>`;
  }).join('') : `<li class="empty">No tiles match these filters. <button class="link-btn" type="button" onclick="location.reload()">Clear filters</button></li>`;
}
function boxesFor(t, sqft) { const need = sqft * (1 + SET.wastagePct / 100); const boxes = Math.ceil(need / t.boxSqft); return { boxes, sqft: +(boxes * t.boxSqft).toFixed(1), cost: boxes * t.boxSqft * t.price }; }
function openTile(t) {
  const d = $('#tileDialog');
  $('#tdSwatch').style.backgroundImage = `url(${TileArt.swatch(t, 900)})`;
  $('#tdCollection').textContent = t.collection;
  $('#tdName').textContent = t.name;
  $('#tdPrice').textContent = `${inr(t.price)} per sq ft, ${inr(t.price * t.boxSqft)} per box`;
  const rows = [['Size', `${t.size} mm`], ['Material', t.material], ['Finish', t.finish], ['Use on', t.use.map((u) => u[0].toUpperCase() + u.slice(1)).join(' and ')], ['Box', `${t.pcsPerBox} pieces, covers ${t.boxSqft} sq ft`], ['Suggested grout', t.grout], ['In stock', t.stockBoxes ? `${t.stockBoxes} boxes` : 'Out of stock, ask for the next lot']];
  $('#tdSpecs').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('');
  const area = $('#tdArea'); area.value = '';
  $('#tdCalc').textContent = "Enter the room's area to see how many boxes you need.";
  area.oninput = () => { const a = Number(area.value); if (!(a > 0)) return; const r = boxesFor(t, a); $('#tdCalc').innerHTML = `<strong>${r.boxes} boxes</strong> (${r.sqft} sq ft, including ${SET.wastagePct}% for cuts and breakage). About ${inr(r.cost)} before GST.`; };
  $('#tdRoom').onclick = () => { d.close(); viewInRoom(t); };
  const inList = () => state.shortlist.some((s) => s.id === t.id);
  $('#tdAdd').textContent = inList() ? 'Remove from shortlist' : 'Add to shortlist';
  $('#tdAdd').onclick = () => { toggleShortlist(t, Number(area.value) || undefined); $('#tdAdd').textContent = inList() ? 'Remove from shortlist' : 'Add to shortlist'; };
  d.showModal();
}

// ================= shortlist =================
function persist() { localStorage.setItem('tk-shortlist', JSON.stringify(state.shortlist)); renderShortlist(); drawCatalog(); }
function toggleShortlist(t, area) {
  const i = state.shortlist.findIndex((s) => s.id === t.id);
  if (i >= 0) { state.shortlist.splice(i, 1); toast(`Removed ${t.name}`); } else { state.shortlist.push({ id: t.id, area: area || 100 }); toast(`Saved ${t.name} to your shortlist`); }
  persist();
}
function renderShortlist() {
  state.shortlist = state.shortlist.filter((s) => TILES.some((t) => t.id === s.id));
  $('#slCount').textContent = $('#slCount2').textContent = state.shortlist.length;
  $('#withShortlist').hidden = !state.shortlist.length;
  const body = $('#slBody');
  if (!state.shortlist.length) { body.innerHTML = `<p class="muted">Nothing saved yet. Tap Save on any tile to compare prices and get a quote.</p><p style="margin-top:16px"><a class="btn btn-quiet" href="#catalogue" onclick="this.closest('dialog').close()">Browse the catalogue</a></p>`; return; }
  let total = 0;
  const rows = state.shortlist.map((s) => { const t = TILES.find((x) => x.id === s.id); const r = boxesFor(t, s.area); total += r.cost; return `<div class="sl-item" data-id="${t.id}"><span class="chip" style="background-image:url(${TileArt.swatch(t, 128)})"></span><div><strong>${esc(t.name)}</strong><br><span class="fine">${r.boxes} boxes, ${inr(r.cost)}</span><br><button class="remove" type="button">Remove</button></div><label class="fine">Area, sq ft<br><input type="number" min="1" value="${s.area}" class="sl-area"></label></div>`; }).join('');
  body.innerHTML = `${rows}<div class="sl-sum"><span>Estimate before GST</span><strong>${inr(total)}</strong><span class="fine">Includes ${SET.wastagePct}% extra for cuts. Final price on your quote.</span></div>
    <form id="quoteForm" class="fields" novalidate><label class="full">Name<input name="name" autocomplete="name" required></label><label class="full">Mobile<input name="phone" type="tel" autocomplete="tel" required></label><label class="full">Delivery address (optional)<textarea name="address" rows="2"></textarea></label><p class="error full" id="quoteError" role="alert" hidden></p><button class="btn btn-primary btn-wide full" type="submit">Request a quote</button></form>`;
  body.oninput = (e) => { if (!e.target.classList.contains('sl-area')) return; const s = state.shortlist.find((x) => x.id === e.target.closest('[data-id]').dataset.id); s.area = Math.max(1, Number(e.target.value) || 1); localStorage.setItem('tk-shortlist', JSON.stringify(state.shortlist)); };
  body.onchange = (e) => { if (e.target.classList.contains('sl-area')) { const pos = e.target.closest('[data-id]').dataset.id; renderShortlist(); $(`[data-id="${pos}"] .sl-area`, body)?.focus(); } };
  body.onclick = (e) => { if (e.target.classList.contains('remove')) toggleShortlist(TILES.find((t) => t.id === e.target.closest('[data-id]').dataset.id)); };
  $('#quoteForm').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const err = $('#quoteError'); err.hidden = true;
    if (STATIC) {
      if (!String(f.get('name')).trim() || String(f.get('phone')).replace(/\D/g, '').length < 10) { err.textContent = 'Add your name and a 10-digit mobile number'; err.hidden = false; return; }
      let total = 0; const ref = localRef('EQ');
      const lines = state.shortlist.map((s) => { const t = TILES.find((x) => x.id === s.id); const r = boxesFor(t, s.area); total += r.cost; return `- ${t.name} (${t.size} mm): ${s.area} sq ft, ${r.boxes} boxes`; });
      const text = [`Hi ${SET.shopName}, please send a quote. Ref ${ref}`, ...lines, `Estimate before GST: ${inr(total)}`, '', `Name: ${f.get('name')}`, `Mobile: ${f.get('phone')}`, f.get('address') ? `Address: ${f.get('address')}` : ''].filter((l, i, a) => l || a[i + 1]).join('\n');
      window.open(waLink(text), '_blank', 'noopener');
      body.innerHTML = `<h3 style="font-size:1.5rem">Send it on WhatsApp</h3><p style="margin:10px 0">WhatsApp has opened with your list (ref <strong>${ref}</strong>). Press send there, and we'll reply with the final price.</p><p><a class="btn btn-primary" href="${waLink(text)}" target="_blank" rel="noopener">Open WhatsApp again</a></p>`;
      return;
    }
    try {
      const items = state.shortlist.map((s) => ({ tileId: s.id, boxes: boxesFor(TILES.find((t) => t.id === s.id), s.area).boxes }));
      const r = await api('/api/enquiries', { method: 'POST', body: { name: f.get('name'), phone: f.get('phone'), address: f.get('address'), items } });
      body.innerHTML = `<h3 style="font-size:1.5rem">Quote requested</h3><p style="margin:10px 0">Your reference is <strong>${r.ref}</strong>. We'll call you with the final price, usually within a working day.</p><p class="muted">Estimate with GST: ${inr(r.totals.total)}</p>`;
      state.shortlist = []; localStorage.setItem('tk-shortlist', '[]'); $('#slCount').textContent = '0'; drawCatalog();
    } catch (x) { err.textContent = x.message; err.hidden = false; }
  };
}
$('#openShortlist').onclick = () => $('#slDialog').showModal();

// ================= visualiser =================
const viz = { src: 'sample', surface: 'floor', pts: null, w: 0, h: 0, stream: null, frozen: null, photo: null };
const SAMPLE = { floor: [[300 / 1400, 560 / 900], [1100 / 1400, 560 / 900], [1, 1], [0, 1]], wall: [[300 / 1400, 80 / 900], [1100 / 1400, 80 / 900], [1100 / 1400, 560 / 900], [300 / 1400, 560 / 900]] };
const PHOTO = { floor: [[0.22, 0.58], [0.78, 0.58], [1.02, 1.02], [-0.02, 1.02]], wall: [[0.15, 0.08], [0.85, 0.08], [0.85, 0.6], [0.15, 0.6]] };

function initViz() {
  drawSampleRoom();
  viz.pts = SAMPLE.floor.map((p) => [...p]);
  $('#vizTiles').innerHTML = TILES.map((t) => `<button type="button" class="chip" role="radio" aria-checked="${t === state.tile}" data-v="${t.id}" aria-label="${esc(t.name)}" title="${esc(t.name)}" style="background-image:url(${TileArt.swatch(t, 96)})"></button>`).join('');
  radioGroup($('#vizTiles'), (id) => setVizTile(TILES.find((t) => t.id === id)));
  radioGroup($('#srcSeg'), (v) => setSource(v));
  radioGroup($('#surfSeg'), (v) => { viz.surface = v; viz.pts = (viz.src === 'sample' ? SAMPLE : PHOTO)[v].map((p) => [...p]); if (viz.src === 'sample') drawSampleRoom(); layout(); });
  $('#scale').oninput = paintPlane; $('#diag').onchange = paintPlane;
  $('#shade').onchange = () => $('#plane').classList.toggle('shade', $('#shade').checked);
  $('#photoInput').onchange = (e) => { const f = e.target.files[0]; if (f) loadPhoto(f); e.target.value = ''; };
  $('#freezeBtn').onclick = toggleFreeze;
  $('#renderBtn').onclick = renderPhotoreal;
  $('#detectBtn').onclick = detectSurface;
  $('#vizShortlist').onclick = () => toggleShortlist(state.tile);
  $('#compareRange').oninput = (e) => { $('#afterWrap').style.clipPath = `inset(0 0 0 ${e.target.value}%)`; $('#compare').style.setProperty('--split', e.target.value + '%'); };
  if (!GEMINI) { $('#renderNote').textContent = 'The live preview is instant. Photoreal rendering is switched off until the shop adds a Gemini key.'; $('#renderBtn').disabled = true; $('#detectBtn').hidden = true; }
  initHandles();
  setVizTile(state.tile);
  new ResizeObserver(layout).observe($('#stage'));
}
function setVizTile(t) {
  state.tile = t; $('#vizTileName').textContent = t.name;
  $$('#vizTiles [role=radio]').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === t.id));
  paintPlane();
}
function viewInRoom(t) { setVizTile(t); if (!t.use.includes(viz.surface)) $(`#surfSeg [data-v="${t.use[0]}"]`).click(); $('#room').scrollIntoView(); }

function paintPlane() {
  const t = state.tile; if (!t) return;
  const p = TileArt.patch(t), k = 0.22 * Number($('#scale').value);
  const tex = $('#planeTex');
  tex.style.backgroundImage = `url(${TileArt.url(t)})`;
  tex.style.backgroundSize = `${p.mmW * k}px ${p.mmH * k}px`;
  tex.style.transform = $('#diag').checked ? 'rotate(45deg)' : 'none';
}

// ---- homography: map the 1000x1000 plane onto 4 stage points ----
function adj(m) { return [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5], m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]]; }
function mm(a, b) { const c = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j]; c.push(s); } return c; }
function mv(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
function basis(p) { const m = [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1], 1, 1, 1]; const v = mv(adj(m), [p[3][0], p[3][1], 1]); return mm(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]); }
function project(src, dst) { const t = mm(basis(dst), adj(basis(src))); return t.map((x) => x / t[8]); }

function layout() {
  const stage = $('#stage'); const W = stage.clientWidth; if (!W) return;
  const aspect = viz.src === 'sample' ? 900 / 1400 : viz.h / viz.w || 0.66;
  stage.style.height = Math.round(W * aspect) + 'px';
  viz.W = W; viz.H = stage.clientHeight;
  const P = viz.pts.map(([x, y]) => [x * viz.W, y * viz.H]);
  // order for basis(): TL, TR, BL, BR (src) vs our TL, TR, BR, BL
  const t = project([[0, 0], [1000, 0], [0, 1000], [1000, 1000]], [P[0], P[1], P[3], P[2]]);
  $('#plane').style.transform = `matrix3d(${t[0]},${t[3]},0,${t[6]},${t[1]},${t[4]},0,${t[7]},0,0,1,0,${t[2]},${t[5]},0,${t[8]})`;
  $$('.handle').forEach((h, i) => { h.style.left = P[i][0] + 'px'; h.style.top = P[i][1] + 'px'; });
  $('#outlinePoly').setAttribute('points', P.map((p) => p.join(',')).join(' '));
}
function initHandles() {
  $$('.handle').forEach((h) => {
    const i = Number(h.dataset.i);
    h.addEventListener('pointerdown', (e) => { h.setPointerCapture(e.pointerId); h.dataset.drag = '1'; });
    h.addEventListener('pointermove', (e) => {
      if (!h.dataset.drag) return; const r = $('#stage').getBoundingClientRect();
      viz.pts[i] = [Math.min(1.1, Math.max(-0.1, (e.clientX - r.left) / r.width)), Math.min(1.1, Math.max(-0.1, (e.clientY - r.top) / r.height))]; layout();
    });
    h.addEventListener('pointerup', () => { delete h.dataset.drag; });
    h.addEventListener('keydown', (e) => {
      const d = e.shiftKey ? 0.05 : 0.01, map = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
      if (!map[e.key]) return; e.preventDefault(); viz.pts[i][0] += map[e.key][0]; viz.pts[i][1] += map[e.key][1]; layout();
    });
  });
}

// ---- sources ----
async function setSource(v) {
  $('#vizError').hidden = true;
  if (v === 'photo') { $('#photoInput').click(); if (!viz.photo) { $$('#srcSeg [role=radio]').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === viz.src)); return; } }
  if (v !== 'camera') stopCamera();
  $('#camRow').hidden = v !== 'camera';
  viz.src = v;
  const mc = $('#mediaCanvas'), fg = $('#fgCanvas'), vid = $('#mediaVideo');
  fg.hidden = v !== 'sample'; vid.hidden = v !== 'camera'; mc.hidden = v === 'camera';
  if (v === 'sample') { drawSampleRoom(); viz.pts = SAMPLE[viz.surface].map((p) => [...p]); $('#stageHint').textContent = 'This is a sample room. Use your own photo or camera from the panel.'; layout(); }
  if (v === 'photo') showPhoto(viz.photo);
  if (v === 'camera') {
    try {
      viz.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false });
      vid.srcObject = viz.stream; await vid.play();
      viz.w = vid.videoWidth; viz.h = vid.videoHeight; viz.frozen = null; $('#freezeBtn').textContent = 'Freeze frame';
      viz.pts = PHOTO[viz.surface].map((p) => [...p]);
      $('#stageHint').textContent = 'Live camera. Drag the corners onto your floor, then freeze the frame to keep the view steady.';
      layout();
    } catch (e) {
      showVizError(e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera in your browser settings, or upload a photo instead.' : 'No camera found. Upload a photo of your room instead.');
      $('#srcSeg [data-v="sample"]').click();
    }
  }
}
function stopCamera() { viz.stream?.getTracks().forEach((t) => t.stop()); viz.stream = null; }
function toggleFreeze() {
  const vid = $('#mediaVideo'), mc = $('#mediaCanvas');
  if (viz.frozen) { viz.frozen = null; vid.hidden = false; mc.hidden = true; vid.play(); $('#freezeBtn').textContent = 'Freeze frame'; return; }
  mc.width = vid.videoWidth; mc.height = vid.videoHeight; mc.getContext('2d').drawImage(vid, 0, 0);
  viz.frozen = true; vid.pause(); vid.hidden = true; mc.hidden = false; $('#freezeBtn').textContent = 'Go live again';
}
function loadPhoto(file) {
  if (!file.type.startsWith('image/')) return showVizError('That file is not an image. Choose a JPG or PNG photo.');
  const img = new Image();
  img.onload = () => { viz.photo = img; $$('#srcSeg [role=radio]').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === 'photo')); viz.src = 'photo'; stopCamera(); $('#camRow').hidden = true; $('#fgCanvas').hidden = true; $('#mediaVideo').hidden = true; $('#mediaCanvas').hidden = false; showPhoto(img); };
  img.onerror = () => showVizError('Could not open that photo. Try a JPG or PNG.');
  img.src = URL.createObjectURL(file);
}
function showPhoto(img) {
  const mc = $('#mediaCanvas'), k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  mc.width = Math.round(img.naturalWidth * k); mc.height = Math.round(img.naturalHeight * k);
  mc.getContext('2d').drawImage(img, 0, 0, mc.width, mc.height);
  viz.w = mc.width; viz.h = mc.height;
  viz.pts = PHOTO[viz.surface].map((p) => [...p]);
  $('#stageHint').textContent = GEMINI ? 'Photo ready. Pick a tile, then press Make it photoreal to get a new photo of your room. Drag the corners to preview it live.' : 'Drag the four corners onto the edges of your floor.';
  layout();
}
function showVizError(msg) { const e = $('#vizError'); e.textContent = msg; e.hidden = false; }

// Current room as a canvas, at most 1536 px (what Gemini sees).
function roomImage() {
  const out = document.createElement('canvas'); const ctx = out.getContext('2d');
  if (viz.src === 'camera' && !viz.frozen) { const v = $('#mediaVideo'); out.width = v.videoWidth; out.height = v.videoHeight; ctx.drawImage(v, 0, 0); }
  else { const mc = $('#mediaCanvas'); out.width = mc.width; out.height = mc.height; ctx.drawImage(mc, 0, 0); if (viz.src === 'sample') ctx.drawImage($('#fgCanvas'), 0, 0); }
  const k = Math.min(1, 1536 / Math.max(out.width, out.height));
  const s = document.createElement('canvas'); s.width = Math.round(out.width * k); s.height = Math.round(out.height * k);
  s.getContext('2d').drawImage(out, 0, 0, s.width, s.height);
  return s;
}
// Same photo with the area to re-tile (the four corners the customer placed) filled in solid magenta,
// so Gemini changes only that surface and leaves the rest of the room alone.
function guideImage(room) {
  const g = document.createElement('canvas'); g.width = room.width; g.height = room.height;
  const ctx = g.getContext('2d'); ctx.drawImage(room, 0, 0);
  ctx.beginPath(); viz.pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * g.width, y * g.height)); ctx.closePath();
  ctx.fillStyle = '#ff00ff'; ctx.fill();
  if (viz.src === 'sample') ctx.drawImage($('#fgCanvas'), 0, 0, g.width, g.height); // furniture stays in front of the mark
  return g.toDataURL('image/jpeg', 0.85);
}
function aspectOf(c) {
  const r = c.width / c.height, opts = { '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16, '3:2': 1.5, '2:3': 2 / 3, '5:4': 1.25, '4:5': 0.8 };
  return Object.entries(opts).sort((a, b) => Math.abs(a[1] - r) - Math.abs(b[1] - r))[0][0];
}
function busy(on, text) { $('#stageBusy').hidden = !on; if (text) $('#busyText').textContent = text; $('#renderBtn').disabled = on || !GEMINI; }

async function renderPhotoreal() {
  $('#vizError').hidden = true;
  const roomC = roomImage(), before = roomC.toDataURL('image/jpeg', 0.88), guide = guideImage(roomC); busy(true, `Laying ${state.tile.name} with Gemini…`);
  try {
    const { name, material, finish, size, layout, grout } = state.tile;
    const r = await api(renderPath('/visualize'), { method: 'POST', body: { room: before, swatch: TileArt.swatch(state.tile, 768, 'image/png'), tileId: state.tile.id, tile: { name, material, finish, size, layout, grout }, surface: viz.surface, guide, aspect: aspectOf(roomC) } });
    $('#beforeImg').src = before; $('#afterImg').src = r.image; $('#resultDownload').href = r.image;
    $('#resultTile').textContent = state.tile.name;
    $('#compareRange').value = 45; $('#afterWrap').style.clipPath = 'inset(0 0 0 45%)'; $('#compare').style.setProperty('--split', '45%');
    $('#resultBook').onclick = () => { $('#resultDialog').close(); if (!state.shortlist.some((s) => s.id === state.tile.id)) toggleShortlist(state.tile); };
    $('#resultDialog').showModal();
  } catch (e) { showVizError(e.message); }
  finally { busy(false); }
}
async function detectSurface() {
  if (viz.src === 'sample') return showVizError('The sample room is already lined up. Upload a photo or use the camera to try this.');
  $('#vizError').hidden = true; busy(true, `Looking for the ${viz.surface}…`);
  try { const r = await api(renderPath('/detect-surface'), { method: 'POST', body: { room: roomImage().toDataURL('image/jpeg', 0.88), surface: viz.surface } }); viz.pts = r.corners; layout(); toast('Corners placed. Nudge them if needed.'); }
  catch (e) { showVizError(e.message); }
  finally { busy(false); }
}

// ---- sample room (two layers so furniture sits in front of the new floor) ----
function drawSampleRoom() {
  const bg = $('#mediaCanvas'), fg = $('#fgCanvas'); bg.width = fg.width = 1400; bg.height = fg.height = 900;
  const b = bg.getContext('2d'), f = fg.getContext('2d'); f.clearRect(0, 0, 1400, 900);
  const poly = (ctx, pts, fill) => { ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  poly(b, [[0, 0], [1400, 0], [1100, 80], [300, 80]], '#ecebe7');            // ceiling
  poly(b, [[0, 0], [300, 80], [300, 560], [0, 900]], '#cfc9bf');              // left wall
  poly(b, [[1400, 0], [1100, 80], [1100, 560], [1400, 900]], '#d8d2c8');      // right wall
  poly(b, [[300, 80], [1100, 80], [1100, 560], [300, 560]], '#e3ded5');       // back wall
  poly(b, [[300, 560], [1100, 560], [1400, 900], [0, 900]], '#ece8e1');       // old floor
  // window on the right wall, with light falling in
  poly(b, [[1180, 150], [1320, 110], [1320, 560], [1180, 520]], '#f7f6f1');
  poly(b, [[1250, 132], [1256, 130], [1256, 540], [1250, 538]], '#cfc9bf');
  const l = b.createLinearGradient(1200, 0, 600, 0); l.addColorStop(0, 'rgba(255,248,230,.35)'); l.addColorStop(1, 'rgba(255,248,230,0)');
  poly(f, [[1180, 520], [1320, 560], [1100, 900], [700, 900]], l);           // light patch over the floor
  // contact shadow along the back wall and in the corners
  const s = f.createLinearGradient(0, 560, 0, 640); s.addColorStop(0, 'rgba(40,30,20,.28)'); s.addColorStop(1, 'rgba(40,30,20,0)');
  poly(f, [[300, 560], [1100, 560], [1140, 640], [260, 640]], s);
  const v = f.createRadialGradient(700, 760, 200, 700, 760, 900); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,15,10,.22)');
  f.fillStyle = v; f.fillRect(0, 0, 1400, 900);
  // sofa
  f.fillStyle = 'rgba(30,25,20,.35)'; f.beginPath(); f.ellipse(600, 708, 300, 26, 0, 0, Math.PI * 2); f.fill();
  f.fillStyle = '#2f4f63'; f.fillRect(330, 560, 540, 70);   // back
  f.fillStyle = '#365b72'; f.fillRect(310, 620, 580, 70);   // seat
  f.fillStyle = '#2a4759'; f.fillRect(300, 590, 50, 110); f.fillRect(850, 590, 50, 110); // arms
  f.fillStyle = '#c8952b'; f.fillRect(370, 585, 120, 60);   // cushions
  f.fillStyle = '#a8c5b5'; f.fillRect(720, 585, 120, 60);
  f.fillStyle = '#20180f'; [[320, 700], [870, 700]].forEach(([x, y]) => f.fillRect(x, y, 12, 16));
  // plant
  f.fillStyle = 'rgba(30,25,20,.3)'; f.beginPath(); f.ellipse(1010, 772, 70, 14, 0, 0, Math.PI * 2); f.fill();
  f.fillStyle = '#e9e5dc'; f.beginPath(); f.moveTo(955, 680); f.lineTo(1065, 680); f.lineTo(1050, 770); f.lineTo(970, 770); f.closePath(); f.fill();
  f.fillStyle = '#3f6b4f';
  for (let i = 0; i < 9; i++) { f.save(); f.translate(1010, 680); f.rotate(-1.3 + i * 0.32); f.beginPath(); f.ellipse(0, -80, 18, 80, 0, 0, Math.PI * 2); f.fill(); f.restore(); }
  // pendant lamp
  f.strokeStyle = '#2a2a2a'; f.lineWidth = 2; f.beginPath(); f.moveTo(700, 0); f.lineTo(700, 150); f.stroke();
  f.fillStyle = '#1c2838'; f.beginPath(); f.moveTo(650, 200); f.lineTo(750, 200); f.lineTo(720, 150); f.lineTo(680, 150); f.closePath(); f.fill();
  f.fillStyle = 'rgba(255,240,200,.9)'; f.beginPath(); f.ellipse(700, 200, 50, 6, 0, 0, Math.PI * 2); f.fill();
}

// ================= booking =================
const bk = { type: null, date: null, time: null };
function initBooking() {
  $('#visitTypes').innerHTML = SET.visitTypes.map((v, i) => `<button type="button" class="vt" role="radio" aria-checked="${i === 0}" data-v="${v.id}"><strong>${esc(v.name)}</strong><span>${esc(v.detail)}. About ${v.minutes} minutes${v.home ? ', at your site' : ', at the showroom'}.</span></button>`).join('');
  bk.type = SET.visitTypes[0].id;
  radioGroup($('#visitTypes'), (v) => { bk.type = v; bk.time = null; $('#addrField').hidden = !SET.visitTypes.find((x) => x.id === v).home; loadTimes(); });
  const days = []; const fmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short' }); const mon = new Intl.DateTimeFormat('en-IN', { month: 'short' });
  for (let i = 0; i < 21; i++) { const d = new Date(); d.setDate(d.getDate() + i); days.push(d); }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  $('#days').innerHTML = days.map((d, i) => { const off = SET.weeklyOff.includes(d.getDay()); return `<button type="button" class="day" role="radio" aria-checked="false" data-v="${iso(d)}" ${off ? 'disabled' : ''} aria-label="${d.toDateString()}${off ? ', closed' : ''}"><small>${i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmt.format(d)}</small><b>${d.getDate()}</b><small>${mon.format(d)}</small></button>`; }).join('');
  radioGroup($('#days'), (v) => { bk.date = v; bk.time = null; loadTimes(); });
  radioGroup($('#times'), (v) => { bk.time = v; updateBookBtn(); });
  $('#timesNote').textContent = 'Pick a day to see open times.';
  $('#bookingForm').onsubmit = submitBooking;
}
async function loadTimes() {
  updateBookBtn();
  if (!bk.date) return;
  $('#times').innerHTML = ''; $('#timesNote').textContent = 'Checking open times…';
  try {
    const r = STATIC ? staticSlots(bk.date) : await api(`/api/slots?date=${bk.date}&type=${bk.type}`);
    if (r.closed) { $('#timesNote').textContent = 'We are closed that day. Pick another.'; return; }
    const open = r.slots.filter((s) => !s.past && s.left > 0).length;
    $('#times').innerHTML = r.slots.map((s) => { const off = s.past || s.left < 1; const h = Number(s.time.slice(0, 2)); const label = `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`; return `<button type="button" class="time" role="radio" aria-checked="false" data-v="${s.time}" ${off ? 'disabled' : ''}>${label}<small>${s.past ? 'Passed' : s.left < 1 ? 'Full' : s.left === 1 ? '1 spot left' : 'Open'}</small></button>`; }).join('');
    $('#timesNote').textContent = open ? `${open} open times on this day.` : 'Every time is taken that day. Pick another.';
  } catch (e) { $('#timesNote').textContent = e.message; }
}
function staticSlots(date) {
  if (SET.weeklyOff.includes(new Date(date + 'T00:00').getDay())) return { closed: true, slots: [] };
  const soon = Date.now() + 3600e3, slots = [];
  for (let h = SET.openHour; h < SET.closeHour; h++) { const time = String(h).padStart(2, '0') + ':00'; slots.push({ time, left: 2, past: new Date(date + 'T' + time).getTime() < soon }); }
  return { closed: false, slots };
}
function updateBookBtn() {
  const b = $('#bookBtn'); const kind = SET.visitTypes.find((x) => x.id === bk.type);
  if (!bk.date || !bk.time) { b.disabled = true; b.textContent = 'Pick a day and time'; return; }
  const d = new Date(bk.date + 'T' + bk.time); b.disabled = false;
  b.textContent = `${STATIC ? 'Send on WhatsApp' : 'Book'}: ${kind.name.toLowerCase()}, ${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} at ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}
async function submitBooking(e) {
  e.preventDefault(); const f = new FormData(e.target); const err = $('#bookError'); err.hidden = true;
  const btn = $('#bookBtn');
  if (STATIC) return staticBooking(f, err);
  btn.disabled = true;
  try {
    const b = await api('/api/bookings', { method: 'POST', body: { type: bk.type, date: bk.date, time: bk.time, name: f.get('name'), phone: f.get('phone'), address: f.get('address'), note: f.get('note'), tiles: f.get('withShortlist') ? state.shortlist.map((s) => s.id) : [] } });
    const kind = SET.visitTypes.find((x) => x.id === b.type); const d = new Date(b.date + 'T' + b.time);
    const when = `${d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} at ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
    const wa = `https://wa.me/${SET.whatsapp}?text=${encodeURIComponent(`Hi, I booked a ${kind.name.toLowerCase()} for ${when}. Booking ${b.ref}.`)}`;
    $('#booked').innerHTML = `<h3>You're booked.</h3><p class="ref">${b.ref}</p><p><strong>${esc(kind.name)}</strong>, ${when}.${kind.home ? ' Our team will call before leaving for your site.' : ` See you at ${esc(SET.address)}.`}</p><p class="muted">Keep this number. Need to change the time? Message us and quote it.</p><div class="td-actions"><a class="btn btn-primary" href="${wa}" target="_blank" rel="noopener">Send to us on WhatsApp</a><button class="btn btn-quiet" type="button" onclick="location.reload()">Book another visit</button></div>`;
    $('#bookingForm').hidden = true; $('#booked').hidden = false; $('#booked').focus();
  } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; if (/taken/.test(x.message)) { bk.time = null; loadTimes(); } }
}

function staticBooking(f, err) {
  const kind = SET.visitTypes.find((x) => x.id === bk.type);
  const name = String(f.get('name')).trim(), phone = String(f.get('phone'));
  const show = (m) => { err.textContent = m; err.hidden = false; };
  if (!name) return show('Add your name');
  if (phone.replace(/\D/g, '').length < 10) return show('Add a 10-digit mobile number');
  if (kind.home && !String(f.get('address')).trim()) return show('Add the site address so we know where to come');
  const d = new Date(bk.date + 'T' + bk.time), ref = localRef('BK');
  const when = `${d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} at ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  const tiles = f.get('withShortlist') ? state.shortlist.map((s) => TILES.find((t) => t.id === s.id)?.name).filter(Boolean) : [];
  const text = [`Hi ${SET.shopName}, I'd like to book a ${kind.name.toLowerCase()}.`, `Ref ${ref}`, `When: ${when}`, `Name: ${name}`, `Mobile: ${phone}`,
    f.get('address') && `Address: ${f.get('address')}`, f.get('note') && `Note: ${f.get('note')}`, tiles.length && `Tiles to see: ${tiles.join(', ')}`].filter(Boolean).join('\n');
  window.open(waLink(text), '_blank', 'noopener');
  $('#booked').innerHTML = `<h3>Almost done.</h3><p class="ref">${ref}</p><p><strong>${esc(kind.name)}</strong>, ${when}.</p><p>WhatsApp has opened with your booking. Press send there. Your time is confirmed when we reply.</p><div class="td-actions"><a class="btn btn-primary" href="${waLink(text)}" target="_blank" rel="noopener">Open WhatsApp again</a><button class="btn btn-quiet" type="button" onclick="location.reload()">Book another visit</button></div>`;
  $('#bookingForm').hidden = true; $('#booked').hidden = false; $('#booked').focus();
}

function initFooter() {
  $('#footAddr').textContent = SET.address;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const h = (n) => `${n % 12 || 12} ${n < 12 ? 'am' : 'pm'}`;
  $('#footHours').textContent = `Open ${h(SET.openHour)} to ${h(SET.closeHour)}${SET.weeklyOff.length ? `, closed ${SET.weeklyOff.map((d) => days[d]).join(' and ')}` : ', every day'}`;
  $('#footPhone').textContent = SET.phone; $('#footPhone').href = 'tel:' + SET.phone.replace(/\s/g, '');
}
})();

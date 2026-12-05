(() => {
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n, dec = 0) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtDate = (s) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (t) => { const h = Number(t.slice(0, 2)); return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? 'am' : 'pm'}`; };
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200); }

let token = sessionStorage.getItem('tk-admin') || '';
let D = null; // { tiles, bookings, orders, settings }
async function api(path, method = 'GET', body) {
  const r = await fetch('/api/admin/' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { signOut(); throw new Error('Signed out. Sign in again.'); }
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
async function load() { D = await api('all'); badges(); }
function badges() {
  $('#nbBookings').textContent = D.bookings.filter((b) => b.status === 'new').length || '';
  $('#nbOrders').textContent = D.orders.filter((o) => o.status === 'enquiry').length || '';
}
function signOut() { token = ''; sessionStorage.removeItem('tk-admin'); $('#shell').hidden = true; $('#login').hidden = false; }
$('#logout').onclick = signOut;
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); const err = $('#loginError'); err.hidden = true;
  const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: new FormData(e.target).get('password') }) });
  const j = await r.json();
  if (!r.ok) { err.textContent = j.error; err.hidden = false; return; }
  token = j.token; sessionStorage.setItem('tk-admin', token); start();
};
async function start() {
  try { await load(); } catch { return; }
  $('#login').hidden = true; $('#shell').hidden = false; route();
}
window.addEventListener('hashchange', route);
function route() {
  if (!D) return;
  const v = (location.hash.slice(1) || 'overview');
  $$('.side nav a').forEach((a) => { if (a.dataset.view !== v) a.removeAttribute('aria-current'); else a.setAttribute('aria-current', 'page'); });
  (VIEWS[v] || VIEWS.overview)();
}
const typeName = (id) => D.settings.visitTypes.find((v) => v.id === id)?.name || id;
const tileById = (id) => D.tiles.find((t) => t.id === id);

// ---------- money (mirrors server) ----------
function totals(o) {
  const sub = o.items.reduce((a, i) => a + i.qtySqft * i.rate, 0);
  const discount = Math.min(sub, Number(o.discount || 0));
  const taxable = sub - discount + Number(o.freight || 0);
  const gst = (taxable * Number(o.gstRate)) / 100;
  const total = Math.round(taxable + gst);
  const paid = (o.payments || []).reduce((a, p) => a + Number(p.amount || 0), 0);
  return { sub, discount, taxable, gst, total, paid, due: Math.max(0, total - paid), round: total - (taxable + gst) };
}

const VIEWS = {
  // ======== TODAY ========
  overview() {
    const today = todayIso(), month = today.slice(0, 7);
    const todays = D.bookings.filter((b) => b.date === today && b.status !== 'cancelled').sort((a, b) => a.time.localeCompare(b.time));
    const upcoming = D.bookings.filter((b) => b.date > today && b.status !== 'cancelled').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 6);
    const billed = D.orders.filter((o) => o.invoiceNo && o.invoiceDate?.startsWith(month) && o.status !== 'cancelled');
    const dueAll = D.orders.filter((o) => o.invoiceNo && o.status !== 'cancelled').reduce((a, o) => a + totals(o).due, 0);
    const enquiries = D.orders.filter((o) => o.status === 'enquiry');
    const low = D.tiles.filter((t) => t.active !== false && t.stockBoxes <= 40);
    $('#main').innerHTML = `
      <div class="head"><h1>Today, ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h1><a class="btn btn-primary" href="#orders" id="newBillTop">New bill</a></div>
      <div class="stats">
        <div class="stat"><b>${todays.length}</b><span>Visits today</span></div>
        <div class="stat"><b>${D.bookings.filter((b) => b.status === 'new').length}</b><span>Bookings to confirm</span></div>
        <div class="stat"><b>${enquiries.length}</b><span>Quote requests waiting</span></div>
        <div class="stat"><b>${inr(billed.reduce((a, o) => a + totals(o).total, 0))}</b><span>Billed this month</span></div>
        <div class="stat ${dueAll ? 'warn' : ''}"><b>${inr(dueAll)}</b><span>Still to collect</span></div>
      </div>
      <div class="cols">
        <div class="box"><h2>Schedule</h2>${todays.length ? `<ul class="list">${todays.map(bookingLi).join('')}</ul>` : '<p class="muted">No visits booked for today.</p>'}
          <h2 style="margin-top:20px">Coming up</h2>${upcoming.length ? `<ul class="list">${upcoming.map((b) => bookingLi(b, true)).join('')}</ul>` : '<p class="muted">Nothing booked yet.</p>'}</div>
        <div class="box"><h2>Quote requests</h2>${enquiries.length ? `<ul class="list">${enquiries.slice(0, 8).map((o) => `<li><span class="t">${esc(o.ref)}</span><span><strong>${esc(o.customer.name)}</strong>, ${esc(o.customer.phone)}<br>${o.items.map((i) => esc(i.name) + ' × ' + i.boxes).join(', ')}</span><button class="btn btn-quiet btn-small" data-open="${o.id}">Make bill</button></li>`).join('')}</ul>` : '<p class="muted">No open requests.</p>'}
          <h2 style="margin-top:20px">Low stock</h2>${low.length ? `<ul class="list">${low.map((t) => `<li><span class="mini-sw" style="background-image:url(${TileArt.swatch(t, 80)})"></span><span><strong>${esc(t.name)}</strong><br>${t.stockBoxes} boxes left</span><a class="link-btn" href="#catalogue">Update</a></li>`).join('')}</ul>` : '<p class="muted">Every tile has more than 40 boxes.</p>'}</div>
      </div>`;
    $('#newBillTop').onclick = (e) => { e.preventDefault(); openOrder(null); };
    $$('[data-open]').forEach((b) => (b.onclick = () => openOrder(D.orders.find((o) => o.id === b.dataset.open))));
  },

  // ======== BOOKINGS ========
  bookings() {
    $('#main').innerHTML = `<div class="head"><h1>Bookings</h1>
      <div class="tools"><label>Show <select id="bStatus"><option value="active">Upcoming and new</option><option value="">Everything</option><option>new</option><option>confirmed</option><option>completed</option><option>cancelled</option><option>no-show</option></select></label>
      <label>Type <select id="bType"><option value="">Any</option>${D.settings.visitTypes.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select></label>
      <input type="search" id="bText" placeholder="Name, phone or ref"></div></div>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>Ref</th><th>Visit</th><th>Customer</th><th>Details</th><th>Status</th></tr></thead><tbody id="bRows"></tbody></table></div>`;
    const draw = () => {
      const st = $('#bStatus').value, ty = $('#bType').value, q = $('#bText').value.toLowerCase(), today = todayIso();
      const rows = D.bookings.filter((b) => (st === 'active' ? b.date >= today && !['cancelled', 'completed', 'no-show'].includes(b.status) || b.status === 'new' : !st || b.status === st) && (!ty || b.type === ty) && (!q || (b.name + b.phone + b.ref).toLowerCase().includes(q))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      let last = '';
      $('#bRows').innerHTML = rows.length ? rows.map((b) => {
        const head = b.date !== last ? `<tr class="day-row"><td colspan="6">${new Date(b.date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</td></tr>` : ''; last = b.date;
        const wa = `https://wa.me/${b.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(`Hello ${b.name}, this is ${D.settings.shopName} confirming your ${typeName(b.type).toLowerCase()} on ${fmtDate(b.date)} at ${fmtTime(b.time)} (ref ${b.ref}).`)}`;
        return head + `<tr><td class="t"><strong>${fmtTime(b.time)}</strong></td><td>${esc(b.ref)}</td><td>${esc(typeName(b.type))}</td>
          <td><strong>${esc(b.name)}</strong><br><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a> · <a href="${wa}" target="_blank" rel="noopener">WhatsApp</a></td>
          <td>${b.address ? esc(b.address) + '<br>' : ''}${b.note ? `<span class="muted">${esc(b.note)}</span><br>` : ''}${b.tiles.length ? 'Tiles: ' + b.tiles.map((id) => esc(tileById(id)?.name || id)).join(', ') : ''}</td>
          <td><select data-b="${b.id}" aria-label="Status for ${esc(b.ref)}">${['new', 'confirmed', 'completed', 'no-show', 'cancelled'].map((s) => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`;
      }).join('') : '<tr><td colspan="6" class="muted">No bookings match.</td></tr>';
      $$('[data-b]').forEach((s) => (s.onchange = async () => { try { Object.assign(D.bookings.find((b) => b.id === s.dataset.b), await api('bookings/' + s.dataset.b, 'PATCH', { status: s.value })); badges(); toast('Booking marked ' + s.value); } catch (e) { toast(e.message); } }));
    };
    ['bStatus', 'bType'].forEach((i) => ($('#' + i).onchange = draw)); $('#bText').oninput = draw; draw();
  },

  // ======== ORDERS ========
  orders() {
    $('#main').innerHTML = `<div class="head"><h1>Orders and bills</h1>
      <div class="tools"><select id="oStatus" aria-label="Status"><option value="">All</option><option>enquiry</option><option>confirmed</option><option>delivered</option><option>cancelled</option><option value="due">Payment due</option></select><input type="search" id="oText" placeholder="Name, phone, ref or invoice"><button class="btn btn-primary btn-small" id="newBill">New bill</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Ref / invoice</th><th>Customer</th><th>Tiles</th><th>Status</th><th class="num">Total</th><th class="num">Due</th></tr></thead><tbody id="oRows"></tbody></table></div>`;
    const draw = () => {
      const st = $('#oStatus').value, q = $('#oText').value.toLowerCase();
      const rows = D.orders.filter((o) => (!st || (st === 'due' ? o.invoiceNo && totals(o).due > 0 && o.status !== 'cancelled' : o.status === st)) && (!q || (o.customer.name + o.customer.phone + o.ref + (o.invoiceNo || '')).toLowerCase().includes(q))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      $('#oRows').innerHTML = rows.length ? rows.map((o) => { const t = totals(o); return `<tr class="click" data-o="${o.id}" tabindex="0"><td>${fmtDate(o.createdAt)}</td><td>${esc(o.ref)}${o.invoiceNo ? `<br><strong>${esc(o.invoiceNo)}</strong>` : ''}</td><td><strong>${esc(o.customer.name)}</strong><br>${esc(o.customer.phone)}</td><td>${o.items.map((i) => esc(i.name) + ' × ' + i.boxes).join('<br>')}</td><td><span class="pill ${o.status}">${o.status}</span></td><td class="num">${inr(t.total)}</td><td class="num">${o.invoiceNo ? (t.due ? `<span class="pill due">${inr(t.due)}</span>` : '<span class="pill paid">Paid</span>') : '–'}</td></tr>`; }).join('') : '<tr><td colspan="7" class="muted">No orders yet. Quote requests from the website land here, or start a new bill.</td></tr>';
      $$('[data-o]').forEach((r) => { const open = () => openOrder(D.orders.find((o) => o.id === r.dataset.o)); r.onclick = open; r.onkeydown = (e) => e.key === 'Enter' && open(); });
    };
    $('#oStatus').onchange = draw; $('#oText').oninput = draw; $('#newBill').onclick = () => openOrder(null); draw();
  },

  // ======== CATALOGUE ========
  catalogue() {
    $('#main').innerHTML = `<div class="head"><h1>Catalogue</h1><button class="btn btn-primary btn-small" id="addTileBtn">Add a tile</button></div>
      <form class="box form-grid" id="tileForm" hidden style="margin-bottom:16px">
        <label>Name<input name="name" required></label><label>Collection<input name="collection" placeholder="Marble look"></label>
        <label>Material<input name="material" placeholder="Glazed vitrified"></label>
        <label>Finish<select name="finish"><option>Matt</option><option>Gloss</option><option>Polished</option><option>Honed</option><option>Satin</option><option>Rustic</option></select></label>
        <label>Size, mm<input name="size" placeholder="600 x 600" required></label>
        <label>Look<select name="pattern"><option value="marble">Marble</option><option value="stone">Stone</option><option value="concrete">Concrete / solid</option><option value="terrazzo">Terrazzo</option><option value="wood">Wood plank</option><option value="subway">Subway</option><option value="zellige">Zellige</option><option value="encaustic">Patterned cement</option></select></label>
        <label>Colours<span class="colors"><input type="color" name="c0" value="#e8e6e1"><input type="color" name="c1" value="#9a9a9a"><input type="color" name="c2" value="#c8952b"></span></label>
        <label>Grout<select name="grout"><option>white</option><option>cream</option><option>light grey</option><option>grey</option><option>charcoal</option><option>sand</option><option>brown</option><option>dark brown</option></select></label>
        <label>Price per sq ft<input name="price" type="number" step="0.5" required></label><label>Sq ft per box<input name="boxSqft" type="number" step="0.01" required></label>
        <label>Pieces per box<input name="pcsPerBox" type="number"></label><label>Boxes in stock<input name="stockBoxes" type="number"></label>
        <label class="check"><input type="checkbox" name="floor" checked> Floor</label><label class="check"><input type="checkbox" name="wall"> Wall</label>
        <div class="full tools"><button class="btn btn-primary btn-small" type="submit">Save tile</button><button class="btn btn-quiet btn-small" type="button" id="cancelTile">Cancel</button></div>
      </form>
      <div class="table-wrap"><table><thead><tr><th></th><th>Tile</th><th>Size</th><th class="num">₹ / sq ft</th><th class="num">Sq ft / box</th><th class="num">Boxes</th><th>On website</th></tr></thead><tbody>
      ${D.tiles.map((t) => `<tr data-t="${t.id}"><td><span class="mini-sw" style="background-image:url(${TileArt.swatch(t, 80)})" role="img" aria-label="${esc(t.name)}"></span></td><td><strong>${esc(t.name)}</strong><br><span class="muted">${esc(t.collection)}, ${esc(t.finish)}</span></td><td>${esc(t.size)}</td>
        <td class="num"><input class="cell-input" type="number" step="0.5" data-k="price" value="${t.price}" aria-label="Price of ${esc(t.name)}"></td>
        <td class="num"><input class="cell-input" type="number" step="0.01" data-k="boxSqft" value="${t.boxSqft}" aria-label="Box coverage of ${esc(t.name)}"></td>
        <td class="num"><input class="cell-input" type="number" data-k="stockBoxes" value="${t.stockBoxes}" aria-label="Stock of ${esc(t.name)}"></td>
        <td><label class="check"><input type="checkbox" data-k="active" ${t.active !== false ? 'checked' : ''}> Show</label></td></tr>`).join('')}
      </tbody></table></div>`;
    $$('[data-t] [data-k]').forEach((inp) => (inp.onchange = async () => {
      const id = inp.closest('[data-t]').dataset.t, k = inp.dataset.k;
      try { Object.assign(tileById(id), await api('tiles/' + id, 'PATCH', { [k]: inp.type === 'checkbox' ? inp.checked : Number(inp.value) })); toast('Saved'); } catch (e) { toast(e.message); }
    }));
    $('#addTileBtn').onclick = () => { $('#tileForm').hidden = false; $('#tileForm [name=name]').focus(); };
    $('#cancelTile').onclick = () => { $('#tileForm').hidden = true; };
    $('#tileForm').onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target); const body = Object.fromEntries(f);
      body.colors = [body.c0, body.c1, body.c2]; body.use = ['floor', 'wall'].filter((u) => f.get(u));
      try { D.tiles.push(await api('tiles', 'POST', body)); toast('Tile added to the website'); VIEWS.catalogue(); } catch (x) { toast(x.message); }
    };
  },

  // ======== SETTINGS ========
  settings() {
    const s = D.settings, days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    $('#main').innerHTML = `<div class="head"><h1>Shop settings</h1></div>
      <form class="box form-grid" id="setForm">
        <label>Shop name<input name="shopName" value="${esc(s.shopName)}"></label>
        <label>Phone<input name="phone" value="${esc(s.phone)}"></label>
        <label>WhatsApp number, with country code<input name="whatsapp" value="${esc(s.whatsapp)}"></label>
        <label>GSTIN<input name="gstin" value="${esc(s.gstin)}" maxlength="15"></label>
        <label>State (place of supply)<input name="state" value="${esc(s.state)}"></label>
        <label>GST rate on tiles, %<input name="gstRate" type="number" step="0.5" value="${s.gstRate}"></label>
        <label>Extra for cuts and breakage, %<input name="wastagePct" type="number" value="${s.wastagePct}"></label>
        <label>Opens at (24h)<input name="openHour" type="number" min="0" max="23" value="${s.openHour}"></label>
        <label>Closes at (24h)<input name="closeHour" type="number" min="1" max="24" value="${s.closeHour}"></label>
        <label class="full">Address<textarea name="address" rows="2">${esc(s.address)}</textarea></label>
        <fieldset class="full" style="border:0;padding:0"><legend style="font-weight:600;font-size:.875rem;margin-bottom:6px">Weekly off</legend><div class="tools">${days.map((d, i) => `<label class="check"><input type="checkbox" name="off${i}" ${s.weeklyOff.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div></fieldset>
        ${s.visitTypes.map((v) => `<label>${esc(v.name)}: visits per hour<input type="number" min="0" name="cap_${v.id}" value="${v.capacity}"></label>`).join('')}
        <label class="full">Bank details on invoice<textarea name="bank" rows="2">${esc(s.bank)}</textarea></label>
        <label class="full">Terms on invoice<textarea name="terms" rows="3">${esc(s.terms)}</textarea></label>
        <div class="full"><button class="btn btn-primary btn-small" type="submit">Save settings</button></div>
      </form>`;
    $('#setForm').onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target); const body = {};
      for (const k of ['shopName', 'phone', 'whatsapp', 'gstin', 'state', 'gstRate', 'wastagePct', 'openHour', 'closeHour', 'address', 'bank', 'terms']) body[k] = f.get(k);
      body.weeklyOff = days.map((_, i) => (f.get('off' + i) ? i : -1)).filter((i) => i >= 0);
      body.visitTypes = s.visitTypes.map((v) => ({ id: v.id, capacity: f.get('cap_' + v.id) }));
      try { D.settings = await api('settings', 'PATCH', body); toast('Settings saved'); } catch (x) { toast(x.message); }
    };
  },
};
function bookingLi(b, withDate) {
  return `<li><span class="t">${withDate ? new Date(b.date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + '<br>' : ''}${fmtTime(b.time)}</span><span><strong>${esc(b.name)}</strong>, ${esc(typeName(b.type))}<br><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a>${b.address ? ', ' + esc(b.address) : ''}</span><span class="pill ${b.status}">${b.status}</span></li>`;
}

// ---------- order editor ----------
function openOrder(orig) {
  const dlg = $('#orderDialog');
  const o = orig ? JSON.parse(JSON.stringify(orig)) : { items: [], customer: { name: '', phone: '', email: '', address: '', gstin: '' }, discount: 0, freight: 0, gstRate: D.settings.gstRate, interstate: false, payments: [], status: 'confirmed', note: '' };
  if (!o.items.length) o.items.push({ tileId: D.tiles[0].id, boxes: 1, rate: D.tiles[0].price });
  const tileOpts = (sel) => D.tiles.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)} (${esc(t.size)})</option>`).join('');
  const sync = () => o.items.forEach((i) => { const t = tileById(i.tileId); i.name = t.name; i.size = t.size; i.qtySqft = +(i.boxes * t.boxSqft).toFixed(2); });
  function draw() {
    sync(); const t = totals(o); const half = o.gstRate / 2;
    dlg.innerHTML = `<form method="dialog" class="sheet-close"><button aria-label="Close">Close</button></form>
      <h2 id="odTitle">${orig ? `${esc(o.invoiceNo || o.ref)}, ${esc(o.customer.name)}` : 'New bill'}</h2>
      <div class="od"><div>
        <section><h3>Customer</h3><div class="form-grid" id="cust">
          <label>Name<input data-c="name" value="${esc(o.customer.name)}" required></label><label>Mobile<input data-c="phone" value="${esc(o.customer.phone)}"></label>
          <label>GSTIN (for business buyers)<input data-c="gstin" value="${esc(o.customer.gstin)}" maxlength="15"></label><label>Email<input data-c="email" value="${esc(o.customer.email)}"></label>
          <label class="full">Billing / delivery address<textarea data-c="address" rows="2">${esc(o.customer.address)}</textarea></label></div></section>
        <section><h3>Tiles</h3><div class="table-wrap"><table class="items"><thead><tr><th>Tile</th><th class="num">Boxes</th><th class="num">Sq ft</th><th class="num">Rate / sq ft</th><th class="num">Amount</th><th></th></tr></thead><tbody>
          ${o.items.map((i, n) => `<tr data-n="${n}"><td><select data-f="tileId" aria-label="Tile">${tileOpts(i.tileId)}</select></td><td class="num"><input class="cell-input" style="width:70px" type="number" min="1" data-f="boxes" value="${i.boxes}" aria-label="Boxes"></td><td class="num">${i.qtySqft}</td><td class="num"><input class="cell-input" type="number" step="0.5" data-f="rate" value="${i.rate}" aria-label="Rate"></td><td class="num">${inr(i.qtySqft * i.rate, 2)}</td><td><button type="button" class="del" data-del="${n}" aria-label="Remove line">Remove</button></td></tr>`).join('')}
          </tbody></table></div><button type="button" class="link-btn" id="addLine">Add another tile</button></section>
        <section><h3>Note</h3><div class="form-grid"><label class="full"><textarea id="odNote" rows="2" placeholder="Delivery date, floor, site contact…">${esc(o.note)}</textarea></label></div></section>
      </div>
      <aside class="sum">
        <label>Status<select id="odStatus">${['enquiry', 'confirmed', 'delivered', 'cancelled'].map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label>Discount, ₹<input type="number" id="odDisc" value="${o.discount}"></label>
        <label>Delivery charges, ₹<input type="number" id="odFreight" value="${o.freight}"></label>
        <label>GST rate, %<input type="number" step="0.5" id="odGst" value="${o.gstRate}"></label>
        <label class="check"><input type="checkbox" id="odInter" ${o.interstate ? 'checked' : ''}> Buyer is in another state (IGST)</label>
        <dl><dt>Tiles</dt><dd>${inr(t.sub, 2)}</dd>${t.discount ? `<dt>Discount</dt><dd>−${inr(t.discount, 2)}</dd>` : ''}${o.freight ? `<dt>Delivery</dt><dd>${inr(o.freight, 2)}</dd>` : ''}<dt>Taxable value</dt><dd>${inr(t.taxable, 2)}</dd>
          ${o.interstate ? `<dt>IGST ${o.gstRate}%</dt><dd>${inr(t.gst, 2)}</dd>` : `<dt>CGST ${half}%</dt><dd>${inr(t.gst / 2, 2)}</dd><dt>SGST ${half}%</dt><dd>${inr(t.gst / 2, 2)}</dd>`}
          <dt>Round off</dt><dd>${inr(t.round, 2)}</dd><dt class="grand">Total</dt><dd class="grand">${inr(t.total)}</dd>
          ${orig ? `<dt>Received</dt><dd>${inr(t.paid)}</dd><dt><strong>Balance</strong></dt><dd><strong>${inr(t.due)}</strong></dd>` : ''}</dl>
        <button class="btn btn-primary" type="button" id="odSave">${orig ? 'Save changes' : 'Create order'}</button>
        ${orig ? `${o.invoiceNo ? `<button class="btn btn-quiet" type="button" id="odPrint">Print invoice ${esc(o.invoiceNo)}</button>` : `<button class="btn btn-quiet" type="button" id="odIssue">Save and issue invoice</button>`}
          <h3 style="margin-top:8px">Payments</h3>${o.payments.length ? `<ul class="list">${o.payments.map((p) => `<li style="grid-template-columns:1fr auto"><span>${fmtDate(p.on)}, ${esc(p.mode)}${p.note ? ', ' + esc(p.note) : ''}</span><strong>${inr(p.amount)}</strong></li>`).join('')}</ul>` : '<p class="fine">No payments recorded.</p>'}
          <div class="pay-row"><input type="number" id="payAmt" placeholder="Amount" aria-label="Amount received" value="${t.due || ''}"><select id="payMode" aria-label="Payment mode"><option>UPI</option><option>Cash</option><option>Card</option><option>Bank transfer</option><option>Cheque</option></select><button class="btn btn-small btn-quiet" type="button" id="payAdd">Record</button></div>` : ''}
        <p class="error" id="odErr" role="alert" hidden></p>
      </aside></div>`;
    // wire
    $$('[data-c]', dlg).forEach((i) => (i.oninput = () => { o.customer[i.dataset.c] = i.value; }));
    $$('[data-f]', dlg).forEach((i) => (i.onchange = () => { const line = o.items[i.closest('[data-n]').dataset.n]; if (i.dataset.f === 'tileId') { line.tileId = i.value; line.rate = tileById(i.value).price; } else line[i.dataset.f] = Math.max(i.dataset.f === 'boxes' ? 1 : 0, Number(i.value) || 0); draw(); }));
    $$('[data-del]', dlg).forEach((b) => (b.onclick = () => { if (o.items.length > 1) { o.items.splice(b.dataset.del, 1); draw(); } }));
    $('#addLine', dlg).onclick = () => { o.items.push({ tileId: D.tiles[0].id, boxes: 1, rate: D.tiles[0].price }); draw(); };
    $('#odNote', dlg).oninput = (e) => (o.note = e.target.value);
    $('#odStatus', dlg).onchange = (e) => (o.status = e.target.value);
    [['#odDisc', 'discount'], ['#odFreight', 'freight'], ['#odGst', 'gstRate']].forEach(([s, k]) => ($(s, dlg).onchange = (e) => { o[k] = Number(e.target.value) || 0; draw(); }));
    $('#odInter', dlg).onchange = (e) => { o.interstate = e.target.checked; draw(); };
    const payload = (extra = {}) => ({ customer: o.customer, items: o.items.map((i) => ({ tileId: i.tileId, boxes: i.boxes, rate: i.rate })), discount: o.discount, freight: o.freight, gstRate: o.gstRate, interstate: o.interstate, status: o.status, note: o.note, ...extra });
    const commit = async (extra) => {
      const err = $('#odErr', dlg); err.hidden = true;
      try {
        const saved = orig ? await api('orders/' + orig.id, 'PATCH', payload(extra)) : await api('orders', 'POST', payload());
        const i = D.orders.findIndex((x) => x.id === saved.id); if (i >= 0) D.orders[i] = saved; else D.orders.push(saved);
        badges(); return saved;
      } catch (x) { err.textContent = x.message; err.hidden = false; return null; }
    };
    $('#odSave', dlg).onclick = async () => { const s = await commit(); if (s) { toast(orig ? 'Saved' : `Order ${s.ref} created`); if (!orig) openOrder(s); else { route(); openOrder(s); } } };
    $('#odIssue', dlg) && ($('#odIssue', dlg).onclick = async () => { const s = await commit({ issueInvoice: true }); if (s) { toast(`Invoice ${s.invoiceNo} issued`); route(); openOrder(s); printInvoice(s); } });
    $('#odPrint', dlg) && ($('#odPrint', dlg).onclick = () => printInvoice(orig));
    $('#payAdd', dlg) && ($('#payAdd', dlg).onclick = async () => { const s = await commit({ payment: { amount: $('#payAmt', dlg).value, mode: $('#payMode', dlg).value } }); if (s) { toast('Payment recorded'); route(); openOrder(s); } });
  }
  draw();
  if (!dlg.open) dlg.showModal();
  dlg.onclose = () => route();
}

// ---------- invoice ----------
function words(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = (x) => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + two(x % 100) : '') : two(x));
  if (!n) return 'Zero';
  const parts = []; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push(three(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (n) parts.push(three(n));
  return parts.join(' ');
}
function printInvoice(o) {
  const s = D.settings, t = totals(o), half = o.gstRate / 2;
  const w = window.open('', '_blank');
  if (!w) return toast('Allow pop-ups to print the invoice');
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(o.invoiceNo)}</title><style>
    body{font:13px/1.45 Archivo,system-ui,sans-serif;color:#1c2838;margin:32px}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #c9ccd2;padding:6px 8px;text-align:left;vertical-align:top}th{background:#eef0f4}.r{text-align:right}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.box{border:1px solid #c9ccd2;padding:10px}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1f3c9e;padding-bottom:10px;margin-bottom:14px}.muted{color:#4b5666}.tot td{border:0;padding:3px 8px}.tot .g td{font-size:16px;font-weight:800;border-top:2px solid #1c2838}@media print{body{margin:12mm}button{display:none}}
  </style></head><body>
  <div class="top"><div><h1>${esc(s.shopName)}</h1><div class="muted">${esc(s.address)}<br>Phone ${esc(s.phone)}${s.gstin ? '<br>GSTIN ' + esc(s.gstin) : ''}</div></div><div style="text-align:right"><h1>Tax invoice</h1><div>No. <strong>${esc(o.invoiceNo)}</strong><br>Date ${fmtDate(o.invoiceDate)}<br>Order ${esc(o.ref)}</div></div></div>
  <div class="grid"><div class="box"><strong>Bill to</strong><br>${esc(o.customer.name)}<br>${esc(o.customer.address).replace(/\n/g, '<br>')}<br>${esc(o.customer.phone)}${o.customer.gstin ? '<br>GSTIN ' + esc(o.customer.gstin) : ''}</div><div class="box"><strong>Place of supply</strong><br>${o.interstate ? 'Outside ' + esc(s.state) + ' (inter-state)' : esc(s.state)}</div></div>
  <table><thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="r">Boxes</th><th class="r">Qty (sq ft)</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
  ${o.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}<br><span class="muted">${esc(i.size)} mm</span></td><td>${esc(i.hsn || '6907')}</td><td class="r">${i.boxes}</td><td class="r">${i.qtySqft}</td><td class="r">${inr(i.rate, 2)}</td><td class="r">${inr(i.qtySqft * i.rate, 2)}</td></tr>`).join('')}
  </tbody></table>
  <div class="grid"><div><strong>Amount in words</strong><br>Rupees ${words(t.total)} only<br><br><strong>Bank details</strong><br>${esc(s.bank).replace(/\n/g, '<br>')}<br><br><span class="muted">${esc(s.terms)}</span></div>
  <table class="tot"><tr><td>Tiles</td><td class="r">${inr(t.sub, 2)}</td></tr>${t.discount ? `<tr><td>Discount</td><td class="r">−${inr(t.discount, 2)}</td></tr>` : ''}${o.freight ? `<tr><td>Delivery</td><td class="r">${inr(o.freight, 2)}</td></tr>` : ''}<tr><td>Taxable value</td><td class="r">${inr(t.taxable, 2)}</td></tr>
  ${o.interstate ? `<tr><td>IGST ${o.gstRate}%</td><td class="r">${inr(t.gst, 2)}</td></tr>` : `<tr><td>CGST ${half}%</td><td class="r">${inr(t.gst / 2, 2)}</td></tr><tr><td>SGST ${half}%</td><td class="r">${inr(t.gst / 2, 2)}</td></tr>`}
  <tr><td>Round off</td><td class="r">${inr(t.round, 2)}</td></tr><tr class="g"><td>Total</td><td class="r">${inr(t.total)}</td></tr><tr><td>Received</td><td class="r">${inr(t.paid)}</td></tr><tr><td><strong>Balance due</strong></td><td class="r"><strong>${inr(t.due)}</strong></td></tr></table></div>
  <p style="margin-top:48px;text-align:right">For ${esc(s.shopName)}<br><br><br>Authorised signatory</p>
  <button onclick="print()">Print</button></body></html>`);
  w.document.close(); setTimeout(() => w.print(), 300);
}

if (token) start();
})();

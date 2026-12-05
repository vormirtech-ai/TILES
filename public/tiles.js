// Procedural tile art. Every catalogue tile is drawn from its pattern + colours,
// so the shop works before real product photos exist. Swap `tile.image` in later
// (an uploaded photo URL) and `TileArt` will use it instead.
(function () {
  const GROUT = { white: '#f3f2ee', cream: '#e7dcc6', 'light grey': '#cbcbc6', grey: '#9c9c97', charcoal: '#3a3b3e', sand: '#cdb58a', brown: '#5b412b', 'dark brown': '#38251a' };

  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, k) { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; }
  function shade(c, k) { return mix(c, k > 0 ? '#ffffff' : '#000000', Math.abs(k)); }

  function dims(tile) {
    let [a, b] = String(tile.size).split(/\s*x\s*/i).map(Number);
    if (!a || !b) a = b = 600;
    if (tile.pattern === 'subway') return { w: Math.max(a, b), h: Math.min(a, b) };
    return { w: a, h: b };
  }
  function grout(tile) { return GROUT[tile.grout] || shade(tile.colors[0], -0.18); }

  // ---------- individual tile painters ----------
  const paint = {
    marble(ctx, x, y, w, h, c, r) {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, c[0]); g.addColorStop(1, mix(c[0], c[2] || c[1], 0.12));
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 6; i++) { // cloudy depth
        const rg = ctx.createRadialGradient(...(() => { const cx = x + r() * w, cy = y + r() * h; return [cx, cy, 0, cx, cy]; })(), Math.max(w, h) * (0.3 + r() * 0.4));
        rg.addColorStop(0, hexA(c[2] || c[1], 0.10)); rg.addColorStop(1, hexA(c[2] || c[1], 0));
        ctx.fillStyle = rg; ctx.fillRect(x, y, w, h);
      }
      const veins = 3 + Math.floor(r() * 3);
      for (let v = 0; v < veins; v++) {
        let px = x + r() * w, py = y - h * 0.1, ang = Math.PI / 2 + (r() - 0.5) * 1.4;
        ctx.beginPath(); ctx.moveTo(px, py);
        const steps = 40, step = Math.max(w, h) * 1.3 / steps;
        for (let s = 0; s < steps; s++) { ang += (r() - 0.5) * 0.7; px += Math.cos(ang) * step; py += Math.sin(ang) * step; ctx.lineTo(px, py); }
        ctx.strokeStyle = hexA(c[1], 0.25 + r() * 0.45); ctx.lineWidth = Math.max(0.6, (0.4 + r() * 2.2) * w / 300);
        ctx.filter = `blur(${(r() * 1.4).toFixed(1)}px)`; ctx.stroke(); ctx.filter = 'none';
      }
    },
    stone(ctx, x, y, w, h, c, r) {
      ctx.fillStyle = mix(c[0], c[1 + Math.floor(r() * (c.length - 1))], r() * 0.5); ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 9; i++) { const rg = ctx.createRadialGradient(...(() => { const cx = x + r() * w, cy = y + r() * h; return [cx, cy, 0, cx, cy]; })(), w * (0.2 + r() * 0.4)); rg.addColorStop(0, hexA(c[(i % (c.length - 1)) + 1], 0.35)); rg.addColorStop(1, hexA(c[0], 0)); ctx.fillStyle = rg; ctx.fillRect(x, y, w, h); }
      speckle(ctx, x, y, w, h, r, w * h / 40, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.10)'], 1.2);
    },
    concrete(ctx, x, y, w, h, c, r) {
      ctx.fillStyle = c[Math.floor(r() * c.length)]; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 5; i++) { const rg = ctx.createRadialGradient(...(() => { const cx = x + r() * w, cy = y + r() * h; return [cx, cy, 0, cx, cy]; })(), w * 0.5); rg.addColorStop(0, hexA(shade(c[0], r() > 0.5 ? 0.12 : -0.12), 0.35)); rg.addColorStop(1, hexA(c[0], 0)); ctx.fillStyle = rg; ctx.fillRect(x, y, w, h); }
      speckle(ctx, x, y, w, h, r, w * h / 18, ['rgba(0,0,0,.10)', 'rgba(255,255,255,.08)'], 1);
    },
    terrazzo(ctx, x, y, w, h, c, r) {
      ctx.fillStyle = c[0]; ctx.fillRect(x, y, w, h);
      speckle(ctx, x, y, w, h, r, w * h / 60, ['rgba(0,0,0,.12)', 'rgba(120,120,120,.25)'], 1.5);
      const n = Math.round(w * h / 900);
      for (let i = 0; i < n; i++) {
        const cx = x + r() * w, cy = y + r() * h, rad = (1.5 + r() * r() * 9) * w / 260, sides = 4 + Math.floor(r() * 3);
        ctx.beginPath();
        for (let s = 0; s < sides; s++) { const a = (s / sides) * Math.PI * 2 + r() * 0.8, rr = rad * (0.6 + r() * 0.5); ctx[s ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = c[1 + Math.floor(r() * (c.length - 1))]; ctx.fill();
      }
    },
    wood(ctx, x, y, w, h, c, r) {
      const base = mix(c[0], c[1 + Math.floor(r() * (c.length - 1))], r() * 0.6);
      ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
      const lines = Math.round(w / 2.2);
      for (let i = 0; i < lines; i++) {
        let lx = x + r() * w; ctx.beginPath(); ctx.moveTo(lx, y);
        for (let s = 1; s <= 12; s++) { lx += (r() - 0.5) * w * 0.03; ctx.lineTo(lx, y + (h * s) / 12); }
        ctx.strokeStyle = r() > 0.5 ? hexA(shade(base, -0.35), 0.18 + r() * 0.25) : hexA(shade(base, 0.25), 0.12 + r() * 0.18);
        ctx.lineWidth = 0.4 + r() * 1.4; ctx.stroke();
      }
      if (r() > 0.45) { const kx = x + w * (0.25 + r() * 0.5), ky = y + h * r(); for (let k = 5; k > 0; k--) { ctx.beginPath(); ctx.ellipse(kx, ky, k * w * 0.025, k * w * 0.07, 0, 0, Math.PI * 2); ctx.strokeStyle = hexA(shade(base, -0.4), 0.25); ctx.lineWidth = 0.8; ctx.stroke(); } }
    },
    subway(ctx, x, y, w, h, c, r) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, shade(c[0], 0.08)); g.addColorStop(1, mix(c[0], c[1] || c[0], 0.7 + r() * 0.3));
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      bevel(ctx, x, y, w, h, Math.max(1.5, h * 0.06));
    },
    zellige(ctx, x, y, w, h, c, r) {
      const a = c[Math.floor(r() * c.length)], b = c[Math.floor(r() * c.length)];
      ctx.fillStyle = mix(a, b, r()); ctx.fillRect(x, y, w, h);
      const rg = ctx.createRadialGradient(x + w * r(), y + h * r(), 0, x + w / 2, y + h / 2, w * 0.8);
      rg.addColorStop(0, 'rgba(255,255,255,.22)'); rg.addColorStop(0.5, 'rgba(255,255,255,0)'); rg.addColorStop(1, 'rgba(0,0,0,.22)');
      ctx.fillStyle = rg; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x + r() * w, y + r() * h, w * (0.05 + r() * 0.15), h * (0.02 + r() * 0.06), r() * 3, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${0.08 + r() * 0.18})`; ctx.fill(); }
      bevel(ctx, x, y, w, h, Math.max(1, w * 0.05));
    },
    encaustic(ctx, x, y, w, h, c, r, tile) {
      ctx.fillStyle = c[0]; ctx.fillRect(x, y, w, h);
      const cx = x + w / 2, cy = y + h / 2, R = w / 2;
      ctx.fillStyle = c[2]; // corner quarters join into circles across tiles
      for (const [qx, qy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.arc(qx, qy, R * 0.42, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = c[0];
      for (const [qx, qy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.arc(qx, qy, R * 0.22, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = c[1];
      if (hash(tile.id) % 2) { // lotus
        for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(cx, cy); ctx.rotate((i * Math.PI) / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(R * 0.28, -R * 0.35, 0, -R * 0.78); ctx.quadraticCurveTo(-R * 0.28, -R * 0.35, 0, 0); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2); ctx.fill();
      } else { // eight-point star
        ctx.beginPath();
        for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8 - Math.PI / 2, rr = i % 2 ? R * 0.38 : R * 0.8; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(cx, cy, R * 0.24, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(cx, cy, R * 0.12, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = hexA(c[1], 0.8); ctx.lineWidth = Math.max(1, w * 0.012); ctx.strokeRect(x + w * 0.04, y + h * 0.04, w * 0.92, h * 0.92);
      speckle(ctx, x, y, w, h, r, w * h / 50, ['rgba(0,0,0,.06)', 'rgba(255,255,255,.08)'], 1); // pressed-cement grain
    },
  };
  function hexA(c, a) { if (c.startsWith('rgb')) return c.replace('rgb(', 'rgba(').replace(')', `,${a})`); const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; }
  function speckle(ctx, x, y, w, h, r, n, cols, size) { for (let i = 0; i < n; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(x + r() * w, y + r() * h, size, size); } }
  function bevel(ctx, x, y, w, h, b) {
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x, y, w, b * 0.6); ctx.fillRect(x, y, b * 0.6, h);
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(x, y + h - b * 0.6, w, b * 0.6); ctx.fillRect(x + w - b * 0.6, y, b * 0.6, h);
  }

  // ---------- patches (a repeatable block of many tiles) ----------
  const cache = new Map();
  function patch(tile) {
    const key = tile.id + tile.colors.join() + tile.size + tile.grout + tile.pattern;
    if (cache.has(key)) return cache.get(key);
    const { w, h } = dims(tile);
    let cols = Math.min(8, Math.max(2, Math.round(2400 / w))), rows = Math.min(8, Math.max(2, Math.round(2400 / h)));
    if (tile.pattern === 'subway' && rows % 2) rows++;
    const mmW = cols * w, mmH = rows * h;
    const k = Math.min(1.4, 1100 / Math.max(mmW, mmH));
    const cv = document.createElement('canvas');
    cv.width = Math.round(mmW * k); cv.height = Math.round(mmH * k);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = grout(tile); ctx.fillRect(0, 0, cv.width, cv.height);
    const g = Math.max(1, 2.5 * k), tw = w * k, th = h * k;
    const r = rng(hash(tile.id));
    const painter = paint[tile.pattern] || paint.concrete;
    const draw = (x, y) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x + g / 2, y + g / 2, tw - g, th - g); ctx.clip();
      painter(ctx, x + g / 2, y + g / 2, tw - g, th - g, tile.colors, r, tile); ctx.restore();
    };
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      if (tile.pattern === 'subway') { const off = row % 2 ? tw / 2 : 0; draw(col * tw + off, row * th); if (off && col === cols - 1) draw(-tw + off, row * th); }
      else if (tile.pattern === 'wood') { const off = ((col * 0.37) % 1) * th; draw(col * tw, row * th + off); if (row === rows - 1) draw(col * tw, off - th); }
      else draw(col * tw, row * th);
    }
    const out = { canvas: cv, mmW, mmH, tileW: w, tileH: h, url: null };
    cache.set(key, out);
    return out;
  }
  function url(tile) { const p = patch(tile); if (!p.url) p.url = p.canvas.toDataURL('image/jpeg', 0.9); return p.url; }

  // A square crop for catalogue cards and for the Gemini reference image.
  function swatch(tile, px = 480, type = 'image/jpeg') {
    const p = patch(tile);
    const cropMm = Math.min(p.mmW, p.mmH, Math.max(400, 1.6 * Math.min(p.tileW, p.tileH)));
    const s = (cropMm / p.mmW) * p.canvas.width;
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    cv.getContext('2d').drawImage(p.canvas, 0, 0, s, s, 0, 0, px, px);
    return cv.toDataURL(type, 0.9);
  }

  window.TileArt = { patch, url, swatch, dims };
})();

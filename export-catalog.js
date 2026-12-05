// Writes public/catalog.json: the public tile list and shop details for the GitHub Pages copy.
// Uses the shop's local data (data/db.json) when it exists, so prices and stock edited in /admin are published.
// No bookings, bills or customer details are exported.
// Run: node export-catalog.js   then commit and push.
const fs = require('node:fs');
const path = require('node:path');
const dbFile = path.join(__dirname, 'data', 'db.json');
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, 'utf8')) : require('./seed.js');
const { shopName, phone, whatsapp, address, visitTypes, wastagePct, weeklyOff, openHour, closeHour } = db.settings;
// Address of the Cloudflare render worker (see worker/README.md). Empty = photoreal button hidden.
const renderUrl = process.env.RENDER_URL ?? db.settings.renderUrl ?? '';
const out = {
  tiles: db.tiles.filter((t) => t.active !== false),
  settings: { shopName, phone, whatsapp, address, visitTypes, wastagePct, weeklyOff, openHour, closeHour, renderUrl },
  gemini: Boolean(renderUrl),
  exportedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(__dirname, 'public', 'catalog.json'), JSON.stringify(out, null, 1));
console.log(`public/catalog.json written: ${out.tiles.length} tiles, from ${fs.existsSync(dbFile) ? 'data/db.json' : 'seed.js'}`);

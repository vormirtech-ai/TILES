// Tilekhana render proxy: a Cloudflare Worker that lets the public GitHub Pages site use Gemini
// without exposing the API key. It forwards the room photo + tile swatch to Gemini and returns
// the new image. Nothing is stored.
//
// Secrets / vars (set in Cloudflare, never in GitHub):
//   GEMINI_API_KEY      secret, required
//   GEMINI_IMAGE_MODEL  optional, default gemini-nano-banana-2.1
//   GEMINI_TEXT_MODEL   optional, default gemini-flash-latest
//   ALLOWED_ORIGINS     optional, comma list, default https://vormirtech-ai.github.io
//   RENDERS_PER_HOUR    optional, per visitor IP, default 15 (best effort, per worker instance)

const hits = new Map();

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || 'https://vormirtech-ai.github.io').split(',').map((s) => s.trim());
    const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : allowed[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!ok) return send(403, { error: 'This site is not allowed to use the renderer.' });
    if (req.method !== 'POST') return send(405, { error: 'Use POST' });
    if (!env.GEMINI_API_KEY) return send(503, { error: 'Photoreal rendering is not set up yet.' });
    if (Number(req.headers.get('Content-Length') || 0) > 15e6) return send(413, { error: 'That photo is too large. Use one under 10 MB.' });

    const path = new URL(req.url).pathname.replace(/\/$/, '');
    let b;
    try { b = await req.json(); } catch { return send(400, { error: 'Body is not valid JSON' }); }

    try {
      if (path.endsWith('/visualize')) {
        const ip = req.headers.get('CF-Connecting-IP') || 'x';
        const hourAgo = Date.now() - 3600e3, list = (hits.get(ip) || []).filter((t) => t > hourAgo);
        if (list.length >= Number(env.RENDERS_PER_HOUR || 15)) return send(429, { error: 'You have made the most renders allowed this hour. Try again later or use the live preview.' });
        list.push(Date.now()); hits.set(ip, list);

        const room = dataUrl(b.room), swatch = dataUrl(b.swatch), t = b.tile || {};
        const guide = b.guide ? dataUrl(b.guide) : null;
        const prompt = tilePrompt(t, b.surface, Boolean(guide));
        const aspect = ASPECTS.includes(b.aspect) ? b.aspect : undefined;
        const json = await gemini(env, env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1', [{ text: prompt }, room, ...(guide ? [guide] : []), swatch], true, aspect);
        const img = findImage(json);
        if (!img) return send(502, { error: 'Gemini answered without an image. Try a clearer, brighter photo of the room.' });
        return send(200, { image: `data:${img.mime};base64,${img.data}` });
      }
      if (path.endsWith('/detect-surface')) {
        const room = dataUrl(b.room);
        const what = b.surface === 'wall' ? 'the largest visible wall' : 'the visible floor';
        const prompt = `Find ${what} in this photo. Return ONLY JSON like {"corners":[[x,y],[x,y],[x,y],[x,y]]} giving a 4-corner quadrilateral that covers it, in order top-left, top-right, bottom-right, bottom-left, with x and y on a 0-1000 scale of image width and height. Corners may lie outside 0-1000 if the surface runs off the frame.`;
        const json = await gemini(env, env.GEMINI_TEXT_MODEL || 'gemini-flash-latest', [{ text: prompt }, room], false);
        const m = findText(json).join('\n').match(/\{[\s\S]*"corners"[\s\S]*\}/);
        const corners = m && JSON.parse(m[0]).corners;
        if (!Array.isArray(corners) || corners.length !== 4) return send(422, { error: 'Could not find the surface automatically. Drag the four corners instead.' });
        return send(200, { corners: corners.map(([x, y]) => [Number(x) / 1000, Number(y) / 1000]) });
      }
      return send(404, { error: 'Not found' });
    } catch (e) {
      return send(e.status || 500, { error: e.status ? e.message : 'Something broke in the renderer. Try again.' });
    }
  },
};

function dataUrl(u) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(u || '');
  if (!m) throw Object.assign(new Error('Image must be a base64 data URL'), { status: 400 });
  return { mime: m[1], data: m[2] };
}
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
async function gemini(env, model, parts, wantImage, aspect) {
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY };
  const body = { model, input: parts.map((p) => (p.text ? { type: 'text', text: p.text } : { type: 'image', mime_type: p.mime, data: p.data })) };
  if (wantImage) body.response_format = { type: 'image', image_size: '1K', ...(aspect && { aspect_ratio: aspect }) };
  let r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', headers: { ...headers, 'Api-Revision': '2026-05-20' }, body: JSON.stringify(body) });
  let json = await r.json().catch(() => ({}));
  if (!r.ok && (r.status === 404 || r.status === 400)) {
    const gc = { contents: [{ parts: parts.map((p) => (p.text ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } })) }] };
    if (wantImage) gc.generationConfig = { responseModalities: ['TEXT', 'IMAGE'], ...(aspect && { imageConfig: { aspectRatio: aspect } }) };
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers, body: JSON.stringify(gc) });
    json = await r.json().catch(() => ({}));
  }
  if (!r.ok) {
    const msg = json?.error?.message || `Gemini returned ${r.status}`;
    console.log(`Gemini ${model} ${r.status}: ${msg}`);
    if (/free tier is not available|billing/i.test(msg)) throw Object.assign(new Error("Photoreal rendering is not available right now: the shop's Gemini account needs billing turned on. The live preview still works."), { status: 503 });
    if (r.status === 429 || /quota/i.test(msg)) throw Object.assign(new Error('Too many renders right now. Try again in a minute, or use the live preview.'), { status: 503 });
    throw Object.assign(new Error('Gemini could not render this photo. Try again, or use the live preview.'), { status: 502 });
  }
  return json;
}

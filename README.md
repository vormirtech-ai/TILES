# Tilekhana: tile showroom website

Customer site, room visualiser, visit booking and a staff panel with GST billing. Plain Node (v18+), no npm packages.

## Run

```
cd tilekhana
copy .env.example .env      # then fill in ADMIN_PASSWORD and GEMINI_API_KEY
node server.js
```

- Shop: http://localhost:5173
- Staff panel: http://localhost:5173/admin (password from `ADMIN_PASSWORD`; the default is `tilekhana-admin`)

Data is stored in `data/db.json`. Delete that file to start again from `seed.js`.

## What's in it

| Part | What it does |
|---|---|
| Catalogue | Filter by floor/wall, look, finish, price. Each tile shows size, box coverage, stock and a box calculator (adds the wastage % from settings). |
| See it in your room | Sample room, uploaded photo or **live camera**. Drag 4 corners onto the floor or wall and the tile is laid in true perspective, instantly, in the browser (no API cost). Diagonal laying, tile scale, blend with room light. |
| Gemini | **Make it photoreal**: sends the room photo + tile swatch to Gemini's image model and shows a before/after slider. **Find it automatically**: asks a Gemini vision model for the floor/wall corners. Limited per visitor per hour (`RENDERS_PER_HOUR`). |
| Shortlist | Saved tiles with area per tile, a box and price estimate, and **Request a quote** (lands in the staff panel). |
| Book a visit | Showroom visit, site measurement or installation consult. 21-day date strip, hourly slots with per-type capacity, weekly off day, double-booking check, WhatsApp hand-off. |
| Staff panel | Today's schedule, bookings to confirm, quote requests, low stock. Booking status. Orders: edit lines, discount, delivery, CGST+SGST or IGST, **issue invoice** (TK/2026-27/0001 numbering per financial year), record payments (UPI, cash, card…), print a GST tax invoice with the amount in words. Catalogue prices and stock, add tiles. Shop settings. |

## Gemini: important

- Google's pricing page currently lists **no free tier for image output**. The photoreal render needs billing on the key (around $0.03–0.04 per image on `gemini-nano-banana-2.1`). The live perspective preview needs no key and costs nothing.
- The server calls the Interactions API first and falls back to `generateContent`, so older models such as `gemini-2.5-flash-image` also work. Change models in `.env`.
- The key stays on the server and is never sent to the browser.

## Deploy (Render)

GitHub Pages cannot run this site: it needs the Node server for Gemini, bookings and the admin panel.

1. On https://render.com, sign in with GitHub and choose **New > Blueprint**, then pick this repository. `render.yaml` sets everything up.
2. When asked, enter `GEMINI_API_KEY` and a strong `ADMIN_PASSWORD`. These stay on Render and never go into the repo.
3. Every push to `main` redeploys.

On Render's free plan the disk resets on each deploy or restart, so bookings and bills in `data/db.json` are lost. For real use, add a persistent disk mounted at `/opt/render/project/src/data` (paid plan), or move storage to a database.

## Before going live

- Set your real shop name, address, GSTIN, phone and bank details in **Shop settings**.
- **Check the GST rate on tiles with your CA.** The default is 18%, but rates were revised in 2025. You can change it in settings or per bill.
- Replace the drawn tile art with product photos when you have them (add an image field to each tile, then make `TileArt` use it).
- Run behind HTTPS (the camera only works on HTTPS or localhost).

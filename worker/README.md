# Render worker (Gemini for the public site)

GitHub Pages can't hold a secret key, so the public site sends the room photo here. This Cloudflare Worker adds the Gemini key, asks Gemini for the new photo and sends it back. It stores nothing. Cloudflare's free plan allows 100,000 requests a day.

## One-time setup

1. Turn on billing for the Gemini key's Google project: https://aistudio.google.com/billing (image output has no free tier).
2. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up.
3. On the shop computer:

```
cd tilekhana/worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY
```

`deploy` prints the worker address, like `https://tilekhana-render.<your-name>.workers.dev`.

4. Publish that address to the site:

```
cd ..
set RENDER_URL=https://tilekhana-render.<your-name>.workers.dev
node export-catalog.js
git add public/catalog.json
git commit -m "Turn on photoreal render"
git push
```

The "Make it photoreal" button then appears on the public site.

Only `https://vormirtech-ai.github.io` (and localhost) may call the worker. Each visitor gets 15 renders an hour (`RENDERS_PER_HOUR` in `wrangler.toml`).

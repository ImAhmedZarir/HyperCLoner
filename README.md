# HyperCloner

Self-hosted, streaming full-stack website cloner with **Chromium network interception**, recursive CSS/HTML link rewriting, live split-view preview, and one-click ZIP export.

## Features
- **Streaming NDJSON API (`POST /api/clone-stream`)**: Real-time progress updates across `initializing`, `crawling`, `stylesheets`, `scripts`, `assets`, and `bundling`.
- **Dual-Engine Crawler**:
  - **Browser (Full JS/SPA)**: Uses Playwright Chromium network interception (`page.on('response')`) to capture dynamically loaded CSS, JS bundles, fonts, and images.
  - **Auto (Smart Fallback)**: Fast HTTP `fetch` with automatic Chromium fallback on `400/403/429/503`.
  - **Fast HTTP Only**: Lightweight `fetch` + `cheerio` crawler.
- **IDE Workspace**: Project Explorer grouped by Pages, Stylesheets, Scripts, and Assets; Split View / Live Preview / Code Editor; Desktop / Tablet / Mobile viewport toggles; Copy Code & ZIP Download.

## Local Setup

```bash
git clone https://github.com/ImAhmedZarir/HyperCLoner.git
cd HyperCLoner
npm install
npm start
```

Open **http://localhost:3456**.

*(On Linux servers without Edge/Chrome installed, run `npx playwright install chromium` once.)*

## Free Long-Run Hosting Options

Because HyperCloner runs a **Node.js + Express** server with **Playwright (Chromium)** and stores cloned bundles on disk (`clones/`), it requires a container/VPS host rather than static-only hosting (GitHub Pages / Vercel Static).

1. **Oracle Cloud Always Free VPS (Best for 24/7 Free Long-Run)**
   - **Specs**: Up to 4 ARM64 OCPUs + 24 GB RAM free forever.
   - **Setup**: SSH into Ubuntu → install Node.js 22 & Chromium → `git clone` → `npm install` → `pm2 start server.js --name hypercloner`.
2. **Render (`render.com` — Free Web Service)**
   - Connect your GitHub repo `ImAhmedZarir/HyperCLoner`, set Build Command `npm install && npx playwright install chromium`, Start Command `npm start`. *(Note: Free tier sleeps after 15 min of inactivity.)*
3. **Koyeb (`koyeb.com` — Free Nano Instance)**
   - Deploy directly from GitHub with `npm start` (no sleep on paid, or free eco instance).

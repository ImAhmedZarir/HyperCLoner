# HyperCLoner

> Self-hosted, streaming full-stack website cloner with Chromium network interception, recursive CSS/HTML link rewriting, live split-view preview, and one-click ZIP export.

[![GitHub stars](https://img.shields.io/github/stars/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/network/members)
[![GitHub issues](https://img.shields.io/github/issues/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/issues)
[![GitHub license](https://img.shields.io/github/license/ImAhmedZarir/HyperCLoner?style=flat-square)](LICENSE)
[![Open PRs](https://img.shields.io/github/issues-pr/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/pulls)

🌐 **Live website:** https://imahmedzarir.github.io/HyperCLoner/

---

## 🚀 What is HyperCLoner?

HyperCLoner is an open-source, self-hosted website cloner. Give it a URL and it crawls the page, captures its CSS, JavaScript, images, fonts, and other assets using real Chromium network interception, rewrites all links to work locally, and lets you preview the cloned site in a built-in IDE-style workspace with live split-view and one-click ZIP export.

It works as a **dual-engine crawler**:

- **Browser engine** — Playwright Chromium with `page.on('response')` interception for dynamic JS/SPA sites.
- **Auto engine** — Fast HTTP `fetch` with automatic Chromium fallback on `400/403/429/503`.
- **Fast HTTP only** — Lightweight `fetch` + `cheerio` crawler.

---

## ✨ Features

- **Streaming NDJSON API** (`POST /api/clone-stream`) — real-time progress across `initializing`, `crawling`, `stylesheets`, `scripts`, `assets`, and `bundling`.
- **Dual-engine crawler** — Browser (full JS/SPA), Auto (smart fallback), and Fast HTTP-only modes.
- **IDE workspace** — Project Explorer grouped by Pages, Stylesheets, Scripts, and Assets.
- **Live split-view preview** — Desktop / Tablet / Mobile viewport toggles.
- **Code editor** — Copy code and download the whole clone as a ZIP.
- **Docker-ready** — Official `Dockerfile` for container deployment.
- **Open source** — MIT licensed, community-driven.

---

## 📦 Installation

### Requirements

- Node.js 18+
- Chromium (Playwright) — installed automatically on `npm install`

### Local setup

```bash
# Clone the repository
git clone https://github.com/ImAhmedZarir/HyperCLoner.git
cd HyperCLoner

# Install dependencies (installs Chromium via Playwright)
npm install

# Start the server
npm start
```

Open **http://localhost:3456** in your browser.

> On Linux servers without Chrome/Edge installed, run `npx playwright install chromium` once.

### Docker

```bash
docker build -t hypercloner .
docker run -p 3456:3456 hypercloner
```

---

## 🖥️ Usage

Send a cloning job via the streaming API:

```bash
curl -X POST http://localhost:3456/api/clone-stream \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "options": {"maxPages": 15, "maxDepth": 2}}'
```

The server responds with NDJSON progress events until the clone is bundled and ready to preview/download.

---

## 🌍 Deployment (Free Long-Run Hosting)

HyperCLoner runs Node.js + Express with Playwright (Chromium) and stores clones on disk, so it needs a container/VPS host rather than static-only hosting.

| Platform | Notes |
|----------|-------|
| **Oracle Cloud Always Free** | Up to 4 ARM64 OCPUs + 24 GB RAM free forever. Best for 24/7 long-run. |
| **Render** | Free web service. Connect this repo, build `npm install && npx playwright install chromium`, start `npm start`. |
| **Koyeb** | Deploy directly from GitHub with `npm start`. |

---

## 🤝 Contributing

HyperCLoner is an open-source project and we welcome contributions! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct, how to report bugs, and how to submit pull requests.

### Quick start for contributors

```bash
git clone https://github.com/ImAhmedZarir/HyperCLoner.git
cd HyperCLoner
npm install
npm start
```

1. Fork the repo
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

## 🙏 Acknowledgments

- [Express](https://expressjs.com/)
- [Playwright](https://playwright.dev/)
- [Cheerio](https://cheerio.js.org/)
- [Archiver](https://www.archiverjs.com/)

---

Made with ❤️ by [ImAhmedZarir](https://github.com/ImAhmedZarir)

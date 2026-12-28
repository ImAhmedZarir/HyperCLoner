# HyperCLoner

> Self-hosted website cloner. It fetches a page and its assets with Chromium or plain HTTP, rewrites links so the copy works locally, and offers a preview and ZIP export.

[![GitHub stars](https://img.shields.io/github/stars/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/network/members)
[![GitHub issues](https://img.shields.io/github/issues/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/issues)
[![GitHub license](https://img.shields.io/github/license/ImAhmedZarir/HyperCLoner?style=flat-square)](LICENSE)
[![Open PRs](https://img.shields.io/github/issues-pr/ImAhmedZarir/HyperCLoner?style=flat-square)](https://github.com/ImAhmedZarir/HyperCLoner/pulls)

Project page: https://imahmedzarir.github.io/HyperCLoner/

## Authorized use

Use this tool only on websites you own or have permission to copy — for example, your own sites, staging environments, or pages whose license allows reuse. Copying a site does not transfer any rights in its content, design, or code; copyright and the source site's terms of service still apply to anything you download with it. Do not use it to republish someone else's site, bypass access controls or paywalls, or collect data in ways the source site prohibits. You are responsible for how you use the output.

---

## What it does

HyperCLoner is a self-hosted tool that copies a web page and the assets it loads (CSS, JavaScript, images, fonts), rewrites links so the copy works from local files, and lets you preview the result and download it as a ZIP.

It has three fetch modes:

- **Browser** — Playwright Chromium with `page.on('response')` interception, for pages that need JavaScript to render.
- **Auto** — plain HTTP `fetch` first, with Chromium fallback on `400/403/429/503`.
- **Fast HTTP only** — `fetch` + `cheerio`, no browser.

---

## Features

- **Streaming NDJSON API** (`POST /api/clone-stream`) — progress events for `initializing`, `crawling`, `stylesheets`, `scripts`, `assets`, and `bundling`.
- **Three fetch modes** — Browser, Auto, and Fast HTTP only (see above).
- **File browser** — cloned files grouped by Pages, Stylesheets, Scripts, and Assets.
- **Split-view preview** — Desktop / Tablet / Mobile viewport widths.
- **ZIP export** — download the whole clone as one archive.
- **Dockerfile** included for container deployment.
- MIT licensed.

---

## Installation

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

## Usage

Send a cloning job via the streaming API:

```bash
curl -X POST http://localhost:3456/api/clone-stream \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "options": {"maxPages": 15, "maxDepth": 2}}'
```

The server responds with NDJSON progress events until the clone is bundled and ready to preview/download.

---

## Self-hosting notes

HyperCLoner is a Node.js + Express server that drives a headless Chromium (Playwright) and writes clones to disk, so it needs a host that can run a long-lived process with a browser binary — a VPS or a container platform, not static-only hosting. The included `Dockerfile` is the simplest way to run it elsewhere:

```bash
docker build -t hypercloner .
docker run -p 3456:3456 hypercloner
```

Notes for any deployment:

- Set `PORT` if your host assigns one; the server defaults to `3456`.
- Clones are stored on local disk under `clones/`, so use a persistent volume if you need them to survive restarts, and clean the directory up periodically.
- The server has no built-in authentication. Anyone who can reach it can submit URLs for it to fetch. Keep it on a private network, or put it behind your own access control, and do not expose it as a public service. |

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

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

## License

MIT — see [LICENSE](LICENSE). The license covers this tool's code, not the content of any site copied with it.

---

## Acknowledgments

- [Express](https://expressjs.com/)
- [Playwright](https://playwright.dev/)
- [Cheerio](https://cheerio.js.org/)
- [Archiver](https://www.archiverjs.com/)


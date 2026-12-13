const express = require('express');
const cheerio = require('cheerio');
const archiver = require('archiver');
const { chromium } = require('playwright-core');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3456;
const CLONES_DIR = path.join(__dirname, 'clones');

if (!fs.existsSync(CLONES_DIR)) {
  fs.mkdirSync(CLONES_DIR, { recursive: true });
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/preview', express.static(CLONES_DIR));

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1',
};

async function fetchPageWithBrowser(url, baseOrigin, jobDir, urlMap, saveFile, options = {}) {
  let browser;
  const launchAttempts = [
    { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] },
    { channel: 'msedge', headless: true },
    { channel: 'chrome', headless: true },
  ];
  for (const opts of launchAttempts) {
    try {
      browser = await chromium.launch(opts);
      break;
    } catch {}
  }
  if (!browser) {
    throw new Error('No Chromium-based browser (Playwright/Edge/Chrome) found.');
  }
  const captured = { css: 0, js: 0, assets: 0 };
  try {
    const context = await browser.newContext({
      userAgent: DEFAULT_HEADERS['User-Agent'],
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on('response', async (res) => {
      try {
        const status = res.status();
        if (status < 200 || status >= 300) return;
        const resUrl = res.url();
        if (!resUrl.startsWith('http')) return;
        const ct = (res.headers()['content-type'] || '').toLowerCase();
        const rType = res.request().resourceType();

        if (rType === 'document') return;
        if (rType === 'stylesheet' || ct.includes('text/css')) {
          if (options.includeCss === false) return;
          const buf = await res.body();
          const localPath = urlToLocalPath(resUrl, baseOrigin, 'text/css');
          urlMap.set(resUrl, localPath);
          saveFile(localPath, buf);
          captured.css++;
        } else if (rType === 'script' || ct.includes('javascript')) {
          if (options.includeScripts === false) return;
          const buf = await res.body();
          const localPath = urlToLocalPath(resUrl, baseOrigin, 'application/javascript');
          urlMap.set(resUrl, localPath);
          saveFile(localPath, buf);
          captured.js++;
        } else if (
          options.bundleAssets !== false &&
          (rType === 'image' || rType === 'font' || rType === 'media' || ct.includes('image/') || ct.includes('font/'))
        ) {
          const buf = await res.body();
          const localPath = urlToLocalPath(resUrl, baseOrigin, ct);
          urlMap.set(resUrl, localPath);
          saveFile(localPath, buf);
          captured.assets++;
        }
      } catch {}
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const html = await page.content();
    const finalUrl = page.url();
    return { html, finalUrl, captured };
  } finally {
    await browser.close();
  }
}

function sanitizePathSegment(seg) {
  return seg.replace(/[<>:"|?*]/g, '_');
}

function urlToLocalPath(targetUrl, baseOrigin, contentType = '') {
  const u = new URL(targetUrl);
  let pathname = decodeURIComponent(u.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  else if (!path.extname(pathname)) {
    if (contentType.includes('text/html')) pathname += '/index.html';
    else if (contentType.includes('text/css')) pathname += '.css';
    else if (contentType.includes('javascript')) pathname += '.js';
  }
  const cleanParts = pathname
    .split('/')
    .filter(Boolean)
    .map(sanitizePathSegment);

  if (u.origin !== baseOrigin) {
    return path.posix.join('_external', sanitizePathSegment(u.hostname), ...cleanParts);
  }
  if (cleanParts.length === 0) return 'index.html';
  return cleanParts.join('/');
}

function makeRelative(fromFile, toFile) {
  const fromDir = path.posix.dirname(fromFile);
  let rel = path.posix.relative(fromDir === '.' ? '' : fromDir, toFile);
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: DEFAULT_HEADERS,
      redirect: 'follow',
      signal: controller.signal,
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function extractCssUrls(cssText, cssUrl) {
  const urls = new Set();
  const urlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  let match;
  while ((match = urlRegex.exec(cssText)) !== null) {
    const raw = match[2].trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('#')) continue;
    try {
      urls.add(new URL(raw, cssUrl).href);
    } catch {}
  }
  const importRegex = /@import\s+(?:url\(\s*)?(['"])([^'"]+)\1\s*\)?/gi;
  while ((match = importRegex.exec(cssText)) !== null) {
    const raw = match[2].trim();
    if (!raw || raw.startsWith('data:')) continue;
    try {
      urls.add(new URL(raw, cssUrl).href);
    } catch {}
  }
  return Array.from(urls);
}

function rewriteCssUrls(cssText, cssUrl, cssLocalPath, urlMap) {
  let out = cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, raw) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('#')) {
      return full;
    }
    try {
      const abs = new URL(trimmed, cssUrl).href;
      const localTarget = urlMap.get(abs);
      if (localTarget) {
        return `url("${makeRelative(cssLocalPath, localTarget)}")`;
      }
    } catch {}
    return full;
  });

  out = out.replace(/@import\s+(?:url\(\s*)?(['"])([^'"]+)\1\s*\)?/gi, (full, quote, raw) => {
    try {
      const abs = new URL(raw.trim(), cssUrl).href;
      const localTarget = urlMap.get(abs);
      if (localTarget) {
        return `@import url("${makeRelative(cssLocalPath, localTarget)}")`;
      }
    } catch {}
    return full;
  });
  return out;
}

app.post('/api/clone-stream', async (req, res) => {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Transfer-Encoding', 'chunked');

  const send = (obj) => {
    if (!res.writableEnded) {
      res.write(JSON.stringify(obj) + '\n');
    }
  };

  try {
    const { url: rawUrl, options = {} } = req.body || {};
    if (!rawUrl) {
      send({ type: 'error', error: 'Target URL is required.' });
      return res.end();
    }

    let entryUrl;
    try {
      entryUrl = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).href;
    } catch {
      send({ type: 'error', error: 'Invalid target URL.' });
      return res.end();
    }

    const includeCss = options.includeCss !== false;
    const includeScripts = options.includeScripts !== false;
    const bundleAssets = options.bundleAssets !== false;
    const browserMode = options.browserMode || 'auto'; // 'auto' | 'always' | 'off'
    const maxPages = Math.min(Math.max(parseInt(options.maxPages || 15, 10), 1), 100);
    const maxDepth = Math.min(Math.max(parseInt(options.maxDepth || 2, 10), 0), 5);

    const jobId = crypto.randomBytes(6).toString('hex');
    const jobDir = path.join(CLONES_DIR, jobId);
    fs.mkdirSync(jobDir, { recursive: true });

    const baseOrigin = new URL(entryUrl).origin;
    const visitedPages = new Set();
    const pageQueue = [{ url: entryUrl, depth: 0 }];
    const pageData = new Map(); // url -> { html, localPath }
    const cssQueue = new Set();
    const jsQueue = new Set();
    const assetQueue = new Set();
    const urlMap = new Map(); // absUrl -> localPath

    let cssCount = 0;
    let jsCount = 0;
    let assetCount = 0;
    let totalBytes = 0;

    const saveFile = (localPath, buf) => {
      const fullPath = path.join(jobDir, localPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, buf);
      totalBytes += buf.length;
    };

    send({
      type: 'progress',
      phase: 'initializing',
      percent: 4,
      message: `Validating ${entryUrl} and starting crawl...`,
      currentUrl: entryUrl,
      pagesCrawled: 0,
      pagesDiscovered: 1,
      cssCount: 0,
      jsCount: 0,
      assetCount: 0,
    });

    // Phase 1: Crawl HTML pages
    while (pageQueue.length > 0 && visitedPages.size < maxPages) {
      const { url, depth } = pageQueue.shift();
      if (visitedPages.has(url)) continue;
      visitedPages.add(url);

      send({
        type: 'progress',
        phase: 'crawling',
        percent: Math.min(10 + Math.round((visitedPages.size / maxPages) * 40), 50),
        message: `Crawling page ${visitedPages.size} of max ${maxPages}...`,
        currentUrl: url,
        pagesCrawled: visitedPages.size,
        pagesDiscovered: visitedPages.size + pageQueue.length,
        cssCount,
        jsCount,
        assetCount,
      });

      let html = '';
      let finalUrl = url;
      let usedBrowser = browserMode === 'always';

      if (!usedBrowser) {
        try {
          const response = await fetchWithTimeout(url, 15000);
          if (response.ok) {
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
              continue;
            }
            html = await response.text();
            finalUrl = response.url || url;
          } else if ([400, 403, 429, 503].includes(response.status) && browserMode !== 'off') {
            usedBrowser = true;
          } else {
            if (visitedPages.size === 1) {
              send({ type: 'error', error: `HTTP ${response.status} ${response.statusText}` });
              return res.end();
            }
            continue;
          }
        } catch (err) {
          if (browserMode !== 'off') usedBrowser = true;
          else if (visitedPages.size === 1) {
            send({ type: 'error', error: `Failed to fetch entry URL: ${err.message}` });
            return res.end();
          }
        }
      }

      if (usedBrowser) {
        send({
          type: 'progress',
          phase: 'crawling',
          percent: Math.min(12 + Math.round((visitedPages.size / maxPages) * 40), 50),
          message: `Rendering & intercepting network via Chromium for ${url}...`,
          currentUrl: url,
          pagesCrawled: visitedPages.size,
          pagesDiscovered: visitedPages.size + pageQueue.length,
          cssCount,
          jsCount,
          assetCount,
        });
        try {
          const bRes = await fetchPageWithBrowser(url, baseOrigin, jobDir, urlMap, saveFile, {
            includeCss,
            includeScripts,
            bundleAssets,
          });
          html = bRes.html;
          finalUrl = bRes.finalUrl;
          cssCount += bRes.captured.css;
          jsCount += bRes.captured.js;
          assetCount += bRes.captured.assets;
        } catch (bErr) {
          if (visitedPages.size === 1) {
            send({ type: 'error', error: `Browser engine failed: ${bErr.message}` });
            return res.end();
          }
          continue;
        }
      }

      totalBytes += Buffer.byteLength(html, 'utf8');
      const localPath = urlToLocalPath(finalUrl, baseOrigin, 'text/html');
      urlMap.set(url, localPath);
      if (finalUrl) urlMap.set(finalUrl, localPath);
      pageData.set(url, { html, localPath, finalUrl });

      const $ = cheerio.load(html);

      // Discover internal links
      if (depth < maxDepth) {
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href');
          if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
          try {
            const abs = new URL(href, finalUrl);
            abs.hash = '';
            if (abs.origin === baseOrigin && !visitedPages.has(abs.href)) {
              pageQueue.push({ url: abs.href, depth: depth + 1 });
            }
          } catch {}
        });
      }

      // Discover CSS
      if (includeCss) {
        $('link[rel="stylesheet"][href], link[as="style"][href]').each((_, el) => {
          const href = $(el).attr('href');
          if (!href) return;
          try {
            cssQueue.add(new URL(href, finalUrl).href);
          } catch {}
        });
      }

      // Discover JS (including modulepreload / preload as=script)
      if (includeScripts) {
        $('script[src], link[rel="modulepreload"][href], link[rel="preload"][as="script"][href]').each((_, el) => {
          const src = $(el).attr('src') || $(el).attr('href');
          if (!src) return;
          try {
            jsQueue.add(new URL(src, finalUrl).href);
          } catch {}
        });
      }

      // Discover Assets
      if (bundleAssets) {
        $('img[src], source[src], video[src], audio[src], video[poster], link[rel*="icon"][href]').each((_, el) => {
          const raw = $(el).attr('src') || $(el).attr('poster') || $(el).attr('href');
          if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;
          try {
            assetQueue.add(new URL(raw, finalUrl).href);
          } catch {}
        });
        $('img[srcset], source[srcset]').each((_, el) => {
          const srcset = $(el).attr('srcset');
          if (!srcset) return;
          srcset.split(',').forEach((part) => {
            const candidate = part.trim().split(/\s+/)[0];
            if (candidate && !candidate.startsWith('data:')) {
              try {
                assetQueue.add(new URL(candidate, finalUrl).href);
              } catch {}
            }
          });
        });
      }
    }

    // Phase 2: Download CSS & extract nested assets (skip already-captured)
    const downloadedCss = new Map(); // absUrl -> { text, localPath }
    const cssList = Array.from(cssQueue);
    for (let i = 0; i < cssList.length; i++) {
      const cssUrl = cssList[i];
      try {
        const r = await fetchWithTimeout(cssUrl, 12000);
        if (!r.ok) continue;
        const text = await r.text();
        const localPath = urlToLocalPath(cssUrl, baseOrigin, 'text/css');
        urlMap.set(cssUrl, localPath);
        downloadedCss.set(cssUrl, { text, localPath });
        cssCount++;
        if (bundleAssets) {
          for (const assetUrl of extractCssUrls(text, cssUrl)) {
            if (assetUrl.endsWith('.css')) {
              if (!cssList.includes(assetUrl)) cssList.push(assetUrl);
            } else {
              assetQueue.add(assetUrl);
            }
          }
        }
      } catch {}
      send({
        type: 'progress',
        phase: 'stylesheets',
        percent: 55 + Math.round(((i + 1) / Math.max(cssList.length, 1)) * 15),
        message: `Downloaded ${cssCount} of ${cssList.length} stylesheets...`,
        currentUrl: cssUrl,
        pagesCrawled: pageData.size,
        pagesDiscovered: pageData.size + pageQueue.length,
        cssCount,
        jsCount,
        assetCount,
      });
    }

    // Phase 3: Download JS (including ES module relative imports)
    const jsList = Array.from(jsQueue);
    const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+\.js)['"]/g;
    for (let i = 0; i < jsList.length; i++) {
      const jsUrl = jsList[i];
      try {
        const r = await fetchWithTimeout(jsUrl, 12000);
        if (!r.ok) continue;
        const text = await r.text();
        const localPath = urlToLocalPath(jsUrl, baseOrigin, 'application/javascript');
        urlMap.set(jsUrl, localPath);
        saveFile(localPath, Buffer.from(text, 'utf8'));
        jsCount++;
        let m;
        while ((m = importRegex.exec(text)) !== null) {
          try {
            const depUrl = new URL(m[1], jsUrl).href;
            if (!jsQueue.has(depUrl)) {
              jsQueue.add(depUrl);
              jsList.push(depUrl);
            }
          } catch {}
        }
      } catch {}
      send({
        type: 'progress',
        phase: 'scripts',
        percent: 70 + Math.round(((i + 1) / Math.max(jsList.length, 1)) * 12),
        message: `Downloaded ${jsCount} of ${jsList.length} JavaScript files...`,
        currentUrl: jsUrl,
        pagesCrawled: pageData.size,
        pagesDiscovered: pageData.size + pageQueue.length,
        cssCount,
        jsCount,
        assetCount,
      });
    }

    // Phase 4: Download Assets
    const assetList = Array.from(assetQueue);
    for (let i = 0; i < assetList.length; i++) {
      const assetUrl = assetList[i];
      try {
        const r = await fetchWithTimeout(assetUrl, 12000);
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        const ct = r.headers.get('content-type') || '';
        const localPath = urlToLocalPath(assetUrl, baseOrigin, ct);
        urlMap.set(assetUrl, localPath);
        saveFile(localPath, buf);
        assetCount++;
      } catch {}
      if (i % 3 === 0 || i === assetList.length - 1) {
        send({
          type: 'progress',
          phase: 'assets',
          percent: 82 + Math.round(((i + 1) / Math.max(assetList.length, 1)) * 10),
          message: `Downloaded ${assetCount} of ${assetList.length} assets...`,
          currentUrl: assetUrl,
          pagesCrawled: pageData.size,
          pagesDiscovered: pageData.size + pageQueue.length,
          cssCount,
          jsCount,
          assetCount,
        });
      }
    }

    // Phase 5: Rewrite CSS & HTML links
    send({
      type: 'progress',
      phase: 'bundling',
      percent: 95,
      message: `Rewriting links across ${pageData.size} pages and bundling...`,
      currentUrl: entryUrl,
      pagesCrawled: pageData.size,
      pagesDiscovered: pageData.size,
      cssCount,
      jsCount,
      assetCount,
    });

    for (const [cssUrl, { text, localPath }] of downloadedCss.entries()) {
      const rewritten = rewriteCssUrls(text, cssUrl, localPath, urlMap);
      saveFile(localPath, Buffer.from(rewritten, 'utf8'));
    }

    for (const [, { html, localPath, finalUrl }] of pageData.entries()) {
      const $ = cheerio.load(html);
      const rewriteAttr = (selector, attr) => {
        $(selector).each((_, el) => {
          const val = $(el).attr(attr);
          if (!val || val.startsWith('data:') || val.startsWith('blob:') || val.startsWith('#') || val.startsWith('mailto:') || val.startsWith('javascript:')) return;
          try {
            const abs = new URL(val, finalUrl);
            abs.hash = '';
            const target = urlMap.get(abs.href);
            if (target) {
              $(el).attr(attr, makeRelative(localPath, target));
            }
          } catch {}
        });
      };

      rewriteAttr('a[href]', 'href');
      rewriteAttr('link[href]', 'href');
      rewriteAttr('script[src]', 'src');
      rewriteAttr('img[src]', 'src');
      rewriteAttr('source[src]', 'src');
      rewriteAttr('video[src]', 'src');
      rewriteAttr('video[poster]', 'poster');
      rewriteAttr('audio[src]', 'src');

      saveFile(localPath, Buffer.from($.html(), 'utf8'));
    }

    const entryLocal = urlMap.get(entryUrl) || 'index.html';
    send({
      type: 'complete',
      result: {
        jobId,
        entryUrl,
        previewUrl: `/preview/${jobId}/${entryLocal}`,
        downloadUrl: `/api/download/${jobId}`,
        pagesCrawled: pageData.size,
        cssCount,
        jsCount,
        assetCount,
        totalBytes,
        files: Array.from(new Set(urlMap.values())).sort().map((f) => {
          let size = 0;
          try { size = fs.statSync(path.join(jobDir, f)).size; } catch {}
          return { path: f, size };
        }),
      },
    });
    res.end();
  } catch (err) {
    send({ type: 'error', error: err.message || 'Internal cloner error' });
    res.end();
  }
});

app.get('/api/file/:jobId/*', (req, res) => {
  const jobId = req.params.jobId.replace(/[^a-f0-9]/gi, '');
  const relPath = req.params[0] || '';
  const fullPath = path.join(CLONES_DIR, jobId, relPath);
  if (!fullPath.startsWith(path.join(CLONES_DIR, jobId)) || !fs.existsSync(fullPath)) {
    return res.status(404).send('File not found');
  }
  res.sendFile(fullPath);
});

app.get('/api/download/:jobId', (req, res) => {
  const jobId = req.params.jobId.replace(/[^a-f0-9]/gi, '');
  const jobDir = path.join(CLONES_DIR, jobId);
  if (!fs.existsSync(jobDir)) {
    return res.status(404).json({ error: 'Clone job not found' });
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="clone-${jobId}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (err) => res.status(500).end(err.message));
  archive.pipe(res);
  archive.directory(jobDir, false);
  archive.finalize();
});

app.listen(PORT, () => {
  console.log(`HyperCloner running at http://localhost:${PORT}`);
});

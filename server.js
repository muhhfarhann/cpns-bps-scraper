import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrapeAll } from './scraper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const CACHE_FILE = path.join(__dirname, 'data', 'cache.json');
const PORT = Number(process.env.PORT) || 3210;
const TTL_MS = 10 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

let cache = null;
let cacheLoaded = false;
let inflight = null;

async function loadCache() {
  try {
    return JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

async function saveCache(data) {
  await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(data), 'utf8');
}

async function getData(force = false) {
  if (!cacheLoaded) {
    cache = await loadCache();
    cacheLoaded = true;
  }
  const fresh = cache && Date.now() - Date.parse(cache.generatedAt) < TTL_MS;
  if (!force && fresh && cache.errors?.length === 0) return cache;
  if (!force && fresh && cache.pelamar?.tersedia) return cache;

  if (!inflight) {
    inflight = scrapeAll()
      .then(async (data) => {
        if (data.formasi) {
          cache = data;
          await saveCache(data);
          return data;
        }
        // Semua sumber gagal: pakai cache lama bila ada.
        if (cache) return { ...cache, errors: [...(cache.errors || []), ...data.errors] };
        return data;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 - Tidak ditemukan');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/data' && req.method === 'GET') {
      const force = url.searchParams.get('refresh') === '1';
      const data = await getData(force);
      return sendJson(res, 200, data);
    }
    if (url.pathname === '/api/scrape' && req.method === 'POST') {
      const data = await getData(true);
      return sendJson(res, 200, data);
    }
    if (url.pathname === '/api/formasi' && req.method === 'GET') {
      const data = await getData(false);
      return sendJson(res, 200, { generatedAt: data.generatedAt, rows: data.formasi?.rows || [] });
    }
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Endpoint tidak ditemukan' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' }).end('Method Not Allowed');
      return;
    }
    await serveStatic(res, decodeURIComponent(url.pathname));
  } catch (err) {
    console.error('[error]', err);
    sendJson(res, 500, { error: err.message || 'Kesalahan server' });
  }
});

server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});

// Refresh data otomatis di background setiap TTL.
setInterval(() => {
  getData(true).catch(() => {});
}, TTL_MS);

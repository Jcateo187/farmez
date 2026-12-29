/**
 * FarmEZ — Fast Async Local Static Server (Zero Dependencies, Cloud Firebase + Supabase Backend)
 *
 * Usage:
 *   node server.js          (default http://localhost:8000)
 *   PORT=3000 node server.js
 *
 * Features:
 *   - Concurrent async I/O (serves parallel ES modules, CSS, and images fast)
 *   - Smart HTTP caching: immutable cache for media & ?v= versioned files,
 *     fast ETag/304 validation for unversioned local JS/CSS, no-cache for HTML & sw.js
 *   - Friendly redirects from legacy flat URLs (e.g. /Client_login.html -> /client/login.html)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8000;
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html':  'text/html; charset=utf-8',
  '.css':   'text/css; charset=utf-8',
  '.js':    'application/javascript; charset=utf-8',
  '.mjs':   'application/javascript; charset=utf-8',
  '.json':  'application/json; charset=utf-8',
  '.svg':   'image/svg+xml',
  '.png':   'image/png',
  '.jpg':   'image/jpeg',
  '.jpeg':  'image/jpeg',
  '.webp':  'image/webp',
  '.gif':   'image/gif',
  '.ico':   'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff':  'font/woff',
  '.txt':   'text/plain; charset=utf-8',
};

const MEDIA_EXTS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff2', '.woff']);

const LEGACY_REDIRECTS = {
  '/Client_login.html':              '/client/login.html',
  '/Client_Registration.html':       '/client/register.html',
  '/Client_Dashboard.html':          '/client/pending.html',
  '/Client_Verified_Dashboard.html': '/client/dashboard.html',
  '/Forgot_Password_Client.html':    '/client/forgot-password.html',
  '/Agency_login.html':              '/agency/login.html',
  '/Agency_registration.html':       '/agency/register.html',
  '/Agency_Dashboard.html':          '/agency/pending.html',
  '/Agency_Verified_Dashboard.html': '/agency/dashboard.html',
  '/Forgot_Password_Agency.html':    '/agency/forgot-password.html',
  '/Admin_login.html':               '/admin/login.html',
  '/admin.html':                     '/admin/dashboard.html',
  '/Super_Admin_login.html':         '/super-admin/login.html',
  '/Super_Admin.html':               '/super-admin/dashboard.html',
};

function sendError(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(message);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'Method Not Allowed');
  }

  let parsed;
  try {
    parsed = new URL(req.url, `http://${HOST}:${PORT}`);
  } catch (e) {
    return sendError(res, 400, 'Bad Request');
  }

  let pathname = decodeURIComponent(parsed.pathname);

  // Legacy bookmark redirects
  if (pathname === '/Forgot_Password.html') {
    const role = parsed.searchParams.get('role');
    const email = parsed.searchParams.get('email');
    const q = email ? `?email=${encodeURIComponent(email)}` : '';
    const dest = role === 'agency'
      ? `/agency/forgot-password.html${q}`
      : role === 'client'
        ? `/client/forgot-password.html${q}`
        : '/index.html';
    res.writeHead(302, { Location: dest });
    return res.end();
  }
  if (LEGACY_REDIRECTS[pathname]) {
    const dest = LEGACY_REDIRECTS[pathname] + (parsed.search || '');
    res.writeHead(302, { Location: dest });
    return res.end();
  }

  if (pathname === '/' || pathname === '') pathname = '/index.html';
  else if (pathname.endsWith('/')) pathname += 'index.html';

  const safePath = path.normalize(path.join(ROOT, pathname));
  if (!safePath.startsWith(ROOT)) {
    return sendError(res, 403, 'Forbidden');
  }

  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      return sendError(res, 404, `Not Found: ${pathname}`);
    }

    const ext = path.extname(safePath).toLowerCase();
    const base = path.basename(safePath);
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = `"${crypto.createHash('md5').update(`${safePath}|${stat.mtimeMs}|${stat.size}`).digest('hex')}"`;

    const isNoCache = ext === '.html' || base === 'sw.js';
    const hasVersion = parsed.searchParams.has('v');

    let cacheControl;
    if (isNoCache) cacheControl = 'no-cache, must-revalidate';
    else if (MEDIA_EXTS.has(ext)) cacheControl = 'public, max-age=2592000';
    else if (hasVersion) cacheControl = 'public, max-age=604800, immutable';
    else cacheControl = 'no-cache, must-revalidate';

    res.setHeader('Content-Type', mime);
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Cache-Control', cacheControl);

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304);
      return res.end();
    }

    res.writeHead(200, { 'Content-Length': stat.size });
    if (req.method === 'HEAD') return res.end();

    fs.createReadStream(safePath).pipe(res);
  });
});

let activePort = PORT;
const explicitPort = Boolean(process.env.PORT);

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE' && !explicitPort && activePort < PORT + 20) {
    const busyPort = activePort;
    activePort += 1;
    console.warn(`  Port ${busyPort} is already in use — trying http://localhost:${activePort}/ ...`);
    server.listen(activePort, HOST);
    return;
  }
  console.error(`\n  Could not start FarmEZ on ${HOST}:${activePort} (${err.code || err.message}).\n`);
  process.exit(1);
});

server.listen(activePort, HOST, () => {
  console.log(`\n  FarmEZ running at http://localhost:${activePort}/`);
  console.log(`  Client:      http://localhost:${activePort}/client/login.html`);
  console.log(`  Agency:      http://localhost:${activePort}/agency/login.html`);
  console.log(`  Admin:       http://localhost:${activePort}/admin/login.html`);
  console.log(`  Super Admin: http://localhost:${activePort}/super-admin/login.html`);
  console.log(`  Design Sys:  http://localhost:${activePort}/tools/design-system.html\n`);
});

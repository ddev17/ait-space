const http = require('http');
const httpProxy = require('http-proxy');
const { URL } = require('url');
const fs = require('fs');
const path = require('path');

const proxy = httpProxy.createProxyServer({
  xfwd: true,
  secure: false,
  ws: true,
});

const PROXY_PORT = 8888;
const PUBLIC_DIR = path.resolve(__dirname, 'prod/public');
const OVERRIDE_FILES = new Set(['/config.json', '/branding.json']);

const HTTP_ROUTES = [
  { prefix: '/account', target: 'http://huly.local:3000', rewrite: true },
  { prefix: '/api/webhook', target: 'http://huly.local:3500', rewrite: false },
  { prefix: '/api/v1/', target: 'http://huly.local:3500', rewrite: false },
  { prefix: '/files', target: 'http://huly.local:4030', rewrite: true },
  { prefix: '/rekoni', target: 'http://huly.local:4004', rewrite: true },
  { prefix: '/export', target: 'http://huly.local:4009', rewrite: true },
  { prefix: '/stream', target: 'http://huly.local:1080', rewrite: true },
  { prefix: '/hulylake', target: 'http://huly.local:8096', rewrite: true },
  { prefix: '/preview', target: 'http://huly.local:4040', rewrite: true },
  { prefix: '/analytics', target: 'http://huly.local:4017', rewrite: true },
];

const WS_ROUTES = [
  { prefix: '/collaborator', target: 'http://huly.local:3078', rewrite: true },
  { prefix: '/transactor', target: 'http://huly.local:3332', rewrite: true },
];

const FRONT_TARGET = 'http://huly.local:8087';
const TRANSACTOR_TARGET = 'http://huly.local:3332';

const fileCache = {};
function serveLocalFile(res, filePath) {
  try {
    const stat = fs.statSync(filePath);
    const cached = fileCache[filePath];
    if (cached && cached.mtime === stat.mtimeMs) {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(cached.data);
      return true;
    }
    const data = fs.readFileSync(filePath, 'utf8');
    fileCache[filePath] = { data, mtime: stat.mtimeMs };
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

proxy.on('error', (err, req, res) => {
  console.error(`[ERROR] ${req.method} ${req.url}: ${err.message}`);
  if (res && typeof res.writeHead === 'function') {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('Bad Gateway');
  }
});

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, 'http://localhost');
  const pathname = parsed.pathname;

  if (OVERRIDE_FILES.has(pathname)) {
    const localFile = path.join(PUBLIC_DIR, pathname);
    if (serveLocalFile(res, localFile)) {
      console.log(`[FILE]  ${pathname} -> local`);
      return;
    }
  }

  for (const route of HTTP_ROUTES) {
    if (pathname.startsWith(route.prefix)) {
      if (route.rewrite) {
        const rest = pathname.slice(route.prefix.length) || '/';
        const search = parsed.search || '';
        req.url = rest + search;
      }
      console.log(`[HTTP]  ${pathname} -> ${route.target}${req.url}`);
      proxy.web(req, res, { target: route.target });
      return;
    }
  }

  proxy.web(req, res, { target: FRONT_TARGET });
});

server.on('upgrade', (req, socket, head) => {
  const parsed = new URL(req.url, 'http://localhost');
  const pathname = parsed.pathname;

  for (const route of WS_ROUTES) {
    if (pathname.startsWith(route.prefix)) {
      if (route.rewrite) {
        const rest = pathname.slice(route.prefix.length) || '/';
        const search = parsed.search || '';
        req.url = rest + search;
      }
      console.log(`[WS]    ${pathname} -> ${route.target}`);
      proxy.ws(req, socket, head, { target: route.target, ws: true });
      return;
    }
  }

  console.log(`[WS]    ${pathname} -> transactor`);
  proxy.ws(req, socket, head, { target: TRANSACTOR_TARGET, ws: true });
});

server.listen(PROXY_PORT, '127.0.0.1', () => {
  console.log(`Reverse proxy on :${PROXY_PORT}`);
  for (const r of HTTP_ROUTES) console.log(`  ${r.prefix}/* -> ${r.target}/* (rewrite=${r.rewrite})`);
  for (const r of WS_ROUTES) console.log(`  ${r.prefix} (ws) -> ${r.target} (rewrite=${r.rewrite})`);
  console.log(`  /* -> ${FRONT_TARGET}`);
  console.log(`  [OVERRIDE] config.json, branding.json`);
});

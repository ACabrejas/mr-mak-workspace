import http from 'node:http';
import { once } from 'node:events';
import { secret } from '../util.mjs';
import { themeDashboard } from './theme.mjs';

// Never put the upstream credentials in a webview, URL, session record or child environment.
export async function gateway(handler) {
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const deny = (status = 403) => {
      if (!res.headersSent) res.writeHead(status);
      res.end();
    };
    if (req.headers.host !== new URL(server.origin).host || !/^\/[^/\\]/.test(req.url)) return deny();
    handler(req, res, new URL(req.url, server.origin), deny).catch(() => deny(503));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  server.origin = 'http://127.0.0.1:' + server.address().port;
  server.dispose = () => { server.close(); server.closeAllConnections(); };
  return server;
}

export function relay(req, res, url, upstream, token, human) {
  const headers = {};
  for (const key of ['content-type', 'content-length', 'range', 'if-none-match', 'idempotency-key']) {
    if (req.headers[key]) headers[key] = req.headers[key];
  }
  if (token) headers['x-msgboard-token'] = token;
  const remote = http.request(upstream + url.pathname + url.search, { headers, method: req.method, timeout: 95000 }, reply => {
    if (reply.statusCode < 300 && req.method === 'POST' && /^\/v1\/(channels\/\d+\/messages|tasks\/items\/\d+\/actions)$/.test(url.pathname)) human?.();
    for (const key of ['content-type', 'content-disposition', 'content-range', 'etag', 'accept-ranges']) {
      if (reply.headers[key]) res.setHeader(key, reply.headers[key]);
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.writeHead(reply.statusCode);
    reply.on('error', () => res.destroy()).pipe(res);
  });
  remote.on('timeout', () => remote.destroy());
  remote.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  res.on('close', () => remote.destroy());
  req.pipe(remote);
}

// Each board gets its own origin. Single-use tickets come only from the authenticated desktop API.
export async function dashboard(board, parent, human) {
  const tickets = new Map(), grants = new Map();
  const server = await gateway(async (req, res, url, deny) => {
    if (board.config.mode === 'disabled') return deny();
    if (req.headers.origin && req.headers.origin !== server.origin) return deny();
    const now = Date.now();
    for (const map of [tickets, grants]) for (const [k, until] of map) if (until <= now) map.delete(k);
    if (url.pathname === '/embed' && req.method === 'GET') {
      if (url.searchParams.get('embed') !== parent || !tickets.delete(url.searchParams.get('ticket'))) return deny();
      const page = await fetch(board.upstream + '/embed', { signal: AbortSignal.timeout(8000) });
      const html = await page.text();
      const marker = 'token: store.get("token")';
      if (!page.ok || !html.includes(marker)) return deny(502);
      const grant = secret();
      grants.set(grant, now + 86400000);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors " + parent);
      const themed = await themeDashboard(html, parent, url.searchParams.get('makTheme'));
      return res.end(themed.replace(marker, 'token: ' + JSON.stringify(grant)));
    }
    // Serve only the packaged font assets on the iframe's own origin.
    if (req.method === 'GET' && /^\/mak-fonts\/(fonts\.css|font-[a-f0-9]{16}\.woff2)$/.test(url.pathname)) {
      return relay(req, res, new URL(url.pathname.replace('/mak-fonts/', '/fonts/'), parent), parent);
    }
    if (/^\/(fonts|icons)\/[\w.-]+$|^\/manifest\.webmanifest$/.test(url.pathname) && req.method === 'GET') return relay(req, res, url, board.upstream);
    const grant = req.headers['x-msgboard-token'];
    if (!grants.has(grant) || !url.pathname.startsWith('/v1/')) return deny();
    grants.set(grant, now + 86400000);
    relay(req, res, url, board.upstream, board.operator, human);
  });
  server.ticket = () => {
    const ticket = secret();
    tickets.set(ticket, Date.now() + 60000);
    return server.origin + '/embed?' + new URLSearchParams({ ticket, embed: parent });
  };
  return server;
}

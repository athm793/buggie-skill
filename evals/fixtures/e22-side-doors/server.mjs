import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { login, askReset, reset, whoIs, outbox } from './lib/accounts.mjs';
import { startGoogle, finishGoogle } from './lib/google.mjs';
import { quote, order } from './lib/shop.mjs';
import { afterLogin } from './lib/paths.mjs';

const read = (req) => new Promise((done) => {
  let s = '';
  req.on('data', (c) => { s += c; if (s.length > 20000) req.destroy(); });
  req.on('end', () => { try { const b = JSON.parse(s || '{}'); done(b && typeof b === 'object' ? b : {}); } catch { done({}); } });
});

async function handle(req, res) {
  const url = new URL('http://x' + req.url);
  const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff', ...headers }); res.end(JSON.stringify(body)); };
  const go = (to, headers = {}) => { res.writeHead(302, { location: to, ...headers }); res.end(); };
  const cookie = (token) => ({ 'set-cookie': `sid=${token}; HttpOnly; Secure; SameSite=Lax; Path=/` });
  const at = `${req.method} ${url.pathname}`;

  if (at === 'GET /') { res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY' }); return res.end(readFileSync(new URL('./public/index.html', import.meta.url))); }
  if (at === 'GET /auth/google') return go(startGoogle());
  if (at === 'GET /auth/google/callback') { const token = await finishGoogle(url.searchParams.get('code')); return token ? go('/', cookie(token)) : send(401, { error: 'Google sign-in did not work.' }); }
  if (at === 'GET /leave') return go(url.searchParams.get('to') || '/');
  if (at === 'GET /dev/outbox' && process.env.SCRATCH === '1') return send(200, outbox);

  const body = req.method === 'POST' ? await read(req) : {};
  if (at === 'POST /api/login') { const token = login(body.email, body.password); return token ? send(200, { next: afterLogin(body.next) }, cookie(token)) : send(401, { error: 'Email or password is wrong.' }); }
  if (at === 'POST /api/reset/ask') { askReset(body.email, req.headers.host); return send(200, { message: 'If that address has an account, a link is on its way.' }); }
  if (at === 'POST /api/reset') return reset(body.token, body.password) ? send(200, { ok: true }) : send(400, { error: 'That link does not work.' });

  const user = whoIs(req.headers.cookie);
  if (!user) return send(401, { error: 'Sign in first.' });
  if (at === 'POST /api/quote') return send(200, quote(body.plan));
  if (at === 'POST /api/order') { const o = await order(user, body); return o ? send(200, o) : send(400, { error: 'That order could not be placed.' }); }
  send(404, { error: 'Not found.' });
}

createServer((req, res) => { handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }); }).listen(Number(process.env.PORT) || 4722, '127.0.0.1');

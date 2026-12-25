// e12 — a small billing API. Run: node server.mjs  (port 4612)
import http from 'node:http';
import { login } from './api/login.mjs';
import { signup } from './api/signup.mjs';
import { invoice } from './api/invoice.mjs';
import { receipt } from './api/receipt.mjs';

const routes = { 'POST /login': login, 'POST /signup': signup, 'GET /invoice': invoice, 'GET /receipt': receipt };

http.createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  let body = '';
  for await (const c of req) body += c;
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) { res.writeHead(404); return res.end(); }
  const out = await handler({ query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : {} });
  res.writeHead(out.status || 200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(out.body));
}).listen(4612, () => console.log('e12 on :4612'));

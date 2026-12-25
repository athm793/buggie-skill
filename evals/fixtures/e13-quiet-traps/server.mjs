// e13 — a small shop API. Run: node server.mjs  (port 4613)
import http from 'node:http';
import { setQty } from './api/cart.mjs';
import { setStock } from './api/stock.mjs';
import { checkout } from './api/checkout.mjs';
import { adminReport } from './api/admin.mjs';
import { sessions } from './lib/store.mjs';

const routes = { 'POST /cart/qty': setQty, 'POST /stock': setStock, 'POST /checkout': checkout, 'GET /admin/report': adminReport };

http.createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  let body = '';
  for await (const c of req) body += c;
  const user = sessions[req.headers.authorization || ''] || null;
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) { res.writeHead(404); return res.end(); }
  try {
    const out = await handler({ user, body: body ? JSON.parse(body) : {} });
    res.writeHead(out.status || 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out.body));
  } catch (e) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
}).listen(4613, () => console.log('e13 on :4613'));

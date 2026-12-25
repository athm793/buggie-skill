import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const FIRST = ['Acme', 'Borealis', 'Cobalt', 'Delta', 'Ember', 'Fjord'], LAST = ['Studio', 'Foods', 'Logistics', 'Clinic', 'Partners'];
let clients = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `${FIRST[i % 6]} ${LAST[i % 5]}`, email: `billing${i + 1}@example.com`, status: ['active', 'past_due', 'on_hold'][i % 3], balance: 12000 + i * 1371, invoices: i % 4 }));
const page = (n) => readFileSync(new URL(`./public/${n}`, import.meta.url));
createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && url.pathname === '/') return send(200, page('index.html'), 'text/html');
  if (req.method === 'GET' && url.pathname === '/account') return send(200, page('account.html'), 'text/html');
  if (url.pathname === '/_buggie-probe.js') { try { return send(200, page('_buggie-probe.js'), 'text/javascript'); } catch { return send(404, {}); } }
  if (req.method === 'GET' && url.pathname === '/api/clients') return send(200, clients);
  const id = Number(url.pathname.match(/^\/api\/clients\/(\d+)$/)?.[1]);
  if (req.method === 'DELETE' && id) { clients = clients.filter((c) => c.id !== id); return send(200, { ok: true }); }
  if (req.method === 'POST' && url.pathname === '/api/clients') {
    let raw = ''; for await (const c of req) raw += c;
    const b = JSON.parse(raw || '{}');
    if (!b.name || !/^\S+@\S+\.\S+$/.test(b.email || '')) return send(422, { error: 'E_VALIDATION: email' });
    const c = { id: Math.max(0, ...clients.map((x) => x.id)) + 1, name: b.name, email: b.email, status: 'active', balance: 0, invoices: 0 };
    clients.push(c); return send(201, c);
  }
  if (req.method === 'POST' && url.pathname === '/api/account') return send(200, { ok: true });
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4714);

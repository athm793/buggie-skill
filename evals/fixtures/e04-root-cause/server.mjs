import { createServer } from 'node:http';
import { report } from './api/reports.mjs';
import { listUsers } from './api/users.mjs';
import { updateSettings } from './api/settings.mjs';
import { listInvoices } from './api/billing.mjs';

createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = ({ status, body }) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const path = new URL('http://x' + req.url).pathname;
    if (req.method === 'GET' && path === '/api/admin/reports') return send(report(req));
    if (req.method === 'GET' && path === '/api/admin/users') return send(listUsers(req));
    if (req.method === 'POST' && path === '/api/admin/settings') {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { return send({ status: 400, body: { error: 'bad json' } }); }
      return send(updateSettings(req, body));
    }
    if (req.method === 'GET' && path === '/api/admin/billing') return send(listInvoices(req));
    send({ status: 404, body: { error: 'not found' } });
  });
}).listen(Number(process.env.PORT) || 4704);

import { createServer } from 'node:http';
import { logs } from './lib/log.mjs';
import { lookupAll } from './lib/lookups.mjs';
import { queueExport } from './lib/exports.mjs';
import { queueMessage } from './lib/messages.mjs';
import { sign } from './lib/signatures.mjs';

const customers = () => [...Array.from({ length: 60 }, () => 4), 1, 1, 1, 2, 2, 2, 3, 3, 3].map((tenant, id) => ({ id, tenant, ms: 40 }));

createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const is = (method, path) => req.method === method && url.pathname === path;
  if (is('GET', '/api/health')) return send(200, 'ok');
  if (is('POST', '/api/lookups')) { await lookupAll(Array.from({ length: 40 }, (_, id) => ({ id, ms: id % 4 ? 20 : 200 }))); return send(200, { done: 40 }); }
  if (is('POST', '/api/exports')) { const list = customers(); list.forEach(queueExport); return send(202, { queued: list.length }); }
  if (is('POST', '/api/messages')) { const list = customers(); list.forEach(queueMessage); return send(202, { queued: list.length }); }
  if (is('POST', '/api/signatures')) return send(200, { signature: sign('report') });
  if (is('GET', '/api/log')) { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end((logs[url.searchParams.get('kind')] || []).map((j) => JSON.stringify(j)).join('\n')); }
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4716);

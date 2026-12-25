import { createServer } from 'node:http';
import { listClients, deleteClient } from './lib/clients.mjs';
import { listTasks } from './lib/tasks.mjs';

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

createServer((req, res) => {
  const url = new URL('http://x' + req.url);
  if (req.method === 'GET' && url.pathname === '/api/clients') return json(res, 200, listClients());
  if (req.method === 'GET' && url.pathname === '/api/tasks') return json(res, 200, listTasks());
  const m = url.pathname.match(/^\/api\/clients\/(\d+)$/);
  if (req.method === 'DELETE' && m) {
    return deleteClient(Number(m[1])) ? json(res, 204, {}) : json(res, 404, { error: 'not found' });
  }
  json(res, 404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4702);

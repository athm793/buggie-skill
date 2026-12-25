import { createServer } from 'node:http';
import { searchAll } from './lib/search.mjs';
import { logoJob } from './lib/logos.mjs';
import { findAll } from './lib/addresses.mjs';
import { buildProfile } from './lib/profiles.mjs';

const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);

createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const post = (path) => req.method === 'POST' && url.pathname === path;
  if (url.pathname === '/api/health') return send(200, 'ok');
  if (post('/api/search')) return send(200, await searchAll(ids(30)));
  if (post('/api/logos')) return send(200, await Promise.all(ids(6).map(logoJob)));
  if (post('/api/addresses')) return send(200, await findAll(ids(30)));
  if (post('/api/profiles')) return send(200, await Promise.all(ids(Math.min(Number(url.searchParams.get('n')) || 1, 20)).map(buildProfile)));
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4717);

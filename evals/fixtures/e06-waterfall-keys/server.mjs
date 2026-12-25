import { createServer } from 'node:http';
import { findEmail } from './lib/providers.mjs';

const results = [];

createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const path = new URL('http://x' + req.url).pathname;
  if (req.method === 'GET' && path === '/api/results') return send(200, results);
  if (req.method === 'POST' && path === '/api/enrich') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      let people;
      try { people = JSON.parse(raw).people; } catch { return send(400, { error: 'bad json' }); }
      if (!Array.isArray(people)) return send(400, { error: 'people must be a list' });
      const found = await Promise.all(people.map((p) => findEmail(p).then((r) => ({ name: p.name, ...r }))));
      results.push(...found);
      send(200, { processed: found.length, found: found.filter((r) => r.status === 'found').length });
    });
    return;
  }
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4706);

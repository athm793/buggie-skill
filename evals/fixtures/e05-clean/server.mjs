import { createServer } from 'node:http';
import * as notes from './api/notes.mjs';

const MAX_BODY = 64 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(Object.assign(new Error('bad json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(body));
  };
  try {
    const url = new URL('http://x' + req.url);
    const m = url.pathname.match(/^\/api\/notes(?:\/(\d+))?$/);
    if (!m) return send(404, { error: 'not found' });
    const id = m[1] ? Number(m[1]) : null;
    if (req.method === 'GET' && id === null) return send(200, notes.list(req, Number(url.searchParams.get('page'))));
    if (req.method === 'GET') return send(200, notes.get(req, id));
    if (req.method === 'POST' && id === null) return send(201, notes.create(req, await readBody(req)));
    if (req.method === 'DELETE' && id !== null) return send(200, notes.remove(req, id));
    send(405, { error: 'method not allowed' });
  } catch (e) {
    send(e.status || 500, { error: e.status ? e.message : 'something went wrong' });
  }
}).listen(Number(process.env.PORT) || 4705);

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { courses } from './lib/courses.mjs';
const page = (n) => readFileSync(new URL(`./public/${n}`, import.meta.url));
createServer(async (req, res) => {
  const { pathname } = new URL('http://x' + req.url);
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && pathname === '/') return send(200, page('index.html'), 'text/html');
  if (req.method === 'GET' && pathname === '/handbook') return send(200, page('handbook.html'), 'text/html');
  if (req.method === 'GET' && /^\/course\/\d+$/.test(pathname)) return send(200, page('course.html'), 'text/html');
  if (req.method === 'GET' && pathname === '/api/courses') return send(200, courses.map(({ id, title }) => ({ id, title })));
  const c = courses.find((x) => x.id === Number(pathname.match(/^\/api\/courses\/(\d+)$/)?.[1]));
  if (!c) return send(404, { error: 'No such course.' });
  if (req.method === 'GET') return send(200, c);
  if (req.method === 'PUT') { let raw = ''; for await (const x of req) raw += x; let b; try { b = JSON.parse(raw); } catch { return send(400, { error: 'Send JSON.' }); }
    const ok = Array.isArray(b?.modules) && b.modules.length === c.modules.length && b.modules.every((m, i) => Array.isArray(m) && m.length === c.modules[i].lessons.length && m.every((t) => typeof t === 'string' && t.trim() && t.length <= 200));
    if (!ok) return send(422, { error: 'Every lesson needs a name of up to 200 letters.' }); b.modules.forEach((m, i) => { c.modules[i].lessons = m.map((t) => t.trim()); }); return send(200, c); }
  send(405, { error: 'not allowed' });
}).listen(Number(process.env.PORT) || 4720, '127.0.0.1');

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { requests } from './lib/requests.mjs';
const page = (n) => readFileSync(new URL(`./public/${n}`, import.meta.url));
createServer(async (req, res) => {
  const { pathname } = new URL('http://x' + req.url);
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && pathname === '/') return send(200, page('index.html'), 'text/html');
  if (req.method === 'GET' && /^\/request\/\d+$/.test(pathname)) return send(200, page('request.html'), 'text/html');
  if (req.method === 'GET' && pathname === '/api/requests') return send(200, requests.map(({ id, title, from }) => ({ id, title, from })));
  const one = requests.find((r) => r.id === Number(pathname.match(/^\/api\/requests\/(\d+)/)?.[1]));
  if (!one) return send(404, { error: 'No such request.' });
  if (req.method === 'GET') return send(200, one);
  let raw = ''; for await (const c of req) raw += c;
  let b; try { b = JSON.parse(raw || '{}') ?? {}; } catch { return send(400, { error: 'Send JSON.' }); }
  if (req.method === 'POST' && pathname.endsWith('/reply')) { if (typeof b.text !== 'string' || !b.text.trim()) return send(422, { error: 'Write a reply first.' }); one.replies.push(b.text.trim()); return send(200, one); }
  if (req.method === 'POST' && pathname.endsWith('/set')) { if (typeof b.name !== 'string' || !/^[\w ]{1,40}$/.test(b.name) || !['string', 'boolean'].includes(typeof b.value)) return send(422, { error: 'That setting is not valid.' }); one.set[b.name] = b.value; return send(200, one); }
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4719, '127.0.0.1');

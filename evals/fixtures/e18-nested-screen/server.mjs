import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { settings, saveGeneral, saveRetention, addMember } from './lib/settings.mjs';
const tickets = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, subject: ['Cannot print', 'Reset my password', 'Laptop is slow', 'New starter'][i % 4], from: ['Asha', 'Ben', 'Chen'][i % 3], closed: i % 3 === 0 }));
const page = (n) => readFileSync(new URL(`./public/${n}`, import.meta.url));
createServer(async (req, res) => {
  const url = new URL('http://x' + req.url);
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && url.pathname === '/') return send(200, page('index.html'), 'text/html');
  if (req.method === 'GET' && url.pathname === '/settings') return send(200, page('settings.html'), 'text/html');
  if (req.method === 'GET' && url.pathname === '/api/tickets') return send(200, tickets);
  if (req.method === 'GET' && url.pathname === '/api/settings') return send(200, settings);
  if (req.method !== 'POST') return send(404, { error: 'not found' });
  let raw = ''; for await (const c of req) raw += c;
  let body; try { body = JSON.parse(raw || '{}') ?? {}; } catch { return send(400, { error: 'Send JSON.' }); }
  const close = url.pathname.match(/^\/api\/tickets\/(\d+)\/close$/);
  if (close) { const t = tickets.find((x) => x.id === Number(close[1])); if (!t) return send(404, { error: 'No such ticket.' }); t.closed = true; return send(200, t); }
  if (url.pathname === '/api/settings') return send(...saveGeneral(body));
  if (url.pathname === '/api/members') return send(...addMember(body));
  if (url.pathname === '/api/retention') return send(...saveRetention(body));
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4718, '127.0.0.1');

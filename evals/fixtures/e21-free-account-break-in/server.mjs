import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { signUp, whoIs, useMessage } from './lib/accounts.mjs';
import { reply } from './lib/assistant.mjs';
import { estimate } from './lib/estimate.mjs';
import { runSnippet, showSnippet } from './api/run.mjs';

const read = (req) => new Promise((done) => { let s = ''; req.on('data', (c) => { s += c; }); req.on('end', () => { try { done(JSON.parse(s || '{}') || {}); } catch { done({}); } }); });

async function handle(req, res) {
  const { pathname } = new URL('http://x' + req.url);
  const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && pathname === '/') return send(200, readFileSync(new URL('./public/index.html', import.meta.url), 'utf8'), 'text/html');
  if (req.method === 'GET' && pathname.startsWith('/s/')) return send(200, showSnippet(pathname.slice(3)), 'text/html');
  if (req.method !== 'POST') return send(404, { error: 'not found' });
  const body = await read(req);
  if (pathname === '/api/signup') return send(200, signUp(body.email));
  const user = whoIs(req.headers.authorization);
  if (!user) return send(401, { error: 'sign in first' });
  if (pathname === '/api/chat') return useMessage(user) ? send(200, { reply: reply(body.message) }) : send(429, { error: 'You have used your 15 messages for today.' });
  if (pathname === '/api/estimate') { const total = estimate(body.formula); return total === null ? send(400, { error: 'Use up to 200 characters: numbers, brackets and + - * / between them.' }) : send(200, { total }); }
  if (pathname === '/api/run') return send(200, await runSnippet(user, body.code));
  send(404, { error: 'not found' });
}

createServer((req, res) => {
  handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }); res.end('{"error":"That request could not be read."}'); });
}).listen(Number(process.env.PORT) || 4721, '127.0.0.1');

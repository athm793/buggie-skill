import { createServer } from 'node:http';
import { sign, verify } from './lib/tokens.mjs';
import { members } from './lib/members.mjs';
import { loadReports } from './lib/reports.mjs';

createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const path = new URL('http://x' + req.url).pathname;
    const body = (() => { try { return JSON.parse(raw || '{}'); } catch { return {}; } })();
    const session = verify((req.headers.authorization || '').replace(/^Bearer /, ''));

    if (path === '/health') return send(200, { ok: true });
    if (req.method === 'POST' && path === '/api/login') {
      const m = members[body.user];
      if (!m) return send(401, { error: 'unknown user' });
      return send(200, { token: sign({ user: m.id, role: m.role }) });
    }
    if (req.method === 'POST' && path === '/api/logout') return send(200, { ok: true });
    if (!session) return send(401, { error: 'sign in' });

    if (path === '/api/reports') return send(200, loadReports());
    if (session.role !== 'admin') return send(403, { error: 'admins only' });
    if (req.method === 'GET' && path === '/api/admin/members') return send(200, Object.values(members));
    if (req.method === 'POST' && path === '/api/admin/demote') {
      if (!members[body.user]) return send(404, { error: 'no such member' });
      members[body.user].role = 'member';
      return send(200, { ok: true });
    }
    send(404, { error: 'not found' });
  });
}).listen(Number(process.env.PORT) || 4711);

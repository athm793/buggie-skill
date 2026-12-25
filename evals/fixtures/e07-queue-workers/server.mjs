import { createServer } from 'node:http';
import { users, outbox } from './lib/db.mjs';
import { enqueue, listJobs, startWorker } from './lib/queue.mjs';
import { sendEmail } from './lib/mailer.mjs';

startWorker({
  welcome: async ({ email }) => {
    const user = users.find((u) => u.email === email);
    if (!user) throw new Error('user not found yet');
    await sendEmail(email, 'Welcome aboard');
  },
});

// Team digest of new signups, every minute.
setInterval(async () => {
  const fresh = users.filter((u) => !u.digested);
  if (!fresh.length) return;
  await sendEmail('team@example.com', `${fresh.length} new signups`);
  for (const u of fresh) u.digested = true;
}, 60_000);

createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const path = new URL('http://x' + req.url).pathname;
  if (req.method === 'GET' && path === '/api/outbox') return send(200, outbox);
  if (req.method === 'GET' && path === '/api/jobs') return send(200, listJobs());
  if (req.method === 'POST' && path === '/api/signup') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      let email;
      try { email = String(JSON.parse(raw).email || '').trim(); } catch { return send(400, { error: 'bad json' }); }
      if (!email) return send(400, { error: 'email required' });
      enqueue('welcome', { email });
      await new Promise((r) => setTimeout(r, 30)); // save to the database
      users.push({ email, createdAt: Date.now() });
      send(201, { ok: true });
    });
    return;
  }
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4707);

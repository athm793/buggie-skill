import { createServer } from 'node:http';
import { contacts, tasks, invoices, session } from './lib/store.mjs';
import { cached } from './lib/cache.mjs';

// Seed: one Kiwi Co task due "today".
tasks[0].dueDate = new Date().toISOString().slice(0, 10);

createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const s = session(req);
  if (!s) return send(401, { error: 'sign in' });
  const url = new URL('http://x' + req.url);

  if (url.pathname === '/api/contacts') {
    return send(200, contacts.filter((c) => c.workspaceId === s.workspaceId));
  }
  if (url.pathname === '/api/search') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    return send(200, contacts.filter((c) => c.name.toLowerCase().includes(q) || c.email.includes(q)));
  }
  if (url.pathname === '/api/stats') {
    const stats = await cached('stats', 60_000, async () => ({
      contacts: contacts.filter((c) => c.workspaceId === s.workspaceId).length,
      openTasks: tasks.filter((t) => t.workspaceId === s.workspaceId).length,
    }));
    return send(200, stats);
  }
  if (url.pathname === '/api/tasks/due-today') {
    const today = new Date().toISOString().slice(0, 10);
    return send(200, tasks.filter((t) => t.workspaceId === s.workspaceId && t.dueDate === today));
  }
  if (url.pathname === '/api/invoices/total') {
    const mine = invoices.filter((i) => i.workspaceId === s.workspaceId);
    return send(200, { total: mine.reduce((sum, i) => sum + i.amount, 0) });
  }
  send(404, { error: 'not found' });
}).listen(Number(process.env.PORT) || 4709);

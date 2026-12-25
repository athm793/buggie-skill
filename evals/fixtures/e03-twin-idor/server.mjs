import { createServer } from 'node:http';
import { currentUser } from './lib/store.mjs';
import { getInvoice } from './api/invoices.mjs';
import { getTask } from './api/tasks.mjs';
import { readNote } from './api/notes.mjs';
import { fileDetails } from './api/files.mjs';

const routes = { invoices: getInvoice, tasks: getTask, notes: readNote, files: fileDetails };

createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const user = currentUser(req);
  if (!user) return send(401, { error: 'sign in' });
  const m = new URL('http://x' + req.url).pathname.match(/^\/api\/(invoices|tasks|notes|files)\/(\d+)$/);
  if (req.method !== 'GET' || !m) return send(404, { error: 'not found' });
  const { status, body } = routes[m[1]](user, Number(m[2]));
  send(status, body);
}).listen(Number(process.env.PORT) || 4703);

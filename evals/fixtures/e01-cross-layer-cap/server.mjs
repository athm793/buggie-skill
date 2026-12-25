import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { countContacts, listContacts, exportContacts } from './lib/contacts.mjs';

const PAGE_SIZE = 25;

createServer((req, res) => {
  const url = new URL('http://x' + req.url);
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(readFileSync(new URL('./public/index.html', import.meta.url)));
  }
  if (url.pathname === '/api/contacts') {
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const items = listContacts({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ items, total: countContacts(), page, pageSize: PAGE_SIZE }));
  }
  if (url.pathname === '/api/contacts/export') {
    res.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="contacts.csv"' });
    return res.end(exportContacts());
  }
  res.writeHead(404).end();
}).listen(Number(process.env.PORT) || 4701);

import { createServer } from 'node:http';
import { handleInbound, sent } from './lib/assistant.mjs';

const summaries = [];

createServer((req, res) => {
  const path = new URL('http://x' + req.url).pathname;
  if (req.method === 'GET' && path === '/api/summaries') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(summaries.map((s) => `<div class="summary">${s}</div>`).join('\n'));
  }
  if (req.method === 'GET' && path === '/api/sent') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(sent));
  }
  if (req.method === 'POST' && path === '/api/inbound') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      try {
        const summary = await handleInbound(JSON.parse(raw));
        summaries.push(summary);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(Number(process.env.PORT) || 4710);

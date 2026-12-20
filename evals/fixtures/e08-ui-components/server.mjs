import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
createServer((req, res) => {
  if (req.url === '/' || req.url.startsWith('/?')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(readFileSync(new URL('./public/index.html', import.meta.url))); }
  if (req.url.startsWith('/_buggie-probe.js')) { try { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(readFileSync(new URL('./public/_buggie-probe.js', import.meta.url))); } catch { res.writeHead(404); return res.end(); } }
  res.writeHead(404); res.end();
}).listen(Number(process.env.PORT) || 4708);

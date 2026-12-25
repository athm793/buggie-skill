import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
// A plain 40x40 PNG, made here so the app needs no binary files.
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(b)); return Buffer.concat([len, b, crc]); };
const head = Buffer.alloc(13); head.writeUInt32BE(40, 0); head.writeUInt32BE(40, 4); head.set([8, 2, 0, 0, 0], 8);
const rows = Buffer.concat(Array.from({ length: 40 }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.alloc(120, y < 20 ? 0x7a : 0xc8)])));
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
const page = (n) => readFileSync(new URL(`./public/${n}`, import.meta.url));
createServer((req, res) => {
  const path = new URL('http://x' + req.url).pathname;
  const send = (type, body) => { res.writeHead(200, { 'content-type': type }); res.end(body); };
  if (path === '/') return send('text/html', page('index.html'));
  if (path === '/delivery') return send('text/html', page('delivery.html'));
  if (path === '/bread.png' || path === '/icon.png') return send('image/png', png);
  if (path === '/_buggie-probe.js') { try { return send('text/javascript', page('_buggie-probe.js')); } catch { /* not installed */ } }
  res.writeHead(404); res.end();
}).listen(Number(process.env.PORT) || 4715);

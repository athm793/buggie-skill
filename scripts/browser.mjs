// buggie — browser: one headless Chrome for a review, separate from the person's own browser. No dependencies.
// Needs Node 22+ and Chrome, Edge or Chromium (or CHROME_PATH).
//
//   import { open } from '<this file>';
//   const b = await open({ width: 1280, height: 900, cookies: [{ name, value, url }], headers: {}, dark: false, reduced: false });
//   await b.goto('http://localhost:4610/courses');   await b.click('Concepts');        // visible words or a selector
//   await b.type('#q', 'text');   await b.eval('document.title');   await b.probe();   // injects ui-probe.js as __AUDIT
//   await b.shot('one.png');      b.problems                                           // console errors, 4xx/5xx, dialogs
//   await b.close();              // ALWAYS: stops this Chrome only and deletes its profile folder
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chromePath = () => [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));

export async function open({ width = 1280, height = 900, cookies = [], headers = {}, dark = false, reduced = false, args = [], quiet = 400 } = {}) { // quiet: ms without network that counts as settled
  const exe = chromePath(); if (!exe) throw new Error('no Chrome found: set CHROME_PATH');
  if (typeof WebSocket === 'undefined') throw new Error('Node 22 or newer is needed');
  // An interrupted run can't always delete its profile: Windows holds the files a moment longer. Clear old ones here.
  try { for (const f of readdirSync(tmpdir())) if (/^buggie-browser-\w{6}$/.test(f) && Date.now() - statSync(join(tmpdir(), f)).mtimeMs > 864e5) rmSync(join(tmpdir(), f), { recursive: true, force: true }); } catch {}
  const dir = mkdtempSync(join(tmpdir(), 'buggie-browser-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...args, 'about:blank'], { stdio: 'ignore' });
  let ws, seq = 0, closed = false; const waiting = new Map(), problems = [];
  const close = async () => { if (closed) return; closed = true; process.off('exit', onExit);
    try { await Promise.race([send('Browser.close', {}, null), sleep(2000)]); } catch {}
    try { ws?.close(); } catch {}
    for (let i = 0; i < 20 && proc.exitCode === null; i++) await sleep(100);
    if (proc.exitCode === null) proc.kill();
    for (let i = 0; i < 15; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(300); } };
  const onExit = () => { try { proc.kill(); rmSync(dir, { recursive: true, force: true }); } catch {} }; process.on('exit', onExit);
  let session = null, mainFrame = null;
  const send = (method, params = {}, sid = session) => new Promise((ok, no) => { const id = ++seq; const t = setTimeout(() => { waiting.delete(id); no(new Error(`${method}: no answer in 30 s`)); }, 30000); waiting.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } }); ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) })); });
  let status = 0, inFlight = 0, lastNet = Date.now(), loaded = false;
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { await sleep(100); if (proc.exitCode !== null) throw new Error(`Chrome stopped with code ${proc.exitCode}`); try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'); } catch {} }
    if (!port?.[1]) throw new Error('Chrome did not start in 15 s');
    ws = new WebSocket(`ws://127.0.0.1:${port[0]}${port[1]}`); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('cannot reach Chrome')); });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); return m.error ? w?.no(new Error(m.error.message)) : w?.ok(m.result); }
      const p = m.params; switch (m.method) {
        case 'Runtime.exceptionThrown': problems.push('error ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 300)); break;
        case 'Log.entryAdded': break;
        case 'Runtime.consoleAPICalled': if (p.type === 'error') problems.push('console ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)); break;
        case 'Network.requestWillBeSent': inFlight++; lastNet = Date.now(); break;
        case 'Network.loadingFinished': case 'Network.loadingFailed': inFlight = Math.max(0, inFlight - 1); lastNet = Date.now(); break;
        case 'Network.responseReceived': if (p.type === 'Document' && p.frameId === mainFrame) status = p.response.status; if (p.response.status >= 400 && !/\/favicon\.ico$/.test(p.response.url)) problems.push(`${p.response.status} ${p.response.url.slice(0, 160)}`); break;
        case 'Page.loadEventFired': loaded = true; break;
        case 'Page.javascriptDialogOpening': problems.push(`browser dialog (${p.type}) ${p.message.slice(0, 120)}`); send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); break; } };
    const { targetInfos } = await send('Target.getTargets', {}, null); const t = targetInfos.find((x) => x.type === 'page');
    mainFrame = t.targetId; session = (await send('Target.attachToTarget', { targetId: t.targetId, flatten: true }, null)).sessionId;
    for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`);
    await size(width, height); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    if (Object.keys(headers).length) await send('Network.setExtraHTTPHeaders', { headers });
    for (const c of cookies) await send('Network.setCookie', c);
  } catch (e) { await close(); throw e; }

  async function size(w, h) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }); await send('Emulation.setTouchEmulationEnabled', { enabled: w < 768 }); }
  async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
  // Quiet = nothing on the network for 400 ms. A page that polls for ever is taken as it stands after `max`.
  async function settle(max = 6000) { const end = Date.now() + max; await sleep(Math.min(150, quiet)); while (Date.now() < end && (inFlight > 0 || Date.now() - lastNet < quiet)) await sleep(quiet / 6); await sleep(Math.min(150, quiet)); }
  // When only the #part differs Chrome doesn't load anything, and the last screen's open dialog would stay: reload.
  async function goto(url) { loaded = false; inFlight = 0; status = 0; let r = await send('Page.navigate', { url });
    if (!r.errorText && !r.loaderId && !r.isDownload) { await send('Page.reload'); r = { loaderId: 'reload' }; } if (r.errorText) throw new Error(`${url}: ${r.errorText}`); const end = Date.now() + 20000; while (!loaded && !r.isDownload && r.loaderId && Date.now() < end) await sleep(50); await settle(); return { status, url: await evaluate('location.href') }; }
  // Selector first, then the exact words on a visible control, then words it starts with.
  const locate = (what) => `(() => { const w = ${JSON.stringify(what)}, vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden'; };
    let e = null; try { e = [...document.querySelectorAll(w)].find(vis) || null; } catch {}
    if (!e) { const n = (x) => (x.getAttribute('aria-label') || x.innerText || x.value || '').trim().replace(/\\s+/g, ' ').toLowerCase(), t = w.toLowerCase(), c = [...document.querySelectorAll('button,a,[role=button],[role=tab],[role=menuitem],[role=option],summary,label,input,select,[onclick],[tabindex]')].filter(vis);
      const top = [...document.querySelectorAll('dialog[open],[role=dialog]')].filter(vis).pop(), pool = top ? [...c.filter((x) => top.contains(x)), ...c] : c; e = pool.find((x) => n(x) === t) || pool.find((x) => n(x).startsWith(t)) || null; }
    if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
  async function click(what) { let p = null; for (let i = 0; i < 20 && !p; i++) { p = await evaluate(locate(what)); if (!p) await sleep(150); } if (!p) throw new Error(`nothing to click: ${what}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 }); await settle(3000); }
  async function key(k) { const code = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, PageUp: 33, PageDown: 34, Home: 36, End: 35, Delete: 46, Backspace: 8, ' ': 32 }[k] ?? k.toUpperCase().charCodeAt(0); for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : k.length === 1 && type === 'keyDown' ? { text: k } : {}) }); await settle(2000); }
  async function type(what, text) { await click(what); await evaluate(`document.activeElement.select?.()`); await send('Input.insertText', { text }); await settle(1500); }
  async function probe() { if (!(await evaluate('!!window.__AUDIT'))) await evaluate(readFileSync(join(HERE, 'ui-probe.js'), 'utf8')); }
  // full: the whole page, up to `max` px tall, since one 20,000 px picture is unreadable anyway.
  async function shot(file, { full = false, max = 6000 } = {}) { let clip; if (full) { const h = await evaluate('document.scrollingElement.scrollHeight'); const w = await evaluate('Math.max(document.documentElement.clientWidth, 1)'); clip = { x: 0, y: 0, width: w, height: Math.min(h, max), scale: 1 }; }
    const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) }); writeFileSync(file, Buffer.from(r.data, 'base64')); return file; }
  // The last page the main window loaded, since the previous call: a step can walk into an error page.
  async function landed() { const was = status; status = 0; return { status: was, url: await evaluate('location.href') }; }
  return { goto, landed, click, key, type, eval: evaluate, probe, shot, size, settle, close, problems, send };
}

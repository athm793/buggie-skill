#!/usr/bin/env node
// buggie — screen-check: opens every sub-screen on a plan, as every audience, on a computer and a phone, takes a picture
// of each and measures whether it is too complex or too long. Its screens.json is the evidence "feature-map check" reads.
//
//   node screen-check.mjs plan.json --out <runDir>/screens [--only F02.03,F02.04] [--at-once 3]
//   node screen-check.mjs --mock mockup.html --out <dir>      press every control in a redesign mockup; list the ones that do nothing
//
// plan.json:
// { "base": "http://localhost:4610",
//   "audiences": { "owner": { "cookies": [{ "name": "sid", "value": "..." }], "headers": {} }, "viewer": {} },
//   "screens": [
//     { "id": "F02.01", "name": "Course page", "url": "/c/six-hour-course", "audiences": ["owner", "viewer"],
//       "record": "largest: 11 modules, 96 lessons, every option on", "daily": "Edit lesson" },
//     { "id": "F02.04", "name": "Concepts", "url": "/c/six-hour-course", "audiences": ["viewer"], "steps": ["click:Concepts"] },
//     { "id": "F09.02", "name": "Privacy", "url": "/privacy", "reading": true } ] }
// steps: "click:<visible words or selector>", "type:<selector>=<text>", "key:Escape", "wait:<text>".
// A page that answers 4xx/5xx or lands on another address (signed out) or stays blank is NOT OPENED; "expect": "404" or "expect": "/login" says exactly that was meant; with steps, it is where they must end.
// "record" must start with "largest" when the biggest real record was used. "reading": true for articles and legal pages only.
// Against the live app keep steps to things that change nothing. Node 22+, Chrome. No dependencies.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { open } from './browser.mjs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const OUT = resolve(opt('--out') || 'screens'); mkdirSync(OUT, { recursive: true });

if (opt('--mock')) { await mock(resolve(opt('--mock'))); process.exit(process.exitCode || 0); }

const plan = JSON.parse(readFileSync(argv.find((a, i) => !a.startsWith('--') && !['--out', '--only', '--at-once'].includes(argv[i - 1])), 'utf8'));
const only = opt('--only')?.split(','); const WIDTHS = plan.widths || [1280, 375];
const jobs = []; for (const s of plan.screens) if (!only || only.includes(s.id)) for (const who of s.audiences || Object.keys(plan.audiences || { anyone: {} })) for (const w of WIDTHS) jobs.push({ s, who, w });
if (!jobs.length) { console.error('nothing to open: check --only and the plan'); process.exit(2); }
const strangers = plan.audiences ? [...new Set(jobs.map((j) => j.who))].filter((w) => !plan.audiences[w]) : []; if (strangers.length) { console.error(`not in "audiences": ${strangers.join(', ')}`); process.exit(2); }
const rows = []; const groups = new Map(); for (const j of jobs) { const k = `${j.who}|${j.w}`; groups.set(k, [...(groups.get(k) || []), j]); }

async function lane([k, list]) {
  const { who, w } = list[0]; const a = plan.audiences?.[who] || {}; let b;
  try { b = await open({ width: w, height: w < 768 ? 812 : 900, headers: a.headers, cookies: (a.cookies || []).map((c) => ({ url: plan.base, ...c })) }); } catch (e) { for (const j of list) rows.push({ id: j.s.id, name: j.s.name, audience: who, width: w, error: e.message }); return; }
  try { for (const { s } of list) { const row = { id: s.id, name: s.name, audience: who, width: w, record: s.record || '' }; b.problems.length = 0;
    try { const want = new URL(s.url, plan.base), got = (await b.goto('about:blank'), await b.goto(want.href)), at = new URL(got.url); const slash = (p) => p.replace(/\/$/, '');
      const num = /^\d+$/.test(s.expect || ''), steps = !!s.steps?.length;
      const check = (code, u, expect = s.expect) => { // "expect" is held to exactly; without it, the page must answer and must be the one asked for
        const path = slash(u.pathname), there = path + (u.hash.startsWith('#/') ? u.hash : ''); if (/^\d+$/.test(expect || '')) { if (String(code) !== String(expect)) throw new Error(`answered ${code}, not ${expect}`); return; }
        if (code >= 400) throw new Error(`the page answered ${code}`); if (expect) { if (slash(expect) !== slash(there)) throw new Error(`landed on ${there}, not ${expect}`); return; }
        const same = path === slash(want.pathname) || (/^\/[a-z]{2}(-[A-Za-z]{2})?$/.test(path.slice(0, path.length - slash(want.pathname).length)) && path.endsWith(slash(want.pathname))); // /about may become /en/about
        const hash = want.hash.startsWith('#/') ? slash(u.hash) === slash(want.hash) : !/^#\/./.test(u.hash); if (u.host !== want.host || !same || !hash) throw new Error(`landed on ${there || '/'} instead: signed out, or no such page?`); };
      const met = num && String(got.status) === String(s.expect); check(got.status, at, steps && !met ? '' : s.expect); await b.landed(); const signIn = /(^|[/_-])(log[-_]?in|sign[-_]?in)(\.\w+)?(\/|$)/i; let last = 0;
      const still = (end) => { const u = new URL(end.url); last = end.status || last; if (end.status >= 400 && String(end.status) !== String(s.expect)) throw new Error(`a step led to a page that answered ${end.status}`); if (!steps) check(end.status || got.status, u); else if (num && !met) check(last || got.status, u); else if (s.expect && !num) check(200, u); else if ((signIn.test(u.pathname) || signIn.test(u.hash)) && !signIn.test(want.pathname) && !signIn.test(want.hash)) throw new Error(`the steps ended on ${u.pathname}${u.hash}: signed out?`); };
      for (const step of s.steps || []) { const [, verb, rest] = step.match(/^(\w+):([\s\S]*)$/) || []; if (verb === 'click') await b.click(rest); else if (verb === 'type') { const i = rest.indexOf('='); await b.type(rest.slice(0, i), rest.slice(i + 1)); } else if (verb === 'key') await b.key(rest);
        else if (verb === 'wait') { const end = Date.now() + 8000; while (Date.now() < end && !(await b.eval(`document.body.innerText.includes(${JSON.stringify(rest)})`))) await new Promise((r) => setTimeout(r, 150)); if (Date.now() >= end) throw new Error(`text never appeared: ${rest}`); } else throw new Error(`unknown step ${step}`); }
      await b.settle(1500); await new Promise((r) => setTimeout(r, 800)); still(await b.landed()); // a sign-in check in the browser takes a moment
      if (!num && !(await b.eval(`(function shows(root) { if (root === document ? document.body.innerText.trim() : [...root.children].some((e) => !/^(STYLE|SCRIPT)$/.test(e.tagName) && (e.innerText ?? e.textContent).trim())) return true;
        return [...root.querySelectorAll('*')].some((e) => { if (e.shadowRoot && shows(e.shadowRoot)) return true; if (!/^(img|svg|canvas|video|iframe|input|button|textarea|select)$/i.test(e.tagName)) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }); })(document)`))) throw new Error(`the page is blank${b.problems[0] ? ': ' + b.problems[0] : ''}`);
      await b.probe(); Object.assign(row, await b.eval(`window.__AUDIT.burden(${JSON.stringify({ reading: !!s.reading, daily: s.daily })})`)); row.sideways = await b.eval('document.documentElement.scrollWidth > document.documentElement.clientWidth + 1');
      row.shot = `${s.id}-${who}-${w}.png`; await b.shot(join(OUT, row.shot)); if (row.numbers.screens > 1.2) { row.whole = row.shot.replace('.png', '-whole.png'); await b.shot(join(OUT, row.whole), { full: true }); } still(await b.landed());
    } catch (e) { row.error = e.message.slice(0, 200); delete row.shot; }
    row.problems = [...new Set(b.problems)].slice(0, 8); rows.push(row); } } finally { await b.close(); }
}
const queue = [...groups]; await Promise.all(Array.from({ length: Math.min(Number(opt('--at-once') || 3), queue.length) }, async () => { while (queue.length) await lane(queue.shift()); }));

const file = join(OUT, 'screens.json'); const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).rows : []; const key = (r) => `${r.id}|${r.audience}|${r.width}`; const fresh = new Set(rows.map(key));
rows.sort((a, b) => key(a).localeCompare(key(b))); writeFileSync(file, JSON.stringify({ rows: [...old.filter((r) => !fresh.has(key(r))), ...rows] }, null, 1));
console.log('id        who        width  screens  controls  tab rows  most tabs  daily at   verdict');
for (const r of rows) { if (r.error) { console.log(`${r.id.padEnd(9)} ${r.audience.padEnd(10)} ${String(r.width).padEnd(5)}  NOT OPENED: ${r.error}`); continue; } const n = r.numbers;
  console.log(`${r.id.padEnd(9)} ${r.audience.padEnd(10)} ${String(r.width).padEnd(5)}  ${String(n.screens).padEnd(7)}  ${String(n.controlsOutsideRows).padEnd(8)}  ${String(n.tabRowsStacked).padEnd(8)}  ${String(n.mostTabsInARow).padEnd(9)}  ${String(n.dailyTop ?? '-').padEnd(8)}   ${r.severity ? r.severity + ' ' + r.hits.map((h) => `${h.row} ${h.kind} ${h.value}${h.because ? ` (${h.because.items} items in ${h.because.sel})` : ''}`).join('; ') : 'ok'}${r.sideways ? '  SCROLLS SIDEWAYS' : ''}${r.problems.length ? `  also: ${r.problems.slice(0, 2).join(' | ').slice(0, 160)}` : ''}`); }
const bad = rows.filter((r) => r.error).length; console.log(`\n${rows.length - bad} of ${rows.length} opened. Pictures and screens.json in ${OUT}. Look at the pictures: a number can't see that a screen is confusing.`); process.exit(bad ? 1 : 0);

// A mockup is a promise about every sub-screen. A button in it that leads nowhere hides one that was dropped.
async function mock(path) {
  const b = await open({ width: 1280, height: 900, quiet: 30 }), url = pathToFileURL(path).href; const dead = []; let n = 0;
  const state = `JSON.stringify([location.href.replace(/#$/, ''), document.body.innerText, [...document.querySelectorAll('*')].map((e) => e.className + '|' + (e.getAttribute('aria-selected') || '') + (e.getAttribute('aria-expanded') || '') + (e.open ?? '') + (e.checked ?? '') + (e.hidden ? 'h' : '') + (e.getAttribute('style') || '')).join()])`;
  const list = `[...document.querySelectorAll('button,a,[role=button],[role=tab],[role=menuitem],summary,input[type=checkbox],input[type=radio]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !e.disabled; })`;
  const label = (i) => `(() => { const e = ${list}[${i}]; return e && (e.getAttribute('aria-label') || e.innerText || e.type || e.tagName).trim().slice(0, 40); })()`;
  try { // every screen of the mockup that a first press can reach, one level at a time
    const seen = new Set(), todo = [[]];
    while (todo.length && n < 400) { const path = todo.shift(); const at = async () => { await b.goto('about:blank'); await b.goto(url); for (const i of path) { await b.eval(`${list}[${i}].click()`); await b.settle(300); } };
      await at(); const count = await b.eval(`${list}.length`);
      for (let i = 0; i < count && n < 400; i++) { const name = await b.eval(label(i)); const where = await b.eval(`${list}[${i}]?.closest('[data-screen]')?.dataset.screen || ''`); const id = `${where}|${name}`; // the same control on the same sub-screen is pressed once
        if (!name || seen.has(id)) continue; seen.add(id); n++;
        const before = await b.eval(state); await b.eval(`${list}[${i}].click()`); await b.settle(300); const after = await b.eval(state).catch(() => 'gone');
        if (before === after) { if (!(await b.eval(`(() => { const e = ${list}[${i}]; return e?.getAttribute('aria-selected') === 'true' || e?.getAttribute('aria-current') !== null && e?.getAttribute('aria-current') !== undefined || e?.checked === true; })()`))) dead.push(`${name}${where ? ` (on ${where})` : ''}`); }
        else { if (path.length < 3) todo.push([...path, i]); await at(); } } }
  } finally { await b.close(); }
  writeFileSync(join(OUT, 'mock.json'), JSON.stringify({ pressed: n, dead }, null, 1)); console.log(`${n} controls pressed, ${dead.length} do nothing`); for (const d of dead) console.log(`  DEAD  ${d}`); process.exitCode = dead.length ? 1 : 0;
}

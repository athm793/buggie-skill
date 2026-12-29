#!/usr/bin/env node
// buggie — abuse-probe: how many free accounts can one person make, and does the free allowance hold? (Phase 1.10 N)
//
//   node abuse-probe.mjs --signup <url> [--body '{"email":"{{email}}","password":"{{password}}"}'] [--accounts 30]
//                        [--use <url> --use-body '{"message":"hi"}' --allowance 15] [--json]
//
// Only for a scratch copy on this machine: any other address is refused and there is no switch for it, because the same
// requests sent to somebody's live site would be the abuse itself. Point the scratch copy at a fake model first.
// The sign-in is taken from the reply: cookies, or a token / accessToken / access_token / sessionToken in the JSON.
// Exit 1 when something doesn't hold, 2 when it could not be tested.
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; }, die = (m) => { console.error(`abuse-probe: ${m}`); process.exit(2); };
const signup = opt('--signup'), use = opt('--use'), N = Number(opt('--accounts', 30)), allowance = Number(opt('--allowance', 0));
const body = opt('--body', '{"email":"{{email}}","password":"{{password}}"}'), useBody = opt('--use-body', '{}'), asJson = argv.includes('--json');
if (!signup) die('usage: --signup <url> [--body json] [--accounts 30] [--use <url> --use-body json --allowance 15] [--json]');
for (const u of [signup, use].filter(Boolean)) { let h; try { h = new URL(u).hostname; } catch { die(`not a full address: ${u}`); } if (!['localhost', '127.0.0.1', '[::1]'].includes(h)) die(`refusing ${h}. It only talks to a scratch copy on this machine.`); }
if (!(N >= 1 && N <= 200)) die('--accounts must be 1 to 200'); if (use && !(allowance >= 1 && allowance <= 500)) die('--use needs --allowance, 1 to 500: the free limit the app states');

const run = Date.now().toString(36);
const post = async (url, text, headers = {}) => { try { const r = await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: text, signal: AbortSignal.timeout(15000) }); return { status: r.status, cookies: r.headers.getSetCookie(), text: await r.text() }; } catch (e) { return { status: 0, cookies: [], text: e.message }; } };
const token = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 3) return null; for (const k of ['token', 'accessToken', 'access_token', 'sessionToken']) if (typeof o[k] === 'string') return o[k]; for (const v of Object.values(o)) { const t = token(v, d + 1); if (t) return t; } return null; };
const ok = (r) => r.status >= 200 && r.status < 400;
const signUp = async (i, headers) => { const r = await post(signup, body.replaceAll('{{email}}', `probe-${run}-${i}@example.test`).replaceAll('{{password}}', `Probe-${run}-${i}!`).replaceAll('{{i}}', String(i)), headers); let j = null; try { j = JSON.parse(r.text); } catch {} const t = token(j), c = r.cookies.map((x) => x.split(';')[0]).join('; '); return { ok: ok(r), status: r.status, text: r.text.slice(0, 160), auth: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...(c ? { cookie: c } : {}) } }; };

const t0 = Date.now(), made = []; let refused = null;
for (let i = 0; i < N; i++) { const a = await signUp(i); if (a.ok) made.push(a); else { refused = { after: made.length, status: a.status, text: a.text }; break; } }
const seconds = +((Date.now() - t0) / 1000).toFixed(1);
if (!made.length) die(`the first sign-up was refused (${refused.status || 'no answer'}): ${refused.text}. Check --body before reading anything into this.`);
const out = { accounts: made.length, asked: N, seconds, refused, problems: [], notes: [] };
if (!refused) out.problems.push({ id: 'unlimited-signups', text: `one address made ${N} accounts in ${seconds} s and was never refused` });
else { let extra = 0; for (let i = 0; i < 3; i++) if ((await signUp(`x${i}`, { 'x-forwarded-for': `203.0.113.${10 + i}`, 'x-real-ip': `203.0.113.${10 + i}` })).ok) extra++; out.spoofed = extra; if (extra) out.problems.push({ id: 'spoofed-address', text: `refused after ${made.length}, but ${extra} of 3 more went through with a made-up X-Forwarded-For` }); }

if (use) {
  const seen = made.filter((a) => Object.keys(a.auth).length);
  if (!seen.length) out.notes.push('no cookie or token came back from sign-up, so the allowance was not tested (does it need a confirmed email? that is a good sign: check it in code)');
  else { const burst = await Promise.all(Array.from({ length: allowance * 2 }, () => post(use, useBody, seen[0].auth))); out.burst = { sent: allowance * 2, allowed: burst.filter(ok).length }; const kinds = [...new Set(burst.filter((r) => !ok(r)).map((r) => r.status))]; out.burst.refusedWith = kinds;
    if (!out.burst.allowed) out.notes.push(`every use was refused (${kinds.join(', ')}), so the allowance was not tested. Check --use-body, or whether a confirmed email is needed.`);
    else { if (out.burst.allowed > allowance) out.problems.push({ id: 'allowance-exceeded', text: `${out.burst.allowed} of ${allowance * 2} uses sent at once went through; the allowance is ${allowance}` });
      const rest = seen.slice(1); let fresh = 0; for (const a of rest) if (ok(await post(use, useBody, a.auth))) fresh++; out.fresh = { tried: rest.length, allowed: fresh };
      if (fresh && fresh === rest.length) out.problems.push({ id: 'allowance-multiplies', text: `after the first account used its allowance, all ${fresh} others from the same address still had one: up to ${(fresh + 1) * allowance} free uses instead of ${allowance}, unless a ceiling higher up stops it` }); } }
}
out.tested = { signups: true, allowance: !!out.burst?.allowed };
if (asJson) console.log(JSON.stringify(out, null, 2));
else { console.log(`${out.accounts} of ${N} accounts made from one address in ${seconds} s${refused ? `, then refused (${refused.status})` : ''}.`); if (out.burst) console.log(`${out.burst.allowed} of ${out.burst.sent} uses at once allowed; the allowance is ${allowance}.`); for (const p of out.problems) console.log(`  PROBLEM  ${p.text}  [${p.id}]`); for (const n of out.notes) console.log(`  NOTE     ${n}`); if (!out.problems.length) console.log('  Nothing got past the limits that were tested.'); }
process.exitCode = out.problems.length ? 1 : use && !out.tested.allowance ? 2 : 0;

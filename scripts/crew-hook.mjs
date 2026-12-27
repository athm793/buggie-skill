#!/usr/bin/env node
// buggie — crew-hook: holds a session to three subagents at once and keeps the 3-minute check running.
//
// Declared in the front matter of buggie.md, so Claude Code switches it on when /buggie is invoked and drops it with the
// session. Nothing to install in settings.json, and it doesn't matter what hooks the person already has.
//
//   (hook input on stdin)                        PreToolUse, PostToolUse, SubagentStart, SubagentStop, PostToolBatch, Stop
//   node crew-hook.mjs status <session>          who is working and for how long quiet, then CPU, GPU and RAM
//   node crew-hook.mjs free <session> <agentId>  give back the place of an agent that is gone but still counted
//
// PreToolUse refuses a fourth subagent. Stop asks for the check (CronCreate) when subagents are working and no check runs.
// PostToolBatch gives the same report during long turns, when scheduled prompts can't arrive.
// If the hook itself breaks, it lets the call through: a review must not stop because of it.
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { usage } from './usage.mjs';

const CAP = 3, EVERY = 3, QUIET = 5, DIR = process.env.BUGGIE_CREW_DIR || join(tmpdir(), 'buggie-crew');
const self = process.argv[1].replace(/\\/g, '/'), min = (t) => Math.floor((Date.now() - t) / 60000), bare = (id) => String(id || '').replace(/^agent-/, '');
const file = (sid) => join(DIR, `${String(sid).replace(/[^\w-]/g, '_')}.json`);
const load = (sid) => { try { return { slots: {}, ...JSON.parse(readFileSync(file(sid), 'utf8')) }; } catch { return { slots: {}, asked: 0, reported: 0 }; } };
const save = (sid, st) => { mkdirSync(DIR, { recursive: true }); const f = file(sid), t = `${f}.${process.pid}`; writeFileSync(t, JSON.stringify(st)); renameSync(t, f); };
// Several launches in one message run their hooks at the same time, so counting and taking a place happen under a lock.
const locked = async (sid, fn) => { mkdirSync(DIR, { recursive: true }); const l = `${file(sid)}.lock`; for (let i = 0; ; i++) { try { mkdirSync(l); break; } catch (e) { if (e.code !== 'EEXIST' && e.code !== 'EPERM') throw e; try { if (Date.now() - statSync(l).mtimeMs > 10000) rmSync(l, { recursive: true, force: true }); } catch {} if (i > 150) throw new Error('lock'); await new Promise((r) => setTimeout(r, 20)); } }
  try { const st = load(sid), out = await fn(st); save(sid, st); return out; } finally { rmSync(l, { recursive: true, force: true }); } };

// A place is held first by the launch (`call:<id>`), then by the agent itself. A launch that never started gives it back.
const LAUNCH_MS = 120000;
const find = (dir, name, depth) => { let es = []; try { es = readdirSync(dir, { withFileTypes: true }); } catch { return null; } for (const e of es) { if (e.name === name) return join(dir, name); if (e.isDirectory() && depth) { const f = find(join(dir, e.name), name, depth - 1); if (f) return f; } } return null; };
const transcript = (st, id) => (st.subs ? find(st.subs, `agent-${id}.jsonl`, 3) : null);
// SubagentStop doesn't reach the hook for every background subagent, so its own transcript also says whether it has ended:
// the last thing in it is an answer. A resumed one has a newer message after that answer.
const ended = (st, id) => { const p = transcript(st, id); if (!p) return false; let f; try { if (statSync(p).mtimeMs < st.slots[id].at) return false; f = openSync(p, 'r'); const size = fstatSync(f).size, b = Buffer.alloc(Math.min(size, 262144)); readSync(f, b, 0, b.length, size - b.length);
  for (const l of b.toString('utf8').split('\n').reverse()) { let m; try { m = JSON.parse(l); } catch { continue; } if (m.type !== 'user' && m.type !== 'assistant') continue; const c = Array.isArray(m.message?.content) ? m.message.content : []; const calls = c.filter((x) => x.type === 'tool_use');
    if (m.type === 'user') return c.some((x) => x.type === 'tool_result') && handed(b, c); return !!m.isApiErrorMessage || (!calls.length && m.message?.stop_reason === 'end_turn'); } } catch {} finally { if (f !== undefined) closeSync(f); } return false; };
const handed = (b, c) => c.some((x) => x.type === 'tool_result' && new RegExp(`"id":"${x.tool_use_id}","name":"SubagentHandback"`).test(b.toString('utf8')));
const tidy = (st) => { for (const [k, s] of Object.entries(st.slots)) if (k.startsWith('call:') ? Date.now() - s.at > LAUNCH_MS : ended(st, k)) delete st.slots[k]; };
const lastSign = (st, id) => { try { return Math.max(statSync(transcript(st, id)).mtimeMs, st.slots[id].at); } catch { return st.slots[id].at; } };
const rows = (st) => Object.entries(st.slots).map(([id, s]) => { const quiet = id.startsWith('call:') ? 0 : min(lastSign(st, id)); return { quiet, text: `${bare(id)} | ${s.type || 'subagent'} | ${s.desc || 'no description'} | running ${min(s.at)} min | quiet ${quiet} min${quiet >= QUIET ? ' | SILENT: look for a long command of its own before stopping it' : ''}` }; });
const report = async (st) => { const r = rows(st); return [`${r.length} of ${CAP} subagents working`, ...r.map((x) => `  ${x.text}`), await usage()].join('\n'); };

const RULES = `For each subagent quiet for ${QUIET}+ minutes, read the end of its transcript and check whether a long command of its own still runs. If not it is dead: TaskStop it, resume it once with SendMessage, and replace it if it goes silent again. Leave healthy ones alone. Clean up browsers and processes that finished or stopped subagents of this run left behind, by PID, after looking at what each one is. If fewer than ${CAP} are working and the queue in .buggie/RESUME.md has more, start the next.`;
const TELL = `Always reply in one or two short lines, even when nothing is wrong: how many are working and on what, anything stopped or cleaned up and why, and the usage (this session's CPU and RAM, and the whole machine's CPU, GPU and RAM).`;
const isCheck = (c) => /\[(crew-check|task-cleanup)\]/.test(c.prompt || '');
// Another hook that already reports during long turns: one report is enough. The limit still holds here.
const otherReports = (cwd) => [join(homedir(), '.claude', 'settings.json'), join(cwd || '.', '.claude', 'settings.json'), join(cwd || '.', '.claude', 'settings.local.json')].some((f) => { try { return /task-cap\.mjs/.test(readFileSync(f, 'utf8')); } catch { return false; } });

async function hook(p) {
  const sid = p.session_id, ev = p.hook_event_name, tool = p.tool_name, inp = p.tool_input || {}; if (!sid) return;
  if (ev === 'PostToolBatch') { const st = load(sid); tidy(st); if (p.agent_id || !Object.keys(st.slots).length || min(st.reported || 0) < EVERY || otherReports(p.cwd)) return;
    await locked(sid, (s) => { s.reported = Date.now(); }); return { hookSpecificOutput: { hookEventName: ev, additionalContext: `[crew-check] ${EVERY} minutes since the last report, and scheduled checks can't arrive during a turn.\n${await report(st)}\n${RULES} ${TELL} Then carry on with the current work.` } }; }
  return locked(sid, (st) => { if (!st.reported) st.reported = Date.now(); if (p.transcript_path) st.subs = join(p.transcript_path.replace(/\.jsonl$/, ''), 'subagents'); tidy(st);
    if (ev === 'PreToolUse') { const to = tool === 'SendMessage' ? bare(inp.to) : null; if (to !== null && (st.slots[to] || !transcript(st, to))) return; // a message to a working agent, or to something that isn't a subagent of this session
      const n = Object.keys(st.slots).length; if (n < (tool === 'Workflow' ? 1 : CAP)) { st.slots[`call:${p.tool_use_id}`] = { at: Date.now(), type: tool === 'Workflow' ? 'workflow' : inp.subagent_type || '', desc: String(inp.description || inp.summary || inp.name || '').slice(0, 80) }; return; }
      return { hookSpecificOutput: { hookEventName: ev, permissionDecision: 'deny', permissionDecisionReason: `buggie never runs more than ${CAP} subagents at once${tool === 'Workflow' ? ', and a workflow runs its own three, so nothing may run beside it' : ''}. Working now:\n${rows(st).map((r) => `  ${r.text}`).join('\n')}\nPut this one in the queue in .buggie/RESUME.md and start it when one finishes. If one listed here has already finished or was stopped, free its place: node "${self}" free ${sid} <agentId>` } }; }
    if (ev === 'SubagentStart') { const id = bare(p.agent_id); if (st.slots[id]) return; const calls = Object.entries(st.slots).filter(([k, s]) => k.startsWith('call:') && s.type !== 'workflow'); const c = calls.find(([, s]) => s.type === p.agent_type) || calls[0]; const was = c?.[1]; if (c) delete st.slots[c[0]];
      const wf = Object.values(st.slots).some((s) => s.type === 'workflow'); if (!wf) st.slots[id] ||= { at: Date.now(), type: p.agent_type, desc: was?.desc }; return; } // a workflow's own agents are counted as the workflow
    if (ev === 'SubagentStop') { delete st.slots[bare(p.agent_id)]; return; }
    if (ev === 'PostToolUse' || ev === 'PostToolUseFailure') { if (tool === 'TaskStop') { const id = bare(inp.task_id || inp.shell_id); delete st.slots[id]; for (const [k, s] of Object.entries(st.slots)) if (s.task === id) delete st.slots[k]; return; }
      const k = `call:${p.tool_use_id}`; if (tool === 'Workflow' && ev === 'PostToolUse' && st.slots[k]) { const id = /\b(w[a-z0-9]{6,})\b/.exec(JSON.stringify(p.tool_response?.taskId || p.tool_response?.task_id || ''))?.[1]; st.slots[id || 'workflow'] = { ...st.slots[k] }; } 
      else if (ev === 'PostToolUse' && st.slots[k]) { const id = tool === 'SendMessage' ? bare(inp.to) : p.tool_response?.status === 'async_launched' ? bare(p.tool_response.agentId) : ''; if (id) st.slots[id] ||= { ...st.slots[k], at: Date.now() }; } // this can come before SubagentStart: the place passes straight to the agent
      delete st.slots[k]; return; }
    if (ev === 'Stop') { const tasks = p.background_tasks; // the list of what is really in flight: anything else counted here has ended
      if (Array.isArray(tasks)) { const live = tasks.filter((t) => ['subagent', 'workflow'].includes(t.type)); const ids = new Set(live.map((t) => bare(t.id))); for (const k of Object.keys(st.slots)) if (!ids.has(k)) delete st.slots[k]; for (const t of live) st.slots[bare(t.id)] ||= { at: Date.now(), type: t.agent_type || t.type, desc: String(t.description || '').slice(0, 80) }; }
      if (!Object.keys(st.slots).length || !Array.isArray(p.session_crons) || p.session_crons.some(isCheck)) { st.asked = 0; return; }
      if (p.stop_hook_active || (st.asked || 0) >= 2) return; st.asked = (st.asked || 0) + 1;
      return { decision: 'block', reason: `This is /buggie's own hook, part of the skill this session was asked to run (Act 1, "A looping check looks for dead ones"). Subagents are working and that check isn't running. Start it now with CronCreate: cron "*/${EVERY} * * * *", recurring, prompt:\n[crew-check] Run: node "${self}" status ${sid}\n${RULES} When nothing is running and nothing is queued, delete this scheduled check. ${TELL}\nIf there is no CronCreate here, use /loop ${EVERY}m with the same prompt; with neither, run the status command each time a subagent reports. Then end the turn as you were about to.` }; } });
}

const [cmd, sid, id] = process.argv.slice(2);
if (cmd === 'status' && sid) { const st = load(sid); tidy(st); console.log(await report(st)); await locked(sid, (s) => { s.reported = Date.now(); }); }
else if (cmd === 'free' && sid && id) { const had = await locked(sid, (st) => { const h = !!st.slots[bare(id)]; delete st.slots[bare(id)]; return h; }); console.log(had ? `freed ${bare(id)}` : `${bare(id)} was not counted`); }
else if (cmd) { console.error('usage: crew-hook.mjs status <session> | free <session> <agentId>'); process.exitCode = 2; }
else { try { let s = ''; for await (const c of process.stdin) s += c; const out = await hook(JSON.parse(s)); if (out) process.stdout.write(JSON.stringify(out)); } catch (e) { console.error(`buggie crew-hook: ${e.message}`); } }

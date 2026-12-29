# Buggie — Phase 1.10: Abuse and break-in

Part of `/buggie` (`~/.claude/commands/buggie.md`). Executed by `security-engineer`. Standalone with `--abuse`, together with Phase 1.11 (`attack-surface.md`). Staffed whenever strangers can sign up, there is a free allowance, or anything a user or a model writes gets run.

Other checks look at one weakness at a time. A real break-in is a chain of ordinary ones. This phase is built from one, as its owner told it: an assistant app gave each free account 15 messages a day. One person made dozens of accounts in minutes, so the limit meant nothing. The way in ran through the app's own code tool, which had stayed reachable for months without being part of the offer **and ran on the same server as the app**. So what they ran there could read the code and the keys. They took the source and the provider keys, saved tens of thousands of words of their own code in the account, and left a recorder behind. Each step alone might have been filed as "add rate limiting, later".

**Follow the chain, not the list.** Start as a stranger with a free account and ask at every step: what does this give me that I didn't have, and what can I do next?

**Rules for the live parts.** Only a scratch instance on this machine, with made-up secrets, a fake model (`fault-proxy.mjs`) and a copy of the data. Never a live site, never a third party's service, never a real key. Prove access with a harmless marker, never with a working attack left behind. Something that can't be shown this way stays `PROBABLE`, with the path traced in code.

---

## N — One person, many accounts

**N1. How many accounts can one person make in ten minutes?** Measure it (drill below). Look for limits on sign-up per network address and per device, not only on login. Is every way in covered: email, social sign-in, invite links, the raw API, a mobile endpoint, an old version of the route?

**N2. Nothing costly before proof of a real person.** The free allowance starts after the email is confirmed, checked on the server. Are `a+1@x.com`, `a+2@x.com` and dotted Gmail addresses counted as one person, and known throwaway mail domains refused or held?

**N3. The allowance holds across accounts.** A limit of 15 a day per account is 1,050 a day for someone with 70. Is there also a limit per network address, and **one ceiling for all free use together**, with a stop when it is reached? Without that ceiling the answer to "what can free users cost us today?" is "anything".

**N4. The count can't be reset or dodged.** Kept on the server, in shared storage, raised in one atomic step **before** the work. Try: 30 requests at once, a new chat, clearing cookies, deleting and recreating the account, changing the time zone, a second route to the same feature, an id or plan sent by the browser, a stopped stream.

**N5. The address used for limits is the real one.** `X-Forwarded-For` taken as sent lets the caller choose a new address for every request. It may be trusted only from the app's own proxy, and the server must not be reachable around that proxy.

**N6. Somebody hears about it.** An alert on a burst of sign-ups and on many accounts from one address or device, and a switch that pauses sign-ups or free use without a release.

---

## X — Running code that a user or a model wrote

**X1. Find every place that runs it.** Code runners, "preview", "test this script", notebooks, formula and template fields, plug-ins, workflow steps, data-analysis tools, agents with a shell, converters that call a command. In code: `eval`, `new Function`, `vm`, `vm2`, `child_process`, `subprocess`, `exec(`, `os.system`, `pickle`, template engines fed user text, `docker run`. `sec-scan.mjs` reports the JavaScript ones as `runs-code`; search the other languages yourself. **Include model output**: a chatbot that runs the code it writes runs whatever a visitor asks it to write.

**X2. It must not run where the app lives.** Same process, same container or same server account as the app is **CRITICAL** when a free user can reach it. Node's `vm`, `vm2`, removing words such as `import os`, and asking the model to refuse are not barriers. A plain container on the app's own server is a thin one. What counts: a separate machine or micro-VM made for this, one per run, thrown away afterwards.

**X3. What can the code reach?** On scratch, plant a made-up secret (`CANARY_KEY=canary-123`) in the app's settings, then submit small programs that only report yes or no, or print the marker:

| Try to | Must happen |
|---|---|
| print the environment | no canary, no app setting |
| read `.env`, the app's source, `/proc/1/environ`, home folder, mounted folders, the Docker socket | not there |
| write into the app's folder or its public folder | refused |
| connect to a listener you started on this machine, the database, other internal services | refused |
| reach the hosting provider's metadata address | refused (check the network rule; don't call it on a real cloud machine) |
| leave a process running, read what the previous run left | gone after the run |
| loop forever, take all memory, print 100 MB, start many processes | stopped, and the app stays quick |

**X4. The run is limited and recorded.** Time, memory, output size, process count and runs per person; who ran what, kept outside the runner.

**X5. The assistant is not a way in.** Tools the model may call have the rights of the person chatting, never of the app. Its prompt, files and search hold no keys, source or other customers' data. Ask for each through the chat and follow in the code what would come back (Phase 1.9 J).

---

## F — Reachable but not on offer

**F1. Compare what is reachable with what is offered.** List every route, page, tool, bot and background endpoint that answers. Set it against the menu, the pricing page, the README and what the owner says is sold. **Everything reachable that nobody offers is a finding**: old demos, template leftovers, test bots, `/debug`, `/admin-old`, previous API versions, preview deployments, old subdomains. Hidden from the menu is not switched off. Severity follows what it can do; one that runs code or spends money is at least HIGH.

**F2. Ask the owner about each one**: keep, protect or remove. Removing the route counts; removing the link doesn't.

---

## B — How far one break-in goes

**B1. Assume the app server is taken.** List what the attacker now holds: each key and what it allows, the database and its rights, storage, mail sending, the deploy key, the code host, other apps on the same server. Each item that isn't needed there is a finding (Phase 1.8 S6).

**B2. Keys that are stolen do little.** A spending cap and an alert **at the provider**, narrow rights, address limits where offered, one key per app and environment. In the case above the cap on the AI key is what kept the bill small. A cap only in the app's own code is gone once the key is.

**B3. The app can't rewrite itself.** The running process can't write to its own code, start-up files, scheduled jobs or public folder. If it can, one upload becomes a permanent way in.

---

## P — What gets left behind

**P1. Can a user store something that later runs?** Saved snippets, bot settings, profile fields, uploads or custom HTML shown to staff or other customers on the app's own address: a saved script can record what they type and see. Look for a separate address for user content, escaping, and a content security policy that names the allowed scripts and connections.

**P2. Size limits on everything saved.** Longest message, snippet and file, and a total per account.

**P3. Would a planted change be noticed?** Compare what is running with the last release: changed or extra files, script tags nobody added, new admins, API keys, webhooks, sign-in apps, scheduled jobs, SSH keys, database users and triggers. Is there a check that does this, or would someone need luck?

**P4. Signs it has already happened.** With read access to logs or a copy of the data, look: sign-ups per hour and per address, accounts with one-off activity minutes after creation, unusually large saved texts, provider use that doesn't match the app's own count, unknown scripts. If you find signs of a live break-in, **stop the review and tell the person at once**, without changing or deleting anything: it is evidence.

---

## E — Getting them out

**E1. The first ten minutes are written down**, each step possible without the app itself: pause sign-ups, switch off one feature, end every session, block provider keys at the provider, take the app offline.

**E2. Evidence first.** Copy the disk, logs and database before cleaning, and keep logs somewhere the app server can't erase.

**E3. Rebuild, don't clean.** A server someone else controlled is replaced from the code host after that code has been checked for planted changes. **All** secrets are replaced, from a clean computer and only after the hole is closed; otherwise the new ones are taken the same way. A new server running the same code with the same hole is the same break-in again.

**E4. Who must be told.** If customers' data could be read, the owner needs to know which and whose (Phase 1.8 I3), and to ask a lawyer about notice periods.

---

## The drill

Copy the app to scratch with made-up settings, then:

1. **Accounts and allowance.** `abuse-probe.mjs` makes accounts from one address, checks the allowance with everything sent at once, and tries a made-up `X-Forwarded-For`. It only talks to this machine.
   ```bash
   node ~/.claude/buggie/scripts/abuse-probe.mjs --signup http://127.0.0.1:4000/api/signup \
     --body '{"email":"{{email}}","password":"{{password}}"}' --use http://127.0.0.1:4000/api/chat --use-body '{"message":"hi"}' --allowance 15
   ```
2. **The code tool**, if there is one: the X3 table, row by row.
3. **Reachable routes** nobody offers (F1), each called signed out and with a fresh free account.
4. **The whole chain**, written as one finding when it connects: *stranger → N accounts → which feature → what it reached → what could be left there*. Its severity is that of the last step reached. Name the **one** fix that breaks it earliest, then the others.

## Severity

- **CRITICAL**: a stranger or free user can run code where the app or its secrets live, or read a secret.
- **HIGH**: free use has no ceiling across accounts on something that costs money; saved content runs in staff's or customers' browsers; a forgotten route that runs code or spends.
- **MEDIUM**: unlimited sign-ups where an account gives little; no alert or pause switch; no plan for a break-in.

Don't file "add a captcha" alone. A captcha slows one kind of script; the ceiling in N3 is what holds.

## Coverage for this phase

`depth` answers N1–N6, X1–X5, F1–F2, B1–B3, P1–P4 and E1–E4, each with a citation, a measurement, or `unknown — needs <what>`. `executed` lists what the drill returned: accounts made and in how many seconds, uses allowed against the stated allowance, and each X3 row.

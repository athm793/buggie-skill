# Brief for every agent on this run

Fill in every line, or delete it. Agents take this as fact: put in only what was checked today, and write anything unsure as a question.

## The app
- What it is, for whom, in two sentences:
- Repo root (quote it, paths can hold spaces): `"<root>"`, at commit:
- Ignore: `.claude/`, `node_modules/`, build output, `.buggie/` except the files named here.

## The feature on the table
- Feature and its rows on the map: `F__`, in `.buggie/feature-map.md`. **You work on this feature only.** Anything you notice elsewhere goes in COVERAGE `skipped` as one line.
- Who uses it, and the audience names to use in results (owner, member, visitor...):
- The largest real record of each kind, and the one with every optional part on (address of each):

## Evidence already gathered
- What already failed before this run, which is not a finding: `.buggie/baseline-green.json`
- Promises and journeys: `.buggie/promises.json`. Files that break often: `.buggie/hotspots.json`. For a change: `.buggie/task-check.json`
- Scanner output (candidates; don't run them again): `<run>/evidence/`. Pictures and measurements: `<run>/screens/screens.json`
- Learnings that still hold (check that the cited guard covers your case before relying on one):

## Production facts
- What sits in front of the app, how many copies run, limits, which outside services are really connected:

## The private copy
- Address, how to sign in as each audience, your own test address header:
- Database and logs, read how:
- Fake outside services: `POST <fake>/__rules?agent=<your label>`, with a `match` found only in your own test data. A 400 tells you what to correct.
- Things that are true of the copy and not of the app (not findings):
- Browser, in an `.mjs` file: `const { open } = await import("file:///<full path to .claude, with forward slashes>/buggie/scripts/browser.mjs")`. Always `await close()`. Don't use the person's own Chrome while others are working.
- One heavy job at a time (load test, encode, build): run it through `heavy.sh` where the copy has one.

## Rules, word for word
1. Never touch the live app or real data. Off limits:
2. Never spend money. No paid service, no real key. What can't be proven without spending stays UNVERIFIED.
3. Change no file in the repo. Write only to your own scratch folder:
4. Harmless proofs only. Name test data `buggie-test-<your label>-...`.
5. Stop only what you started, by its PID: note it when you start it, or find it from your own port (`netstat -ano | grep :<port>`, `lsof -ti:<port>`). Never by name (`taskkill /IM`, `killall`, `pkill`), here or over ssh.
6. If you can't delete your test data, don't fight the safety check. List it under `left_behind` with its exact id: the main thread deletes it.

## Your answer: the shape in your own agent file, and nothing else
If your file asks for findings, return a JSON array whose records also have these fields. `confidence` is `CONFIRMED` only for what you ran and saw. `promise`, `journey` and `variant_of` only when they apply.
Findings: `{"id":"<LABEL>-01","type":"BUG|UI|SMELL|ARCH|PERF|A11Y|MOBILE|SEC|PM|DOC","severity":"","confidence":"CONFIRMED|PROBABLE|UNVERIFIED","category":"","file":"real/path","anchor":"bare function or component name","claim":"one sentence","evidence":"what you did and saw, with numbers","trigger":"","impact":"","fix":"smallest change that works","is_defect":true,"screen":"F02.04","promise":"P04","journey":"J02","variant_of":""}`
Last element: `{"type":"COVERAGE","covered":[],"skipped":["what, and why"],"depth":[{"file":"","question":"","answer":"","cite":"file:anchor","verdict":"guarded|finding|unknown"}],"screens":[{"id":"F02.04","audience":"visitor","width":375,"shot":"path/to/picture.png","record":"largest: 11 modules"}],"new_screens":["anything you met that isn't on the map, and how it opens"],"largest_records":["course: 6 hours, 11 modules"],"promises_checked":[],"executed":["what you really ran"],"left_behind":[{"where":"table or folder","id":"exact id"}]}`

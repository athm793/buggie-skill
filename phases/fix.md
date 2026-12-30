# Buggie: Phase 4, fixing

Part of `/buggie` (`~/.claude/commands/buggie.md`). Read only when fixing: with `--fix`, or when the person agreed named changes for the feature on the table.

The order: units (4a) → fixers (4b) → handovers in the code (4b.3) → fresh reviewers until clean (4b.4) → one verification (4c) → commit (4d). `fix-gate.mjs check` decides when it is over.

Eligible: **CONFIRMED** findings of this feature, in scope (or app-wide only with `--fix-wide`). PROBABLE/UNVERIFIED and any UI/PM change require explicit user go-ahead. Anything touching **auth, payments, security, migrations, or destructive paths** requires `--approve` confirmation regardless of flags.

## 4a — Group into disjoint units

Partition the eligible findings into **units whose file sets do not overlap** — no two units may name the same file. Unit size is whatever keeps the files disjoint; a unit is usually one subsystem (`auth-users`, `crm`, `scheduling`). A path-rule script (`own.cjs` that prints the owning unit of a file) beats a table: 11 fixers, 300 files, no collisions. Print the unit table with its file list before dispatching, and mark units touching auth/payments/deletion as **sensitive**.

If two findings must edit the same file, they go in the **same** unit. Concurrent edits to one file corrupt both.

**Fix a root cause as a cause.** When a cluster from `root-causes.json` has a systemic fix (a missing helper, constraint or type), make that one unit: build the mechanism once and move every member onto it, rather than patching each symptom separately. Patching nine routes nine ways is how the cluster formed in the first place. The commit names the cluster id and every member fingerprint.

## 4b — Dispatch fixers in parallel

One `surgical-fixer` per unit, **at most three subagents at once**, reviewers and skeptics included; start the next as one finishes, and keep the check for dead ones running (`buggie.md` Act 1). Each prompt carries: the unit's exact file list, the findings with their stated fixes, the project conventions the fixer must follow (read from `CLAUDE.md` and neighbouring code), and the concurrency contract:

> Edit ONLY your listed files — other agents are editing others right now. Do not run the build, typecheck, or tests; a shared verification runs after. Do not commit or touch git state.

Sensitive units are confirmed with the user first, one at a time, regardless of `--approve`. Under `--dry-run`, fixers report the diff they *would* apply and edit nothing.

**Fix with the least new code.** Every fixer prompt carries this order, and the fixer stops at the first step that solves the problem: (1) does the broken code need to exist at all, or is deleting it the fix? (2) does the codebase already have a helper that does this? use it; (3) the language or platform? (4) an installed dependency? (5) a one-line change? (6) only then, new code, as little as does the job. The fixer reports `lines_added` and `lines_removed` per finding. A fix that adds more than about 40 lines, or a new file, a new abstraction or a new dependency, must say in one sentence why nothing smaller works; the main thread reads that sentence before accepting it. A smaller fix has fewer places for a new bug. **Never** shrink a fix by dropping validation, error handling, a security check or accessibility.

A fixer may return `applied: false` with a reason. **That is a success, not a failure** — it means the finding was wrong and the skeptic missed it. Record it and reopen the finding as refuted.

Dispatch a unit as soon as all of its findings have verdicts; don't hold every unit for the slowest skeptic. One skeptic can take a whole specialist's batch (7-11 claims, one verdict each) and still judge each claim on its own: that kept a 6-specialist run to 8 skeptic agents with no loss of refutation quality.

**Read each fixer's summary for policy choices before committing.** A fixer optimises the finding in front of it and can't see the product around it. Seen: a per-IP rate limit put on a thumbnail route that email providers' shared image proxies hit for every recipient, so a normal send would have got generic thumbnails.

The main thread can keep one unit for itself (the coupled server + client change, e.g. a version number added to a table, its routes and the tab that sends it) while the fixers run. Typecheck after each unit returns, not only at the end. When a fix is meant to change measured behaviour (a queue no longer blocking, a retry path), prove it on the private copy with the run's own test data (upload, watch the logs, delete it) before calling it done.

Write multi-line commit messages with `git commit -F <file>` or a quoted heredoc. `$'\n'` inside a double-quoted `-m` goes in literally and puts the whole body on the subject line.

**Only after the person said yes to touching the live app:** code paths no local environment can run (SQL against the real schema, container-only binaries) get exercised live right after the deploy, through the product's own API, then the test data is removed. Say which fixes were only verified this way.

**The fix brief holds the contracts** (`<run>/FIX-BRIEF.md`, made by `run-kit.mjs new`): schema columns one unit adds and others use, helpers one unit creates with their exact signatures, the project's conventions. Units that depend on another unit's helper can then run at the same time. Schema stays with the main thread. Expect every fixer to return `out_of_scope_observed`: apply those as each unit finishes, while the others still run, and start fixers before the twin hunt ends, sending each twin to the fixer that owns the file.

**Check what fixers write into always-run files before deploying.** A schema file that re-runs on every start came back with `do $ begin … end $;` (single `$`), which would have stopped every boot. Apply such files to a restored copy of the live database, twice, as the app's own login, before the push. With no copy to hand, and the person's yes to touching the live database, a cheap equivalent is one `psql -v ON_ERROR_STOP=1` run of `begin; \i schema.sql; \i schema.sql; rollback;` as that login on the live database while the app is idle: it proves both runs succeed and persists nothing.

**A query a fixer couldn't run is unverified, even if the mechanism is.** ClickHouse external data was proven with a 20,000-row table, yet the real list query using it hit `TOO_MANY_QUERY_PLAN_OPTIMIZATIONS` live (a `transform()` over an external table's `groupArray`, inside joins). Capture the exact SQL the code builds, run it against the real engine, ship the version that works.

**Never end a fix round with a "left open" or "accepted risk" list.** Every finding is fixed, or brought to the user as a real decision with choices. "Needs a schema change / a setting / a history table" is the fix, not the reason to stop. What a fixer declined for any reason other than the finding being wrong, and its `out_of_scope_observed` items, go to a second round, not into the report.

**Prove a security fix with a real request, not just the forged one.** Removing a hook key and checking "upload complete" via tusd's `.info` `Offset == Size` refused a forged call and also every real upload: tusd's file store leaves `Offset` at 0, so the file's size on disk is the only progress. Always pair the "attack is refused" test with "the genuine flow still works".

**After every fix round, list and stop what the fixers left running.** A fixer can finish while a shell it started keeps going (seen: a disk-wide search still alive 1.5 h later). List node/bash/find/python processes started since the round began, ask the owning fixer or check the command line, and stop leftovers by PID with their children. Never by name.

**Fixes that land in always-run or edge-compiled files need a real `next build`, not just tsc and tests.** `instrumentation.ts` is compiled for the edge runtime too: a server-only import behind `if (NEXT_RUNTIME !== "nodejs") return;` is still bundled and fails the build (`node:crypto` UnhandledScheme). Put server-only imports inside `if (process.env.NEXT_RUNTIME === "nodejs") { … }`, or in their own module imported there.

**A copy/default fixed in code may not be what is live.** Admin-editable text (policies, page copy) is often saved in the database or KV, with the code default used only when nothing is saved. Check the live store before calling a copy finding fixed. To change saved text without a staff login, write the value exactly as the app's save function does (including its history entry), after checking nothing changed since you read it, and keep any hand edits staff made.

**If the deploy runs the tests, run them in the deploy's own container before pushing.** The server ran the jsdom screen tests about 4× slower than the laptop, so they hit the 5 s test and 1 s `waitFor` limits and blocked every release, while passing locally. Run `docker run node:<same image> … npx vitest run` on the server first. Raise limits only there (an env var set in the Dockerfile), not locally.

**Gate the push on the test exit code with `if`, never with `;` or `&&` across a pipe.** A `vitest … > log; grep …; git push` chain pushed a commit whose run had a failure.

**Sweep every screen after a UI round, in headless Chrome at 375 and 1280**, logging overflowing elements, console errors and every 4xx/5xx response, and run it three times. It found what the fixers' own reports could not: a help list 730 px wide on a phone, the owner's own preview 404ing, and 502s from the app closing keep-alive connections the proxy reused.

## 4b.2 — Know when to stop

An automatic fixer does the most damage after it has started to go wrong: one failed fix makes the next one more likely, because the tree it works on is no longer the one the findings were written against. So every fix round has brakes, and they apply in `--ultra` and to the main thread's own unit too.

- **Every fix gets a result**, recorded in `run-<stamp>/fix-log.json`: `verified` (its repro now passes and its regression test passed 4c.2), `best-effort` (applied, but nothing could prove it; say why), or `reverted` (it broke something, or its repro still fails).
- **Reverting undoes the fix and keeps the test.** The regression test stays, marked skipped with the finding's fingerprint (`it.skip`, `@pytest.mark.skip(reason="BUG-a3f9: fix reverted")`), so the bug stays recorded and the next attempt starts with a test that fails. A revert never touches the user's own uncommitted changes.
- **Pause after every 5 applied fixes, and after every revert**: re-run typecheck and the tests that cover the files touched so far, and compare with the baseline. Continue only if nothing newly broke.
- **Stop the round** on any of: **2 reverts** in the round; a fixer editing a file outside its unit; a newly broken test that no unit owns; or `--max-fixes` (default 50) applied fixes. Then commit what is `verified`, and bring the rest to the user as one decision: what was attempted, what reverted and why, and what is still unfixed. This is not a "left open" list: it is a stop with the evidence, and the user chooses whether to continue.
- **A fix that edits more than its finding needs is reverted**, even if it passes: unrelated edits are where the next regression comes from.

## 4b.3 — Nothing lost between fixers

A fix often has a second half in somebody else's file. A dozen of these were once promised and never made. Fixers list each one in `handed_off`, with the exact text that must end up in the code. Save each fixer's answer (`collect.mjs "<run>" --to fixes billing=<agentId> ...`, which also records who made it), then:

```bash
node ~/.claude/buggie/scripts/fix-gate.mjs handoffs "<root>" --run "<run>"      # APPLIED or MISSING, per handover
node ~/.claude/buggie/scripts/tx-scan.mjs "<root>"                              # did a fix open a second connection inside a transaction?
```

Apply everything marked MISSING before the review starts.

## 4b.3b — Traps that fixes fall into

- **A new marker in stored state** (a baseline, a version, a "seen" flag): run the new code once on state the old code wrote. Without a rule for it, the first run after an update swallows or invents a round of changes.
- **"Not answered" stored over "answered no"** loses the knowledge that makes the next answer news. Only something never read may become unknown.
- **One row becomes one per owner**: every unscoped list, count, badge and dismissal now sees double. Look for all of them.
- **A key built to match two sources** can also merge two real events. Try two of them on the same day.
- **A list of things deleted** needs the date and a way out, or something genuinely new at the same address is refused for good.
- **Fixed one twin**: when a run, delete or retry path is fixed for one kind of job, open its sibling in the same turn.
- **A hand-written copy of a library's rule** (a stemmer, a parser) is compared with the real one over thousands of inputs, not a handful.
- **Script stop buttons**: any HTTP answer is not "our app", and a slow one is not "not running". Ask the app who it is before ending a process.
- **Tests that die at launch** ("Fatal process out of memory", "spawn UNKNOWN", empty logs) mean the computer is full, not that the code broke. Run fewer side by side and repeat all of them.
- **Before publishing, run the exact command the project's CI runs**, not only a faster one of your own. Giving each test file its own database hid two failures that only the shared one shows.
- **On Windows**, stopping an `npx` task leaves its child holding the port. Find it by the port and check its command line before stopping it.

## 4b.4 — Every fix is re-checked by someone who didn't write it (required)

Not optional, not only for sensitive units, not replaced by a green test run. One large round, every check green, held about 40 new mistakes, one worse than what it fixed: a save that asked for a second database connection inside a transaction, so six saves at once froze the app. On another, 112 fixes hid 5 new CRITICAL or HIGH bugs.

1. `fix-gate.mjs split "<root>" --run "<run>" --base <commit before the round>` writes one diff per unit and prints its id. Files under `nobody` are in no fixer's list. What you changed yourself (a unit you kept, schema, a handover you applied, `.buggierc.json`) goes in `<run>/fixes/main.json`: `{"unit": "main", "fixer": "main thread", "files_touched": ["db/schema.sql"]}`, and is reviewed like any other unit. For anything else, find out who changed it.
2. One **fresh** reviewer per part (`code-reviewer`; `backend-architect` or `security-engineer` for sensitive parts). They get the diff, the findings it was meant to fix, and the private copy, and three questions: is each finding really gone, what did the change break around it, and what happens with several requests at once, no rows, old rows, and a second customer? Alongside them, **resume the finders** (`SendMessage`): they still hold their reproduction scripts.
   **One clean-looking round is not enough.** On one project the re-checks of the fixes found 12, 8, 7, then 18 more defects, some worse than what was being fixed. Plan for several rounds, and give each one the diff since the last.
3. The reviewer puts the diff id in its COVERAGE as `"diff"`. Save the answer with `collect.mjs "<run>" --to review billing.r1=<agentId>`: unit, round, who.
4. Send what they find, LOWs included, back to **the same fixer** (`SendMessage`), and have it return its whole answer again: every file and handover from all its rounds, since the new answer replaces the old. Collect, split, review the parts that changed (`billing.r2`). **Repeat until a round brings nothing above LOW.** Any edit after a review, even for a LOW or during 4c, reopens that part. LOWs you leave don't hold the gate: tell the person about them.
5. `fix-gate.mjs check "<root>" --run "<run>" --base <commit>` must exit 0. It refuses a missing handover, an unreviewed part, a reviewer who is the fixer, a change in nobody's list, and a diff that changed after its review.

- **Test from the state production is in, not the state the scratch copy has reached.** The copy already had several tenants, so "add the second tenant" was never run, and it was broken. Keep one check that starts from a fresh upgrade of the old version.
- **Freeze the code while they check.** Collect everything, then fix in one go.
- An old check suite is worth running on both versions side by side: only the difference counts.
- **Time every screen with realistic rows after the fixes, not only before.** A tidy-up that named each visit's source in one SQL function cost 0.2 ms a row: 8 s for 20,000 visits, with every index in place and every test green. Seed 50,000 rows for one owner, time each endpoint, delete them by id prefix. In Postgres, plain comparisons in a plpgsql function were 40x faster than patterns, and `offset 0` on the inner select keeps a function from being worked out again at each use.
- **Helpers share one machine with the person.** At most 3 at once, tunnel and builds included. Say in every brief: no Docker, no dev server or build, no background commands, one browser at a time. Five helpers that each opened shells, plus one that started Docker, froze the PC.

## 4c — Verify once, against the recorded baseline

After **all** units complete:

1. Confirm no two units reported the same path in `files_touched`. If they did, the tree is suspect — stop, show the collision, and let the user decide before committing anything.
2. Run typecheck + tests + build **once**, and compare against `.buggie/baseline-green.json`. **Only newly-broken things count.** A suite that was already red is not this run's regression, and demanding absolute green on a repo that started red guarantees a false alarm.
3. Re-run each fixed finding's original repro.
4. Regression-check untouched routes against the Phase 2 baseline snapshots.

## 4c.2 — Mutation-verify the regression test (do NOT skip)

The per-fix bar demands "a regression test that fails before and passes after". A green suite proves the second half. **This step proves the first.**

For each fix that shipped a test: **break the fix on purpose and confirm the test notices.** Revert the guard, invert the comparison, drop the added clause — then run the suite. It must FAIL. Restore, confirm green again.

**Confirm the mutation actually landed before believing its result.** `grep -c` the mutated line, or have the mutation script exit non-zero when its pattern does not match. A sed that silently no-ops produces a green run that looks like proof and is worth nothing. This is not hypothetical — it happened three times in one session; each time the run was discarded and redone rather than counted.

**When a fix has several independent parts, mutate each part AND all of them together.** A probe can stay green with one part removed because another part alone still holds (seen: a message flood fixed by rounding + throttling + not answering — removing two parts gave 6.8/s, under the probe's 10/s; removing all three gave 496/s). Report that as defence in depth, not as a test gap, once the all-parts mutation fails.

Browser test scripts that share one test profile leak settings into each other (one test's curse mode changed the next test's behaviour): reset every setting the test depends on at its start.

A mutation that **passes** is a finding about the test, not a success:
- The test asserts on a re-implementation of the logic rather than importing it. (Real case: the rule was mirrored into the test file; replacing the real matcher with `filter(() => true)` left all 213 tests green.) → export the real function and import it.
- The test's fixture never reaches the changed branch. → add the case that discriminates. (Real case: retention tests only ever built dates in one format, so text-comparison and date-comparison could not disagree.)
- The mutation is genuinely behaviour-preserving. → say so explicitly rather than quietly moving on.

Report each mutation and its result in the debrief. `mutation-verified` is a stronger claim than `CONFIRMED` and should be visible as one.

## 4c.3 — Repair the data the bug already wrote

**A code fix stops the bleeding. It does not clean up.** Wrong rows written before the fix stay wrong forever, and they are what the user actually sees. Whenever a Phase 0.9 probe measured a bad population, ask whether it needs a repair — and say either way.

Rules, all learned the hard way:
- **Decide with the SHIPPED function, never a copy.** Import the fixed predicate and let it classify the rows. A re-implementation drifts from the code and deletes the wrong set.
- **Dry-run first, and print a sample of both sides.** What will be removed AND what will be kept. The keep list is where you notice the rule is too aggressive.
- **Assert the classification partitions** — kept + removed must equal the total. If it does not, the rule is unsound; stop.
- **One transaction**, and re-check the fingerprint from 0.9a afterwards: row counts for untouched tables, integrity check.
- **Never touch a row the USER chose.** An explicit watchlist entry, a manual override, a pinned setting — those are their decisions. Spare them, list them, and tell the user which ones you spared and why.
- Ship it as a committed script under `scripts/`, not an inline one-off, so the reasoning survives and it can be re-run.

Under `--dry-run`, report the counts and write nothing. Data repair on a shared/production store always requires explicit confirmation, regardless of `--approve`.

## 4d — Commit and record

**One finding per commit**, `fp:` in the message and its 4b.2 result (`verified` or `best-effort`), in the main thread — never by the fixers. A reverted fix's kept test is committed on its own (`test: regression test for BUG-a3f9 (fix reverted)`). When units overlap in files (a 190-finding round), commit **one unit per commit** with every finding id on the `fp:` line instead; the rollback unit is then the subsystem. Check each diff for leftover debug logs and commented code first. Then mark each finding `fixed` in state so the next run catches a REGRESSION.

A commit that shipped a fix should record, in its message: the measurement that found it, the mutations run and what each one broke, and any data repair with its before/after counts. That is what makes the claim checkable a month later.

Per-fix quality bar, unchanged from v2 and enforced on every unit: root cause traced (not symptom patched) · minimal, style-matching change · blast radius checked · **never widen a permission to resolve a 403** · a regression test that fails before and passes after.

## Small things that cost a round

- `git add -A` picks up strays from agents. Look at `git diff --name-status <base>..HEAD | grep ^A` before pushing.
- A script that cron runs must be 755 in git: a synced file keeps its git mode.
- A fix that depends on how a model answers is only proven by the real model; a fake one proves the parsing. Ask the person for one cheap run, with its likely cost. Without their yes, mark the fix `best-effort`.
- Long inline shell commands get refused by the safety check. Write the script to a file and run that.

### After a rebuilt screen: lessons that held

- Have two fresh agents (one on screens, one on server and workers) read the finished change against the original
  findings. After a build that passed every hands-on test they still found 24 faults, three of them serious.
- The faults hands-on tests miss: progress that only moves after a reload, a saved old setting that a new button
  quietly triggers, a window whose first field is inside a closed `<details>`. `getClientRects()` still counts such a
  field as visible; use `el.checkVisibility()`.
- Test scripts must wait for the screen itself (`waitForSelector`), not a fixed time. Run failing ones alone before
  believing them, and check each remaining failure directly in the page before calling it the script's fault.
- `navigator.sendBeacon` posts don't show as page requests in puppeteer: check the stored rows instead.

- **Trimming a stylesheet by script:** never keep rules by "line starts with": a rule over several lines loses its end and silently breaks everything after it. Cut by whole rules, then check that `{` and `}` balance.
- **A public help or landing text needs its own checker** that traces every sentence in the code. On one app it found 24 false or misleading lines, most of them features that are off until somebody turns them on.
- **Rows and filter can part ways.** Make a list's request fail right after changing its filter, then try "select all" and a bulk action: the old rows often stand under the new filter, so it acts on things nobody sees. Check every list, as they share the code. The server should also refuse a bulk delete that matches more than the person confirmed; test that with an agreed count of 0 on a copy, after a dump.
- **An empty array of SQL fragments** isn't dropped by postgres.js: `${list.map(...)}` with nothing in it becomes a bound value and a syntax error. Guard it, and test each list without a search as well as with one.
- **Test files fetched over ssh:** run nothing else that prints in the same command, and compare checksums before blaming an upload.
- **Counting real visitors** in raw analytics: leave out the team's own views and bots, or the figure you quote to the owner is several times too high.
- **A cookie that exists isn't a sign-in that works.** For every page that shows one thing to visitors and another to members, load it three ways: no cookie, a live session, and an ended one. The third is what a returning person has, and a check on the cookie's name alone sends them to sign in for good.
- **Freeze, don't only stop, a dependency.** `docker pause` on the database found what `docker stop` can't: questions that never get an answer. A status page asking six questions in turn with a 10 s limit each took over 40 s, and an alert loop never reached its third round. Ask once, and skip the rest when that fails.
- **Alerts: test the message, the all-clear and the restart.** Look for: a long but moving queue called stuck, "fixed" said about things that merely couldn't be read, state lost with the database that failed, and a pause that ends by the clock.
- **Tell every helper the standing bans** (such as: never create test videos). A helper that wasn't told made its own.
- **New global class names clash.** In an app with plain CSS, list every class a new stylesheet defines and look for each in the other files. A chat window called `.cv` once emptied a page of another feature, and only a photo of that page showed it.
- **A hand-made job queue loses the request it came from.** Work started by another request runs with that one's company, user or language. Bind each job (`AsyncResource.bind`) where it is added; a promise chain did this for free.
- **Choosing something isn't approving it.** With drafts, check every way to pick, copy, undo or set as default: none may publish what is waiting.
- **Fast hands:** end a drag right after a move and type the moment something is selected. State read "as last drawn" loses the final step or the first letter.
- **Time a drawn picture with its heaviest parts in it** (a photo, soft shadows) and straight after a cold start with nothing kept. A test on a plain one said 150 ms where real ones took 2-6 s. In a WebAssembly card renderer a blurred `box-shadow` can be 70% of the time: blur it natively beforehand.

- **A test that fails once and passes later isn't explained yet.** Look at what was stored before blaming timing. Zero visits looked like slow storage; it was two things: the test browser's closing report said "HeadlessChrome" (set `--user-agent=` as a launch argument, `page.setUserAgent` doesn't cover it), and a real bug where one kind of campaign page never said who was watching.

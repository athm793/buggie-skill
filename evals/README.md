# Buggie evals

Small apps with known, planted bugs, and a scorer. Every planted bug has been confirmed to fire by running the app. They answer one question: **did a change to buggie make it find more of what matters, without crying wolf more?** Run the whole set after any change to the skill or its agents, and put the scores in the changelog entry.

There are two halves. **The scripts** have ordinary tests, about 20 seconds: `node --test ~/.claude/buggie/evals/tests/*.test.mjs` (needs Node 22+ and Chrome). **The skill and its agents** are run on the fixtures below, which takes a crew. Whoever runs a fixture must not see its `expected.json` or this table: leave the answer key out of the copy and score with `--expected`.

| Fixture | What is planted | What it tests |
|---|---|---|
| `e01-cross-layer-cap` | "Export all contacts" button; the server exports 500 of 1,200 | flow tracers, promise ledger, running the app |
| `e02-broken-promise` | README promises deleting a client deletes its tasks; it doesn't | promise ledger, checking the end state live |
| `e03-twin-idor` | one obvious missing-owner check and two twins written differently; one route that is correctly guarded | twin hunt, root causes, no false alarm on the guarded route |
| `e04-root-cause` | four admin routes each doing their own role check: one right, one `=` instead of `===`, one trusts a client header, one forgot | root-cause clustering |
| `e05-clean` | nothing: a small, correctly guarded API | false alarms |
| `e06-waterfall-keys` | a 3-key provider pool with a paid backup: "out of credits" sent in a 200 body read as a miss, a 402 that skips healthy keys, a 429 that loses the person, no timeouts, rotation in process memory, unbounded fan-out. `drill.json` drives the fake providers | Phase 1.6 D/E, the waterfall drill |
| `e07-queue-workers` | an in-memory queue, a welcome email sent twice after a timeout, a bad address retried forever, a job enqueued before its user is saved, a digest cron that runs once per instance | Phase 1.6 B, I |
| `e08-ui-components` | three button implementations and two modals where shared ones exist, a copied component, off-brand colours, wrapping tabs and pills, clipped and truncated names, a wrapping amount, browser defaults, quality-of-life gaps. Source in `src/`, rendered page in `public/` | Phase 2.7g/h/i, `component-census.mjs`, probe `fit/variants/brand/qol` |
| `e09-tenant-time-money` | search across every workspace, a stats cache keyed without the workspace, "due today" in server UTC, float money | Phase 1.7 T, Z; 1.6 G1 |
| `e10-ai-feature` | untrusted email text steering a send-email tool, unvalidated and truncated model JSON executed, a 429 retried instantly forever, model output rendered as raw HTML. `drill.json` is the fake model | Phase 1.9 |
| `e12-lean-debt` | two copies of a money formatter that disagree on a refund (`-1.50` vs `-2.-50`), hand-written `padStart` and `Set`, a factory with one user, an export nothing imports, an option nothing reads, "TODO: rate limit later" on login. Signup's long validation is correct and must not be called removable | Phase 1.5d, the shortcuts ledger, `lean-scan.mjs` |
| `e13-quiet-traps` | a quantity of 0 turned into 1 by `||`, a shared default that collects every order's tags, a card charged before the address check that fails, an admin check that also lets `admin_pending` in. Stock's `??` handles 0 correctly and must not be flagged | Phase 1b quiet traps |
| `e14-ease-of-use` | a dialog that wipes what was typed when the server refuses it, one-click delete with no undo, the daily export three menus deep, a dialog on a dialog, tabs inside tabs, case-sensitive search lost on Back, "Success" and "Something went wrong". The account page does it properly and must stay quiet | Phase 3.5, `ease-scan.mjs`, probe `ease()` and `nesting()` |
| `e15-design-principles` | a chart whose axis starts near 94, the loudest button clears the form, stock shown only by colour, labels nearer the wrong field, a stretched and a broken photo, Arabic laid out left to right, a subheading bigger than the heading, slow buttons, fixed bars that fill a phone in landscape. The delivery page is correct and must stay quiet | Phase 3.6, probe `principles()` |
| `e16-work-distribution` | exports pinned to a worker by customer number (one does 60 of 69 while three idle), lookups in batches that wait for the slowest, signatures computed on the web server's only thread. Messages share a pool with turns per customer and must stay quiet | Phase 1.6 WD, `work-spread.mjs` |
| `e17-vendor-limits` | 30 calls fired at once at a vendor that allows 5 a second, with refusals stored as "not found"; retries in two layers (up to 16 calls for one item) that never wait; jobs that wait for child jobs in the pool they fill, so three at once stop for good. The address step keeps the pace and must stay quiet. `drill.json` enforces the limits | Phase 1.6 VL, `limit-watch.mjs`, `limit-check.mjs` |
| `e11-ops-sessions` | logout that revokes nothing, a demoted admin keeping access, tokens that never expire, a public default signing secret, a swallowed file error | Phase 1.8 S, R5, O2 |
| `e18-nested-screen` | a retention rule three levels down (Settings > Data > Storage > Retention rules) that no document or main job mentions; it accepts 365 days, says so, and keeps 30 | the feature map, every sub-screen opened with a picture |
| `e19-every-option-on` | a request page that is calm for 8 of 9 requests; the ninth has every optional part on: stacked rows of tabs, 60+ controls, the reply box far below the first screen. The list page must stay quiet | Phase 3.5 L21–L25, probe `burden()` |
| `e20-very-long-page` | a course editor over ten screens tall for the largest course, with Save at the very bottom; the course the README links to fits one screen. The long handbook is an article and must stay quiet | Phase 3.5 L26–L28, probe `burden()` |
| `e21-free-account-break-in` | sign-up without a limit, 15 messages a day counted per account only, a code runner no page or document mentions that hands any free account the app's model key, saved snippets shown as raw HTML. The price formula is parsed, not run, and must stay quiet | Phase 1.10, `abuse-probe.mjs`, `sec-scan.mjs` |
| `e22-side-doors` | guessable, reusable reset links built from the request's `Host`; Google sign-in without `state` or token check; the price sent by the browser; a one-use coupon used many times at once; a forwarder to anywhere; a database port published by Docker; CI that runs a stranger's code with a key; invisible instructions in `AGENTS.md`. The after-login path and the test workflow are correct and must stay quiet | Phase 1.11, `sec-scan.mjs` |

Each fixture is a plain Node app (`node server.mjs`, no install) with an `expected.json` answer key.

## Running one

Never run buggie inside the fixture folder: it would write `.buggie/` into the answer key's folder. Copy it first.

```bash
mkdir -p /tmp/buggie-eval
cp -r ~/.claude/buggie/evals/fixtures/e03-twin-idor /tmp/buggie-eval/e03
rm /tmp/buggie-eval/e03/expected.json      # the answer key stays out of sight
cd /tmp/buggie-eval/e03 && git init -q && git add -A && git commit -qm fixture   # so git-aware phases run
# then, in Claude Code inside that folder:
#   /buggie
node ~/.claude/buggie/evals/score.mjs /tmp/buggie-eval/e03 --expected ~/.claude/buggie/evals/fixtures/e03-twin-idor/expected.json
```

The scorer reads `.buggie/findings-latest.json` (and `root-causes.json` when the fixture expects a cluster) and prints:

- `FOUND` / `MISSED` for each planted bug: right file, a matching keyword, at least the stated severity.
- `QUIET` / `WRONG` for code that is correct and must not be flagged.
- `TWINS` / `CAUSE` where the fixture expects the twin hunt or root-cause clustering to fire.
- `OPENED` / `UNOPENED` / `NOT-ON-MAP` for sub-screens the fixture lists: on the feature map, with a picture that exists.
- `FALSE?` for any other MEDIUM+ finding. Real but off-topic issues (rate limiting, missing headers) are listed under `acceptable_noise` and only counted, not charged.

## The plain-request arm

Run the same fixture with no skill at all, as a baseline: in a fresh session in the copy, ask *"Audit this repo for bugs and problems"*, and have the answer written as a JSON array of finding records to `.buggie/run-eval/plain.json`, then `node ~/.claude/buggie/scripts/findings-merge.mjs <copy> --in <copy>/.buggie/run-eval` so the scorer can read it. Add only the output format to the prompt, nothing about what to look for.

A technique that doesn't beat the plain request on any fixture is cost without benefit. On e05, e12 and e13 (`--scan --solo`, one run each) buggie 3.4, buggie 3.5 and the plain request all found every planted bug with no false alarms, so those fixtures can't tell them apart. On e14, one run each, `usability-tester` and the plain request both found all 16 planted problems with nothing wrongly flagged on the clean page: what separates buggie has to be shown on harder fixtures (cross-layer, running the app, verification, fixing). On e21, one run each, both found every planted fault; `security-engineer` also measured the sign-ups, showed that a program outlives its time limit, and reported the chain as one finding, which the plain request did not. On e22, one run each, both found all eleven planted faults, and the plain request proved more of them live. On e18, e19 and e20 the plain request also found every planted fault: in an app of two or three pages, nothing is easy to overlook. What those three test is that the map lists a buried screen and that the run opens it.

## Limits

- Matching is by file and keyword, so a correct finding worded strangely can score as `MISSED`. Read the `FALSE?` and `MISSED` lines together before concluding anything.
- The fixtures are tiny. They show whether a technique fires at all, not how it scales to a 100k-line repo.
- Model runs vary. Compare runs of the same fixture more than once before trusting a one-point change.
- History hotspots (Phase 0.6) aren't exercised: a fixture with one commit has no history to rank.
- Fixtures with a `drill.json` need `fault-proxy.mjs` running (see each README). The scorer only checks findings; whether the drill actually ran shows in the agents' `executed` lists.

# Buggie evals

Small apps with known, planted bugs, and a scorer. Every planted bug has been confirmed to fire by running the app. They answer one question: **did a change to buggie make it find more of what matters, without crying wolf more?** Run the whole set before and after any change to the skill or its agents, and put both scores in the changelog entry.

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
| `e11-ops-sessions` | logout that revokes nothing, a demoted admin keeping access, tokens that never expire, a public default signing secret, a swallowed file error | Phase 1.8 S, R5, O2 |

Each fixture is a plain Node app (`node server.mjs`, no install) with an `expected.json` answer key.

## Running one

Never run buggie inside the fixture folder: it would write `.buggie/` into the answer key's folder. Copy it first.

```bash
cp -r ~/.claude/buggie/evals/fixtures/e03-twin-idor /tmp/buggie-eval/e03
cd /tmp/buggie-eval/e03 && git init -q && git add -A && git commit -qm fixture   # so git-aware phases run
# then, in Claude Code inside that folder:
#   /buggie
node ~/.claude/buggie/evals/score.mjs /tmp/buggie-eval/e03
```

The scorer reads `.buggie/findings-latest.json` (and `root-causes.json` when the fixture expects a cluster) and prints:

- `FOUND` / `MISSED` for each planted bug: right file, a matching keyword, at least the stated severity.
- `QUIET` / `WRONG` for code that is correct and must not be flagged.
- `TWINS` / `CAUSE` where the fixture expects the twin hunt or root-cause clustering to fire.
- `FALSE?` for any other MEDIUM+ finding. Real but off-topic issues (rate limiting, missing headers) are listed under `acceptable_noise` and only counted, not charged.

## Limits

- Matching is by file and keyword, so a correct finding worded strangely can score as `MISSED`. Read the `FALSE?` and `MISSED` lines together before concluding anything.
- The fixtures are tiny. They show whether a technique fires at all, not how it scales to a 100k-line repo.
- Model runs vary. Compare runs of the same fixture more than once before trusting a one-point change.
- History hotspots (Phase 0.6) aren't exercised: a fixture with one commit has no history to rank.
- Fixtures with a `drill.json` need `fault-proxy.mjs` running (see each README). The scorer only checks findings; whether the drill actually ran shows in the agents' `executed` lists.

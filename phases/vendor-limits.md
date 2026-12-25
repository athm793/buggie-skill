# Buggie — Phase 1.6 section VL: vendor limits and steps that depend on each other

Part of Phase 1.6 (`api-backend.md`). Owned by `reliability-engineer`.

Section D asks whether one call to a vendor is handled well, and E whether the next provider takes over. This section asks about **all the calls together**: does the app stay inside what each vendor allows, does it use what it pays for, and do the steps that feed each other keep pace when a vendor says "slow down"?

## Ground rules

- **Never probe a real vendor to find its limit.** Hitting it on purpose costs money, can get the account blocked, and usually breaks the vendor's terms. Limits come from the vendor's documentation, the account's plan, and the headers on calls the app already makes. Load goes to `fault-proxy.mjs`, set to enforce the same limits.
- **Read the vendor's page in this run**, and cite it. Limits change and differ by plan, so a remembered number is `UNVERIFIED`. If the plan is unknown, ask for it in the report; don't guess the top tier.
- **More keys isn't more allowance** when the limit is per account, and using extra keys or accounts to get round a limit may break the vendor's terms. Report it, never suggest it.
- Inside the limit isn't enough: a run at 10% of the allowance while people wait is a finding too.

## Step 1 — the limits table

One row per vendor **and endpoint group**, saved for the tool as `limits.json` in the run folder (return it in COVERAGE as `"limits"` if you can't write there):

| Vendor | Limit (each kind) | Counted per | Source (link, plan) | In our config as | Callers (routes, jobs, crons) | Processes × concurrency |
|---|---|---|---|---|---|---|

```json
{ "api.vendor.com": { "rates": [ { "requests": 5, "seconds": 1 }, { "requests": 1000, "seconds": 86400 } ], "concurrent": 3, "per": "key", "source": "https://vendor.com/docs/limits" } }
```

`"per"` is `"key"` or `"account"`. The name is the host the app calls, or host and path start (`api.vendor.com/v1/search`) for a limit on one endpoint. A host's own entry counts every call to it. **Against the fake provider, use the fake provider's names**: `127.0.0.1:4821/logos` for a `limit-watch` log, `/logos` for a `fault-proxy --log` file.

## Step 2 — the checks

### Knowing the limits

- **VL1. Every vendor's limit is written down** with its source and plan, in one place the code reads. A bare `sleep(200)` with no reason is a guess somebody made once.
- **VL2. Every kind of limit is covered.** Per second, minute and day; at the same time; tokens, credits or rows; per endpoint; size of a batch; how fast traffic may ramp up. Staying under one and breaking another is common.
- **VL3. The right owner.** Is it counted per key, account, IP address or end user? Test and live environments, other products and colleagues' scripts may share the same allowance.

### Staying inside them

- **VL4. One gate for every caller.** Routes, jobs, crons, retries, admin tools and one-off scripts all pass the same limiter for a vendor. One path around it is enough to break the limit.
- **VL5. The gate is shared between processes.** A limiter in memory allows its full rate **in each process**: 5 a second × 4 workers = 20. It needs shared state (Redis, a database row, one dedicated worker), or an exact split that follows the number of processes. Prove it with two processes running.
- **VL6. Rate and concurrency are both limited.** A concurrency cap alone doesn't cap the rate: 3 at a time at 100ms each is 30 a second. In progress = rate × duration (Little's law) gives the cap that fits.
- **VL7. No bursts at the edges.** "100 per minute" reset on the clock lets 200 through around the boundary. Use a token bucket or a sliding window, and spread the starts. Crons that all fire at :00 are the same problem.
- **VL8. "Slow down" is obeyed.** On 429 (or 503) wait for `Retry-After`, in **both** its forms, seconds and a date. No header: back off exponentially with jitter. The wait applies to every caller of that key, not only the one that was refused. Not every 429 is a rate limit: out of credit or over a spending cap won't clear by waiting (E2).
- **VL9. It slows down before being told.** Where the vendor sends remaining-allowance headers (`RateLimit`, `X-RateLimit-Remaining` and similar), the app reads them. Without them, cut the rate sharply on a 429 and raise it gently (the way TCP does).
- **VL10. Room kept for people.** A bulk job may not use the whole allowance while somebody at the screen needs one call. Reserve a share, or give their calls priority.

### Using what is allowed

- **VL11. Measured use.** During a big run, what share of the allowance was used? Far below it with work waiting: find what holds it back (a low concurrency cap, one call at a time, lockstep batches WD4).
- **VL12. Fewer calls for the same work.** Batch endpoints, asking only for changes, caching answers that don't change, and not looking the same thing up twice in one run.

### Steps that depend on each other

- **VL13. The flow map.** Draw each chain (import → look up → verify → write → notify) with every step's capacity in items per second, counting **calls per item**: 3 calls each at 5 a second is 1.7 items a second. The slowest step sets the pace; the others should match it, not outrun it.
- **VL14. Bounded space between steps.** Each hand-over has a maximum, and when it's full the step before **waits** (backpressure). Without it, a fast first step fills memory while the vendor works at its own speed. Watch memory during the drill.
- **VL15. Nothing is held while waiting for a vendor.** No database transaction or connection, lock, web request or worker slot is kept through a long wait. A worker sleeping 60 seconds for `Retry-After` is a worker lost: put the item back with a time to run instead.
- **VL16. Retries don't multiply.** Count every layer: vendor's library × your client × the job × the user pressing again. 3 × 3 × 3 is 27 calls for one item, sent when the vendor is already struggling. Retry in one layer, with a **budget** (for example, retries may add at most 10% to normal calls).
- **VL17. One vendor's trouble stays its own.** Each vendor has its own pool and a circuit breaker: after repeated failures stop calling, try one call later, then reopen. Steps that don't need that vendor carry on.
- **VL18. No step waits for its own queue.** A job that starts child jobs and waits for them **in the same pool** stops for good once parents fill every slot. The same goes for a pool of database connections where one request needs two. Prove it by running as many parents as there are slots.
- **VL19. Time limits fit inside each other.** The outer limit is longer than everything inside it, including retries and **time spent waiting at the limiter**. Otherwise the caller gives up while the work goes on, then sends it again.
- **VL20. A calm recovery.** When the limit resets or the vendor returns, the backlog is released at the normal rate, not all at once.
- **VL21. The allowance ends mid-run.** The day's quota runs out at item 3,000 of 5,000: the rest pause and continue later from 3,001 (E5, B8), and steps after it cope with a half-finished batch.

### Seeing it

- **VL22. Recorded per vendor and key:** calls, refusals, time spent waiting at the limiter, allowance left. An alert fires at a share of the limit, before the refusals start.
- **VL23. People are told.** "Waiting for the vendor's limit, continues at 14:05" beats a progress bar that stopped. Items not done are shown as not done, never as "no result".

## Step 3 — check the limits during a run

**1. Record the app's own calls.** `limit-watch.mjs` listens to Node's built-in reporting of outgoing calls (`fetch`, `http`, `https`). It changes nothing in the app and stores only the host, the first two parts of the path with ids masked, times, status, limit headers and a short fingerprint of the key. Start **every** process of the scratch app with it:

```bash
export BUGGIE_CALLS=/abs/path/calls.jsonl
node --import file:///abs/path/.claude/buggie/scripts/limit-watch.mjs server.mjs
```

For `next start` and similar, put the `--import …` part in `NODE_OPTIONS`. For other languages, use the fake provider's `--log` file instead; the next tool reads both.

**2. Point the app at the fake provider, enforcing the real limits** with fake keys:

```json
{ "latencyMs": 120, "routes": [ { "prefix": "/logos", "limit": { "requests": 5, "windowMs": 1000, "concurrent": 3, "per": "key" } } ] }
```

 Run the biggest realistic job, with at least two processes if production has them, and use the app by hand meanwhile.

Then repeat a small run with each of these, one at a time, since they find what a healthy vendor hides: `"retryAfter": "date"` in the limit; a rule `{ "hangMs": 60000 }` (never answers); `{ "first": 20, "status": 503 }` (an outage that ends). After each: is the app still up, and does the work finish?

**3. Compare.**

```bash
node ~/.claude/buggie/scripts/limit-check.mjs calls.jsonl --limits "<run>/limits.json" --ci   # --ci: exit 1 when a limit was broken
```

It reports, per vendor and key: the highest rate in any window, the most calls at once, the share of the allowance used, refusals, calls sent before `Retry-After` had passed, how many processes shared the key, and what the vendor's own headers said. A limit in the table that differs from the header is itself a finding (VL1).

**4. Assert:** never over the limit · refusals rare and obeyed · every item ends with one result or one stated failure · memory level · the other steps kept moving · after a 30-second outage of the vendor, the backlog drains without a new wave of refusals.

**5. Real vendors, passively.** If the owner runs `limit-watch.mjs` on their own instance during normal use, or has logs with the vendor's headers, read those. That's the only way real numbers enter the report. Buggie doesn't start it on a live instance itself.

Report in one line: `vendor A · allowed 5/s, peak 31/s · 24 of 30 refused · 24 results lost · 0 of 24 retries waited`.

## The principles, and where each is tested

| Principle | What it says here | Tested by |
|---|---|---|
| Token bucket, sliding window | A steady rate with small bursts, no double burst at the edges | VL7 |
| Little's law | Concurrency = rate × duration | VL6, VL13 |
| Theory of constraints | The slowest step sets the pace | VL13 |
| Backpressure | A full step slows the one before it | VL14 |
| Exponential backoff with jitter | Wait longer each time, not all together | VL8, VL20 |
| Additive increase, multiplicative decrease | Speed up gently, slow down sharply | VL9 |
| Retry budgets | Retries must not become the overload | VL16 |
| Circuit breaker | Stop calling what's down; test it with one call | VL17 |
| Bulkheads | One vendor's failure can't take every worker | VL17, WD8 |
| No circular waiting | Nothing waits for a slot it is itself holding | VL18 |
| Deadlines | Outer time limits hold the inner ones | VL19 |
| Visibility of system status | People know what it is waiting for | VL23 |

As everywhere: name the harm first, the principle second.

## Severity

- **CRITICAL** — a normal run stops the system for good (VL18), one failed or hanging vendor call takes down the whole process, or gets the vendor account suspended for traffic the vendor forbids.
- **HIGH** — refused calls lose work or are stored as "no result"; several processes together break a limit in normal use; one vendor slowing down stops unrelated features.
- **MEDIUM** — refusals recovered but waited for by people; retries that multiply; a large job at a small share of the allowance.
- **LOW** — limits undocumented but respected.

The usual fix is one shared gate per vendor and one place that retries, not a new platform.

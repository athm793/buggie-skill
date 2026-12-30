# Buggie — Phase 1.6: API, background work, concurrency and scale

Part of `/buggie` (`~/.claude/commands/buggie.md`). Executed by `reliability-engineer` (sections B–I) and `backend-architect` (section A, the API contract). Standalone with `--api`.

Every other phase looks at the code as it is at one moment, run once, on one machine, with every dependency up. **Production is none of those things.** Requests arrive at the same time, jobs crash halfway, providers run out of credits, a second server starts, a deploy kills a worker mid-task, and the database holds ten times the rows. Nearly every serious backend failure happens in one of those conditions, and none of them shows up by reading a function top to bottom.

So this phase asks **"what happens when…"** questions of every piece of runtime machinery, and proves the answers on the scratch instance wherever it can.

**Ground rules for this whole phase**

- **Inventory before judgement.** Section 0 builds the map. A check applied to "the backend" in general finds nothing; a check applied to *job `sendDigest` in `jobs/digest.ts`* finds the bug.
- **Answer every question with a citation or a measurement.** "Probably idempotent" is not an answer. Each answer is `guarded (file:anchor)`, `finding`, or `unknown (what would settle it)`.
- **Prove failure behaviour live, never against real providers.** Use `fault-proxy.mjs` (section F) to make a fake provider time out, rate-limit, or run out of credits. Never point a test at a real paid API, and never use a real key from disk.
- **The project's own rules outrank this file.** If the project says "software never decides to spend" or "bulk must equal single-item", check that rule here, and a violation of it is at least HIGH.
- **Severity follows consequence:** lost or duplicated work, wrong data, double billing, or a stuck system is HIGH or CRITICAL. Missing polish (a metric, a header) is MEDIUM or LOW.

---

## 0 — Build the runtime map (always first)

```bash
node ~/.claude/buggie/scripts/backend-census.mjs <root> --json > .buggie/runtime-map.json
```

The census lists, with `file:line`: HTTP route handlers; queue, job and cron registrations (BullMQ, bee-queue, pg-boss, Agenda, Inngest, Trigger.dev, QStash, node-cron, `setInterval`, Vercel cron config); outbound calls (`fetch`, axios, got, SDK clients) and whether a timeout or abort signal is visible on each; env-held API keys and key lists; provider or fallback arrays; module-level mutable state (`new Map()`, `let cache`, arrays mutated at module scope); process signal handlers; `Promise.all` over mapped lists; retry loops; and in-transaction enqueue candidates.

**The census is a starting list, not a verdict.** It finds candidates by pattern; you read each one. Then write the map in plain words into your COVERAGE `depth` entries:

| Entry point | Kind | Triggers | Writes | Calls out to | Runs on |
|---|---|---|---|---|---|
| `POST /api/import` | route | user | `contacts`, enqueues `enrich` | — | web |
| `enrich` | queue job | `POST /api/import` | `contacts.email` | Prospeo → Hunter (waterfall) | worker ×4 |
| `digest` | cron 0 * * * * | schedule | `emails` | Resend | **every web instance** |

The last column is where most scale bugs hide. Write it down even when it feels obvious.

---

## A — The API contract (backend-architect)

For **every** route in the map, answer each question, citing the code.

**A1. Boundary validation.** Is the request body, query and path validated against a schema **on the server** before use (zod, valibot, joi, pydantic, class-validator, or hand-written checks of equal strength)? Check: types, required fields, string lengths, number ranges, enum membership, array lengths, nested objects, unknown extra fields (mass assignment: can a client set `role`, `ownerId`, `credits`, `status`?). A body passed straight to an ORM `create`/`update` is a mass-assignment finding until proven otherwise.

**A2. Size limits.** Is there a cap on body size, upload size, array length in a bulk endpoint, and page size (`?limit=100000`)? Find the framework default and say what it is. An unbounded bulk endpoint is a denial-of-service and a timeout waiting to happen.

**A2b. "Do this to everything that matches."** Four faults, each found in one real app:
- A filter that reads the tables being emptied (has matches, has a tag, full-text hit) finds nothing after the first delete, so the main rows stay and are reported as deleted. The ids must be fixed once, in a temp table, inside the transaction. Test every kind of filter and count the main table afterwards.
- The question counts one filter and the request sends another, because the page is read again after the dialog. Clear the search box and click before the list reloads: "Delete 3" emptied a database. The number, the filter and the newest row have to be taken together and sent back.
- Refusing whenever the count changed makes the action impossible while rows are arriving. Bound it by the newest row at the time of the question instead.
- Sort settings counted as a filter, or the "everything" confirmation dropped, turn a plain "delete all" into a developer's error message.

**A3. Status codes and error shape.** Does every failure return a non-2xx status? Grep for `200` / `res.json({ error` / `return { ok: false` patterns: a 200 carrying an error breaks every client's retry and alerting logic. Is there **one** error shape (`{ error: { code, message } }` or RFC 9457 `application/problem+json`) used everywhere, or does each route invent its own? List the distinct shapes you found with counts. Are 4xx (caller's fault, don't retry) and 5xx (our fault, may retry) used correctly? Is 409 used for conflicts, 422 for validation, 429 with `Retry-After` for rate limits?

**A4. No internals in errors.** Stack traces, SQL text, file paths, provider error bodies, or upstream API keys echoed in responses. Trigger an error on scratch (malformed JSON, wrong type) and read the actual response.

**A5. Idempotency of writes.** For every POST/PUT/PATCH/DELETE that creates something, moves money, sends something, or spends credits: what happens if the client sends it twice (double click, network retry, mobile reconnect)? Look for an idempotency key (`Idempotency-Key` header, client-generated id, unique constraint on a natural key, upsert). **Prove it on scratch:** send the same request twice concurrently and count the resulting rows/sends. Two orders, two emails or two charges from one intent is HIGH.

**A6. Pagination contract.** For every list endpoint:
- Is the order **total and stable**? `ORDER BY created_at` alone is not: ties reorder between pages. It needs a unique tiebreaker (`created_at, id`).
- Offset pagination under concurrent inserts skips or repeats rows. Is that acceptable for this list (a feed), or not (an export, a sync, a "process all")? Anything that must visit every row needs cursor/keyset pagination.
- Does the response say whether there is more (`nextCursor`, `total`, `hasMore`), and is `total` exact or capped? A capped total presented as exact is a finding.
- Can the client request an unbounded page?

**A7. Long work in a request.** Any handler that can run longer than the platform limit (Vercel/Lambda: check `maxDuration`; typical proxies: 30–60 s) must hand off to a job and return a status the client can poll or subscribe to. Look for loops over user-sized lists, waterfalls, AI calls and exports inside a handler.

**A8. Work after the response.** On serverless platforms, code after `res.send()` / a returned `Response`, or a promise that isn't awaited ("fire and forget"), is **frozen or killed** when the response is sent. Grep for un-awaited async calls in handlers and for `waitUntil` / `after()` usage. Each un-awaited side effect on serverless is a finding: it works on localhost and silently drops in production.

**A9. Client disconnects.** When the client aborts (closes the tab mid-export), does expensive work continue? For costly work, is `req.signal` / `AbortSignal` passed down to the database query and outbound calls?

**A10. Rate limiting.** Per user, per key, per IP, on: login, signup, password reset, anything that sends email or SMS, anything that spends credits, any AI endpoint, any expensive query. Where does the limiter keep its counts? **An in-memory limiter is per instance**: with 4 instances, the limit is 4×; on serverless it barely exists. Say which.

**A11. Versioning and breaking changes.** Who consumes this API: only this app's frontend (versioning matters less), a mobile app (old versions live for months), third parties, or webhooks to customers? For external consumers: is there a version in the path or header, and does any recent diff rename or remove a response field? Compare the response shape with every consumer in this repo (frontend types, SDKs, docs). A field the frontend reads that the server no longer sends is a finding the flow tracers will also hit.

**A12. Consistency across the surface.** Bulk vs single (the same events, validation and permissions?), API vs UI path (does the API skip a check the UI form enforces?), import vs create (does the CSV import bypass validation?). Every path that writes the same table must enforce the same rules: list each path and the checks it runs, side by side.

---

## B — Background jobs, queues and workers (reliability-engineer)

For **every** job, queue consumer and scheduled task in the map, answer all of these. A job with unanswered questions is not reviewed.

**B1. Where does the work live?** In a durable store (database table, Redis with persistence, a managed queue) or **in memory** (an array, `setTimeout`, an un-awaited promise, `p-queue` with nothing behind it)? In-memory work is lost on every deploy, crash and scale-down. If users would notice the loss, that's HIGH. Prove it: enqueue 20 items on scratch, kill the process mid-run (by PID), restart, count what survived.

**B2. Delivery guarantee.** At-most-once (may lose), at-least-once (may duplicate) or effectively-once (deduplicated)? Almost every real queue is at-least-once. So:

**B3. Is the handler idempotent?** If the same job runs twice (retry after a timeout, a lease that expired while the first worker was still running, a redelivery after crash), what happens? Duplicate emails, double charges, double credit spend, duplicate rows and doubled counters are the usual results. Look for: a dedupe key checked atomically, a unique constraint, a state transition guarded by a conditional update (`UPDATE … SET status='done' WHERE id=? AND status='running'` and check rows affected). **Prove it:** run the handler twice on the same payload on scratch.

**B4. Retry policy.** Is there a retry cap? Backoff? **Jitter** (without it, a thousand failed jobs retry in lockstep and hammer the dependency again together)? Does it retry only retryable failures (timeouts, 5xx, 429), and not permanent ones (400, 401, validation, "not found")? A job that retries a permanent failure forever is a hot loop that burns credits and log volume.

**B5. Poison messages and the dead-letter path.** After the last retry, where does the job go? A dead-letter queue or a `failed` status a human can see and replay is correct. Disappearing silently is a finding, and so is blocking the queue (a FIFO queue whose head always fails stops everything behind it). Is there a way to replay failed jobs, and is it idempotent (B3)?

**B6. Leases, locks and timeouts vs real duration.** Measure or estimate the job's real duration at the 95th percentile: run it on scratch with realistic input. Compare with the lock lease, visibility timeout, `lockDuration`, or `stalledInterval`. If a job can outlive its lease, a second worker picks it up while the first is still working: the duplicate execution of B3. Long jobs need a heartbeat that extends the lease, or must be split into chunks.

**B7. Crash mid-job.** If the worker dies halfway (deploy, out-of-memory, SIGKILL), what state is left behind? Rows stuck at `running` forever (cross-check Phase 0.9's "work marked in-flight" probe), half-written batches, a lock never released, a counter incremented without its work. Is there a reaper/sweeper that resets stale `running` jobs after a timeout, and is the reset itself safe (does it check the lease is really dead)?

**B8. Partial progress.** For a job over many items (enrich 5,000 rows): if item 3,001 fails, do items 1–3,000 survive, and does a retry restart at 3,001 or at 1? Restarting from 1 repeats work and repeats spend. Is progress recorded per item or per chunk, and atomically with the item's result?

**B9. Enqueue and commit together (the outbox problem).** Find every place a job is enqueued in the same function as a database write.
- Enqueued **before** the transaction commits: the worker can run before the row exists and fail or no-op.
- Enqueued **after** commit with no outbox: a crash between commit and enqueue loses the job for good.
The robust pattern is writing the job to an outbox table in the same transaction and having a relay enqueue it, or using a database-backed queue in the same transaction. Name which pattern each enqueue site uses.

**B10. Scheduled tasks on more than one instance.** For every cron, `setInterval` and scheduler: **how many copies run** when the app runs on 2, 4 or N instances (or N serverless invocations)? `node-cron` inside the web server runs once per instance: N digests, N invoices. Needs a distributed lock (advisory lock, Redis `SET NX PX`, a `last_run` row updated conditionally) or a single scheduler (platform cron hitting one endpoint). Also, **overlap**: can a run take longer than the interval, so run 2 starts while run 1 is still going? And **missed runs**: if the app was down at 03:00, does the 03:00 job ever happen?

**B11. Concurrency settings vs what's downstream.** Worker concurrency × number of workers must stay under: the database connection pool, the provider's rate limit and concurrent-connection limit, and memory. Write the arithmetic down: `4 workers × concurrency 10 = 40 concurrent provider calls; provider allows 5/s → guaranteed 429s`. Use Little's law: concurrent work ≈ arrival rate × duration.

**B12. Fairness between customers.** If one tenant enqueues 100,000 jobs, does everyone else wait behind them? Look for per-tenant queues, round-robin dequeue, or per-tenant concurrency caps. In a multi-customer product, one customer starving the rest is HIGH.

**B13. Backpressure.** What happens when work arrives faster than workers finish? Queue depth grows without bound (memory, then a crash), or producers are slowed, or the UI says "busy, try later"? Is queue depth visible anywhere? An in-memory queue with no bound is a crash on the first big import.

**B14. Priorities and ordering.** Does any job **require** order (apply edits in sequence, process a webhook's `created` before its `updated`)? Most queues don't guarantee it, especially with retries and concurrency above 1. Is ordering enforced by version numbers, sequence checks, or a per-key serial queue? Can an interactive request wait behind a bulk backfill on the same queue?

**B15. Cancellation.** Can the user cancel a running job? Does cancel stop the work in progress (including outbound calls and spend), or only flip a status while the worker carries on? Prove it on scratch: start a long job, cancel it, and watch whether calls continue.

**B16. Status truthfulness.** Does the progress the UI shows (percent, "done", counts) come from the real state, or from an estimate that drifts? Can a job end as "completed" when some items failed? "Done" with silent failures is HIGH: the user believes their data is complete.

**B17. Serverless specifics.** Is any "queue" really a function calling itself, a `setTimeout` in a serverless handler, or a loop bounded only by `maxDuration`? Work that depends on a serverless instance staying warm is not a queue.

---

## C — Concurrency and shared state (reliability-engineer, with backend-architect)

**C1. Every read-modify-write.** Find code that reads a value, computes, then writes it back: counters, balances, credit usage, stock, quotas, "next index", position/order fields, JSON blobs updated by merging. Under two concurrent requests, one update is lost. It needs an atomic update (`SET n = n + 1`), a row lock (`SELECT … FOR UPDATE`), optimistic concurrency (a `version` column checked in the `WHERE`), or a serializing queue. **Prove it on scratch:** fire 50 concurrent increments with `load-probe.mjs` and check the final value equals 50.

**C2. Check-then-act.** "If no row exists, insert"; "if balance ≥ cost, deduct"; "if not already sent, send". Without a unique constraint or a lock, two requests both pass the check. Same proof: concurrent requests, count outcomes.

**C3. Edits from two tabs or two people.** Two users open the same record and both save: is the second save silently overwriting the first (last write wins with no warning)? For documents, settings and anything collaborative, the minimum is a version check that tells the second saver.

**C4. Unbounded fan-out.** `Promise.all(items.map(callApi))` with a user-sized `items` opens N connections at once. It needs a concurrency limit (p-limit, a pool, chunking). The same goes for `for await` loops that spawn without awaiting.

**C5. Pool sizing.** Database connections per instance × instances ≤ the database's limit, with headroom for migrations and admin. Serverless with a non-pooled driver opens a connection per invocation: is a pooler (PgBouncer, Neon pooled endpoint, Prisma Accelerate, Supabase pooler) in the URL? Long transactions and awaiting outbound HTTP calls **inside** a transaction hold a connection hostage; find them.

**C6. Locks.** Every lock must be released on every path, including throws (`finally`), have a timeout or lease, and be acquired in a consistent order (two code paths locking A then B and B then A can deadlock). Is the lock process-local (a JS mutex) where it needs to be distributed (any multi-instance deployment)?

**C7. Module-level mutable state.** Every `Map`, array, object or `let` at module scope that is written at runtime is per-process state: wrong with multiple instances, lost on restart, and a memory leak if it only grows. List each one with whether it is a harmless cache, a correctness bug, or a leak.

**C8. Distribution of work across workers.** How is work split across workers or instances: a shared queue (good: natural work-stealing), static partitioning by id modulo N (breaks when N changes; hot partitions), or each instance processing "everything" (duplicates)? Does a slow item block a whole worker's batch (head-of-line blocking)? Measuring it, and everything else about whether the workers and cores are really used, is section WD in `work-distribution.md`.

---

## D — Outbound dependencies: every call to anything else (reliability-engineer)

For **every** outbound call site in the map (HTTP APIs, SDKs, SMTP, S3, AI providers, other internal services):

**D1. Timeout.** Is there a total timeout (connect + response)? `fetch` has **none by default**; many SDKs default to minutes or forever. No timeout means one hung provider ties up a worker or request indefinitely. Cite the timeout value or its absence.

**D2. Retry discipline.** Retries only on retryable failures, a cap, exponential backoff with jitter, honouring `Retry-After`, and **only for idempotent operations** (retrying a non-idempotent POST to a payment API can double-charge, unless the provider supports idempotency keys and you send one).

**D3. Error classification.** Does the code tell apart: timeout, connection refused, 5xx (theirs, transient), 429 (slow down), 402/403-quota (out of credits: switch, don't retry), 401 (bad or revoked key: stop using it, alert), 400/422 (our bad input: don't retry, don't fail over), 404/empty (a valid "no result")? Code that lumps all of these into `catch (e) { retry }` or `catch (e) { return null }` is a finding, because each class needs a different action.

**D4. Circuit breaking.** When a dependency is down, does every request still wait out the full timeout and its retries (slow failure everywhere), or does the app stop calling it for a while after repeated failures and fail fast or degrade?

**D5. Degraded mode.** When it's down, what does the user see: a clear message, a cached result, a queued "we'll finish this later", or a spinner forever, a blank page, a silent empty result? Silent empty results are the worst: the user believes there was no data.

**D6. Response validation.** Is the provider's response checked before use (shape, required fields, types)? Providers change. Unvalidated responses become `undefined` written to the database.

**D7. Provider pagination and limits.** Calls that fetch a list from a provider: do they follow every page, and respect the provider's page-size and rate limits? A loop that stops at page 1 is a silent cap.

**D8. Secrets in transit and logs.** Is any API key put in a URL query string (it ends up in logs), logged on error, or returned to the client?

---

## E — Provider waterfalls and API-key pools

This section applies whenever the app can do the same job with more than one provider (enrichment, email finding, verification, scraping, AI models, SMS, payments routing) or holds more than one key for one provider. It is the hardest machinery to get right, and it fails silently: the user just sees fewer results, or a bigger bill.

### E1. Map the waterfall

For each capability, write down from the code:

| Capability | Order | Provider | Keys | Cost per call | Stop condition |
|---|---|---|---|---|---|
| work email | 1 | Prospeo | 3 (`PROSPEO_KEYS`, comma list) | 1 credit | first valid email |
| work email | 2 | Hunter | 1 | 1 credit | first valid email |

Note where the order is decided (hard-coded, config, per-user setting) and whether it can change at runtime.

### E2. The failure taxonomy, per provider

Providers signal the same condition differently. **Read each provider's client code and write its mapping:**

| Condition | Typical signals (check the provider's real ones) | Correct action |
|---|---|---|
| Out of credits / quota | 402; 403 + "quota"; 429 + "monthly limit"; **200 with `{error: "insufficient credits"}`** | mark that **key** exhausted until its reset; move to next key, then next provider |
| Rate limited (temporary) | 429 + `Retry-After`; 503 | wait (honour `Retry-After`) or use another key; **not** "exhausted" |
| Key invalid / revoked | 401; 403 + "invalid key" | disable that key, alert a human; never retry it |
| Provider down | 5xx, timeout, connection error | retry with backoff a bounded number of times, then next provider; open a breaker |
| Bad input | 400, 422 | **don't fail over** (the next provider usually rejects it too, and it costs credits); mark the item invalid |
| No result | 200 with empty body / `null` / 404 for lookups | a valid miss: next provider **if** the waterfall is meant to keep looking |
| Partial / low-quality result | 200 with a low-confidence or catch-all result | per the project's stop rule: keep it, or keep looking |

Findings here are concrete: "Prospeo's 200-with-`error: NO_CREDITS` body is treated as a miss, so an exhausted key is called for every remaining row and every row falls through to Hunter at double cost" (cite the parser).

### E3. Seamless failover: nothing lost, nothing doubled

When a key or provider fails over mid-run, check:

- **The in-flight item.** Is the item that hit the failure retried on the next key/provider, or dropped, or marked failed? Prove it on scratch with the fault proxy: the item that received the 402 must still end with a result.
- **Double billing.** A call that **timed out** may still have been processed and charged by the provider. Retrying or failing over then pays twice. Is there an idempotency key the provider honours, or a check before re-calling? At minimum, is the double-charge risk counted and visible?
- **Result provenance.** Is it recorded which provider and key produced each result, with a timestamp? Without it, wrong data can't be traced or cleaned up, and costs can't be reconciled.
- **Normalisation.** Do all providers' results map into the same fields with the same meaning (same confidence scale, same status vocabulary, same date format)? Field-mapping drift between providers makes rows from provider B quietly wrong.
- **Stop conditions.** Does the waterfall stop at the first acceptable result, and is "acceptable" defined (valid vs catch-all vs risky)? Does it stop when the user's budget is reached?
- **Spend rules.** Does falling through to a more expensive provider happen **only** when the user or config allows it? If the project has a rule like "software never decides to spend", an automatic upgrade to a paid tier is HIGH.

### E4. Spreading load across keys

- **Strategy.** Round-robin, least-recently-used, weighted by remaining credits, or "always key 1 until it dies"? The last one burns one key while the others idle, then fails over at the worst moment.
- **Where the rotation state lives.** A per-process counter (`let i = 0; keys[i++ % n]`) **restarts at key 0 on every process and every serverless invocation**: every instance hammers key 1. Rotation and exhaustion state must be shared (database row, Redis) for any multi-instance or serverless deployment. This is the most common key-pool bug; check it first.
- **Exhaustion is shared and sticky.** When one worker learns key 2 is out of credits, do all workers stop using it, and for how long (until the provider's reset date, not "next request")? Or does every worker rediscover it with a failed, sometimes billed, call?
- **Per-key limits.** Each key usually has its own rate limit and concurrent-request limit. Does the scheduler respect them per key, or only globally?
- **Sticky sessions.** Some providers tie a cursor, job id or async result to the key that created it. Is follow-up work (polling a result, fetching page 2) sent with the **same** key?
- **Adding and removing keys.** Can a key be added or removed without a restart? Is a removed or revoked key drained cleanly?
- **Tenant keys.** If customers bring their own keys, can one customer's key ever be used for another customer's work? Are keys encrypted at rest, masked in UI and logs, and never sent to the client?

### E5. When everything is exhausted

When every key of every provider is out of credits or down, the correct behaviour is to **pause** the work, keep items queued, tell the user plainly ("all providers are out of credits; 1,240 rows waiting"), and resume when credits return. Findings: items marked failed (or worse, "no result") as if the lookup ran; a tight loop retrying exhausted keys; no user-visible message; a resume that restarts from the beginning (B8).

### E6. Prove it live: the waterfall drill

Run this on the scratch instance whenever the app has a waterfall or a key pool. Never use real keys.

1. Start the fault proxy with a script of failures (section F): for example `K1` returns 402 after 5 calls, `K2` returns 429 with `Retry-After: 2` every 4th call, provider A returns 500 for 20 seconds, and provider B succeeds slowly.
2. Point the scratch instance's provider base URLs at the proxy and give it fake keys `K1..K3` (env vars only).
3. Run 200 items through the real code path (an import, a bulk action, a job).
4. Read the proxy's log (`--log`) and the scratch database, and assert:
   - every item ends with exactly one result or one explicit failure: **none lost, none duplicated**
   - no call to `K1` after its exhaustion was signalled, beyond a stated tolerance
   - 429s were waited out or moved to another key, not counted as exhaustion
   - calls spread across healthy keys within a stated skew (for example, no key above 1.5× its fair share)
   - provider B was used only after provider A failed, and only for the items A failed on
   - no tight loop: the total call count stays under `items × (providers + retry cap)`
   - the UI or status endpoint reported what happened
5. Report the numbers: `200 items · 0 lost · 3 duplicated (BUG) · K1 called 41× after 402 (BUG) · spread K2 112 / K3 47`.

---

## F — Tools for proving it on scratch

**`fault-proxy.mjs`** — a dependency-free fake provider. It answers requests on a local port and decides, per key and per route, whether to succeed, fail with a status, time out, or be slow, following a JSON script. It logs every request with the key used, so distribution and failover can be counted afterwards. See the script's header for the config format.

```bash
node ~/.claude/buggie/scripts/fault-proxy.mjs --port 4810 --config drill.json --log .buggie/run-x/proxy.jsonl
```

**`load-probe.mjs`** — a dependency-free concurrency hammer for the scratch instance. It fires N requests at concurrency C (optionally the same request, to test idempotency and races) and reports status counts and latency percentiles.

```bash
node ~/.claude/buggie/scripts/load-probe.mjs http://localhost:4610/api/credits/use -n 50 -c 50 -X POST -H "x-session: test" -d '{"amount":1}'
```

**`work-spread.mjs`** — reads a log of who ran what and when, and reports skew between workers, worker time idle while work waited, waits per queue and customer, and the finish time against the best possible. `--cores` shows how busy each CPU core is. Used by section WD.

**`limit-watch.mjs`** and **`limit-check.mjs`** — the first records the app's own outgoing calls while it runs, without changing them; the second compares them with each vendor's limits. Used by section VL.

The first two refuse to target anything other than `localhost` / `127.0.0.1` unless `--i-own-this-target` is passed, and buggie never passes it.

---

## G — Caching

**G1. The cache key holds everything the value depends on.** User, tenant, role, locale, feature flags, query parameters, API version. A key missing the tenant serves one customer's data to another: CRITICAL. Read every `cache.get`/`set`, `unstable_cache`, `fetch(..., { next: { revalidate } })`, React `cache()`, memoised selector and HTTP `Cache-Control` on authenticated responses (`public` on a per-user response lets a CDN serve it to everyone).

**G2. Every writer invalidates.** List every code path that changes the underlying data (UI, API, bulk, import, jobs, webhooks, admin) and check each invalidates or updates the cache. One forgotten path means stale data after that kind of edit.

**G3. Stale-after-write in the UI.** After a mutation, does the user see the old value because of a cached read (Next.js route cache, SWR/React Query without invalidation, CDN)?

**G4. Stampede.** When a hot key expires, do 500 requests all recompute it at once? Look for single-flight, request coalescing, or stale-while-revalidate on expensive entries.

**G5. Caching failures.** Is an error or an empty provider response cached as if it were a real answer, so a 30-second outage becomes a 24-hour wrong answer?

**G6. Bounded size.** Every in-process cache needs a max size or TTL eviction (see C7), or it is a memory leak.

---

## H — Webhooks

**Inbound** (Stripe, GitHub, Clerk, providers calling back):

- **H1. Signature verified** against the **raw** body (parsing JSON first breaks the signature check, so code that "works" often skips it), with a constant-time compare and the right secret per endpoint.
- **H2. Replay protection.** Timestamp tolerance (reject events older than a few minutes) and event-id deduplication stored durably.
- **H3. Idempotent processing.** Providers redeliver. The same event id processed twice must not double-apply (B3).
- **H4. Order independence.** `subscription.updated` can arrive before `subscription.created`. Handlers must tolerate out-of-order events (check versions or timestamps, or re-fetch the object).
- **H5. Fast acknowledgement.** Return 2xx quickly and process asynchronously. Slow handlers time out at the provider and get redelivered, which multiplies B3 problems.
- **H6. Unknown event types** are acknowledged and ignored, not 500'd (which triggers endless redelivery).

**Outbound** (the app calls customers' URLs):

- **H7. SSRF.** User-supplied URLs must be blocked from internal addresses (169.254.169.254, 10/8, 127/8, localhost, internal hostnames, and DNS that resolves to them after the check).
- **H8. Signed, retried, bounded.** A signature header customers can verify, retries with backoff, a timeout, auto-disable after repeated failures, and a delivery log customers or admins can see.

---

## I — More than one instance, and ten times the load

**I1. The statelessness audit.** Assume 3 instances behind a load balancer, or serverless. Then go through: in-memory sessions; in-memory rate limiters (A10); module-level state (C7); files written to local disk and read back later (uploads, exports, generated files: a different instance won't have them); WebSocket/SSE connections that assume the same instance handles the follow-up; scheduled tasks (B10); in-process event emitters used for cross-request signalling. Each one that breaks under 3 instances is a finding, with its consequence spelled out.

**I2. The ten-times question.** For the 5 heaviest paths (largest tables, busiest routes, biggest jobs): what happens at 10× today's data and traffic? Check:
- queries without an index on their filter or sort columns (`EXPLAIN` on scratch with a seeded table, if you can)
- full-table scans hidden in "count", "exists" and dashboard aggregates
- memory use growing with data (loading a whole table to filter in JS)
- response sizes growing with data (an unpaginated endpoint)
- jobs whose duration grows with data until they overlap (B10) or exceed their lease (B6)

**I3. Measure on scratch.** Seed a table to a realistic large size through the app's own writers (the volume test in Phase 2e), then use `load-probe.mjs` at a modest concurrency (10–50) on the heaviest read and write paths. Report p50/p95/p99 and error counts at 1× and 10× data. **Numbers from a dev server are indicative only; say so.** Never load-test anything but scratch.

**I4. Startup and shutdown.**
- **Startup:** does the app fail fast when required config is missing (a validated env schema at boot), or start and fail on the first request? Are migrations run before traffic, and only once (not by every instance at the same moment)? Is there a readiness signal separate from liveness?
- **Shutdown:** on SIGTERM, does it stop taking new requests, finish or hand back in-flight work, release leases (B6), flush buffers (logs, analytics, batched writes) and close pools? Or is every deploy a small crash (B7)? Prove it on scratch: start a job, send SIGTERM to *your* PID, and inspect what's left.
- **Unhandled rejections and exceptions:** is there a process-level handler that logs and exits cleanly, or does one bad promise take the process down with no log, or keep it running in a broken state?

---

## WD — Work distribution (lives in its own file)

`work-distribution.md` in this folder: whether work is spread evenly over workers, queues and CPU cores, and whether anything sits idle while work waits. Run it whenever the app has a queue, a worker pool or a computing-heavy path.

## VL — Vendor limits and dependent steps (lives in its own file)

`vendor-limits.md` in this folder: whether calls to each vendor stay inside its rate and concurrency limits across all processes, use what is allowed, and let the steps that feed each other keep pace, checked **during a run**. Run it whenever the app calls anything it doesn't own.

---

## Coverage for this phase

Your COVERAGE `depth` entries must include, for each entry point in the runtime map, the questions above that apply, each answered with a citation or a measurement. Report the drills you ran (`executed`) with their numbers. A job, outbound call or waterfall left without depth entries is reported as not reviewed, and the completeness critic will send it back.

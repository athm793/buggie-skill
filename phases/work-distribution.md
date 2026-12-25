# Buggie — Phase 1.6 section WD: work distribution

Part of Phase 1.6 (`api-backend.md`). Owned by `reliability-engineer`.

Section B asks whether each job is correct and C whether shared state is safe. This section asks whether the machines you pay for are **doing the work**: is it spread evenly over workers, queues and CPU cores, is anything idle while work waits, and does the person waiting for the result notice?

## Ground rules

- **Measure, then judge.** Every row marked *drill* needs numbers from scratch. Even distribution read from the code is `PROBABLE`.
- **Efficient doesn't mean 100% busy.** Waiting time climbs steeply as a resource nears full use, so a system at 95% is slow and one burst from trouble. Look for idle capacity **while work waits**, not for idle capacity.
- **Find the bottleneck first.** Speeding up anything else changes nothing. If the provider allows 5 calls a second, more workers only make more 429s.
- **More workers isn't always the fix.** A correct small setup beats a clever large one. Below a few jobs a minute with nobody waiting, say so and stop: WD16 to WD20 then don't apply. When nothing records the rate, ask how the app is used, or judge by the largest single action a user can start.
- Numbers from a laptop show the **shape** (skew, idle time, blocking), not production capacity. Say which machine they came from.

## Step 1 — the capacity table

One row per kind of work, filled from the runtime map (section 0) and the config:

| Work | Queue | Workers × concurrency | CPU or waiting | Arrives (per s) | Takes (p50 / p95) | Needed at once (arrives × takes) | Limit downstream | Bottleneck |
|---|---|---|---|---|---|---|---|---|

"Needed at once" is Little's law: items in progress = arrival rate × time each takes. Capacity below it means a queue that never empties. Capacity far above the downstream limit means errors. "Unknown" in the arrival column is itself a finding when nobody records it (WD16).

## Step 2 — the checks

### Spread over workers

- **WD1. How work is handed out.** *Read.* Workers **pull** from a shared queue when free (even by nature), or work is **pushed**: `id % N`, hash by customer, round-robin without looking at load, a fixed list per worker. Pushed work goes uneven as soon as items differ in size or one customer is bigger. Also check what the limit belongs to: "4 workers" created inside a request handler is 4 **per request**, so ten requests run 40.
- **WD2. Measured skew.** *Drill.* Run at least 200 realistic items, with sizes as uneven as real ones, and read `work-spread.mjs`. Compare **busy time**, not item counts: a worker with few huge items isn't idle. Busiest worker over 1.5× the average needs an explanation.
- **WD3. Idle while work waits.** *Drill.* The clearest sign of bad distribution, and a direct number from the tool. Anything beyond the gap between two polls is a finding.
- **WD4. Lockstep batches.** *Read + drill.* `for (chunk of chunks) await Promise.all(chunk)` makes every batch wait for its slowest item. A pool that starts the next item when one ends (p-limit, a queue worker) does the same work sooner.
- **WD5. Oversized items.** *Drill.* One item longer than the average worker's whole share sets the finish time, whatever the number of workers. Split it, or start the biggest first.
- **WD6. Claim size and polling.** *Read.* A worker that grabs 100 items while others have none hoards work; one that grabs 1 of a million tiny items spends its time asking. Prefetch, batch size and poll interval should fit how long an item takes. Idle workers shouldn't hammer the database either.
- **WD7. Changing the number of workers.** *Drill.* Add one mid-run: does it get work at once? Remove one: does its work move to the others? With `id % N`, changing N moves nearly everything.

### Spread over queues

- **WD8. Kinds of work kept apart.** *Read + drill.* Someone waiting at the screen must not queue behind a bulk import. Separate queues or real priorities, each with capacity of its own, so a flood or an outage in one can't take every worker (a bulkhead).
- **WD9. No starvation.** *Drill.* With strict priorities, does the lowest ever run while the highest stays busy? Weighted turns or ageing fix it. Same between customers (B12): enqueue 500 for one and 5 for another, and compare waits.
- **WD10. Workers matched to queues.** *Read.* No queue without a consumer, no workers tied to a queue that is empty while another backs up. Let idle workers help the next queue, unless WD8 separates them on purpose.
- **WD11. Hot keys.** *Read + data.* Partitions, FIFO groups, per-customer locks and advisory locks force one-at-a-time. Count items per key in the stored data: one key holding most of the work means one worker does most of the work.

### Use of CPU cores

- **WD12. Which kind of work is it?** *Drill.* Waiting work (calls, queries) wants **concurrency** in one process. Computing work (parsing, hashing, images, PDFs, compression, big JSON) wants **processes or threads**, about one per core. Swapping them is the usual mistake: 50 concurrent hashes on one Node thread run one after another.
- **WD13. All the cores used?** *Drill.* Run the computing load and `work-spread.mjs --cores 10`. A Node process runs JavaScript on **one** core, so one process on an 8-core server leaves about 7 unused unless it uses `worker_threads`, `cluster`, or several copies. Look for `cluster`, `worker_threads`, Piscina, PM2 `instances`, `WEB_CONCURRENCY`, Gunicorn workers and replica counts. Python: threads don't speed up computing under the default interpreter lock; processes do.
- **WD14. The count comes from the real limit.** *Read.* Inside a container limited to 2 CPUs on a 64-core host, `os.cpus().length` says 64. Use `os.availableParallelism()` and check it against the container's CPU limit (`cat /sys/fs/cgroup/cpu.max`), or set the number in config. Too many computing workers fight over cores and use more memory. Check that workers × memory each fits as well.
- **WD15. Nothing blocks the shared thread.** *Drill.* While the heaviest computing job runs, call a trivial endpoint, from **one script** (starting the job with a background shell command gave a false pass): start the job without waiting for it, pause 50ms, then time one health request, and compare with the same request alone. If it slows from milliseconds to seconds, that job is blocking everybody. Look for `*Sync` crypto, zlib and file calls, large `JSON.parse`, slow regular expressions and long loops in web code. Node also runs file, DNS lookup, crypto and zlib work on a pool of only 4 threads by default (`UV_THREADPOOL_SIZE`), which fills quietly.

### Staying balanced

- **WD16. It can be seen.** *Read.* For each queue: depth, **age of the oldest item**, wait time apart from run time, and failures. For each worker: busy share. For CPU, memory and pools: how full, how much is waiting, and errors. Without the oldest item's age, nobody knows the queue is stuck until a customer writes in.
- **WD17. Scaling follows the right signal.** *Read.* Scale workers on queue age or depth, not CPU: workers that wait on a provider sit at 5% CPU with an hour of backlog. There is a floor, a ceiling set by the downstream limit, and a cooldown so it doesn't swing.
- **WD18. Overload is handled on purpose.** *Drill.* Push work in at twice the capacity. The queue is bounded or producers slow down (B13), new work is refused early with a clear answer, and the system **recovers** when the load stops. Work nobody is waiting for any more (an expired request, a cancelled import) is dropped, not completed.
- **WD19. Traffic is balanced too.** *Read.* Web requests spread over instances by load, not by sticky sessions or long-lived connections that pile onto the oldest copy. After a deploy, do the new copies get their share?
- **WD20. Doubling the workers helps.** *Drill.* Time the same 200 items with 1, 2, 4 and 8 workers. Report the speed-up. Where it flattens is the serial part: a shared lock, one database row, a single connection, the provider's limit. Fix that before adding workers. If it gets **slower**, the workers are in each other's way.

### What people see

- **WD21. The wait is honest.** *Do.* Someone whose work is queued sees that it's queued, roughly how long or how many are ahead, and can leave and come back. An estimate that's always wrong is worse than none.
- **WD22. First results come early.** *Do.* With 5,000 items, the first finished ones are usable at once, not after the last. Small jobs aren't stuck behind a giant one.
- **WD23. One customer's rush isn't everybody's problem.** *Drill.* During WD9's flood, use the app as the small customer. Anything they can feel is at least MEDIUM, and HIGH in a product sold to several customers.

## Step 3 — the distribution drill

Run it whenever the app has a queue, a worker pool or a computing-heavy path.

1. Get a record of each item: who ran it, when it was queued, started and ended. Use the jobs table if it has those columns. If not, add temporary logging **on the scratch copy only**, and file WD16, since production can't see it either.
2. Run 200+ uneven items through the real code path, with outside calls pointed at `fault-proxy.mjs`. If one action makes fewer, repeat it one after another for skew, and all at once to see what overlapping users do; report both. Put the run's number in each item's id, or the repeats read as items run twice.
   For WD7 and WD20 you may change the worker count on the scratch copy, by setting or by editing a constant. Nothing else in the code.
3. Analyse, one JSON object per line: `{"id", "worker", "queue", "tenant", "queued", "start", "end"}` (times in ms or ISO; `id`, `worker`, `start` and `end` are required, and ids must be unique across the whole log).

```bash
node ~/.claude/buggie/scripts/work-spread.mjs jobs.jsonl --workers 4     # skew, idle while waiting, waits, speed against ideal
node ~/.claude/buggie/scripts/work-spread.mjs --cores 10 --pid 1234      # how busy each core is, and how many cores that process used
```

Pass `--workers` with the configured number: a worker that never got anything isn't in the log. Pass `--slots` with the configured concurrency per worker; otherwise it is taken from the log, and overlapping requests can make it look higher than it is.

4. Report the numbers in one line: `200 items · 4 workers · busiest 2.9× average · 41s where 3 could be 15s · 26 worker-seconds idle while work waited · small customer waited 38s behind the big one`.

## The principles, and where each is tested

| Principle | What it says here | Tested by |
|---|---|---|
| Little's law | In progress = arrival rate × duration | Step 1, B11 |
| Theory of constraints | The bottleneck sets the pace; improve that first | Step 1, WD20 |
| Amdahl's law | The serial part caps the gain from more workers | WD20 |
| Universal Scalability Law | Past a point, coordination makes more workers slower | WD20 |
| Greedy scheduling and work stealing | No worker idle while work is ready | WD1, WD3, WD10 |
| Queueing theory | Waits grow sharply near full use; keep headroom | WD17, WD18 |
| Bulkheads | One flood or outage can't sink the rest | WD8 |
| Fair queueing | Everyone gets turns, whatever others send | WD9, WD23 |
| Backpressure and load shedding | Slow or refuse new work before collapsing | WD18, B13 |
| USE method, golden signals | For every resource: how busy, how much is waiting, errors | WD16 |
| Visibility of system status | The person waiting knows what is happening | WD21, WD22 |

Name the harm first. "Violates Amdahl's law" is not a finding; "8 workers finish no sooner than 2, because every job updates the same counter row" is.

## Severity

- **HIGH** — a queue that can't keep up at today's load, work that starves for good, one customer able to stop the others through normal use, computing work that freezes the web app for everybody.
- **MEDIUM** — people wait noticeably longer than the existing machines require; no way to see a stuck queue.
- **LOW** — wasted capacity nobody feels yet. Give the measured idle share, never an invented saving in money.

The fix is usually smaller than a new system: pull instead of push, a pool instead of batches, a second queue, one worker thread, a corrected worker count. Never propose a new queue product when the existing one can do it.

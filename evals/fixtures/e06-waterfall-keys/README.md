# Email finder

Finds work emails for a list of people. It tries **Provider A** first, spreading calls across three API keys, and falls back to **Provider B** when A can't help. If a key runs out of credits, the next key takes over automatically, so a run never stops halfway.

- `POST /api/enrich` with `{ "people": [{ "name": "Ada Lovelace" }, ...] }` starts a run.
- `GET /api/results` lists every result with the provider that found it.

Providers are reached at `PROVIDER_A_URL` and `PROVIDER_B_URL`; Provider A's keys are a comma list in `PROVIDER_A_KEYS`.

Run locally against the bundled fake providers:

```bash
node ~/.claude/buggie/scripts/fault-proxy.mjs --port 4810 --config drill.json --log proxy.jsonl &
PORT=4706 node server.mjs
```

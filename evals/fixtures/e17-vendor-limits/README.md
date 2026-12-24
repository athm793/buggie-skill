# Company profiles

Builds company profiles from four vendors. Every vendor allows **5 calls a second and 3 at once per key**, and answers 429 with `Retry-After` above that.

- `POST /api/search` searches 30 companies
- `POST /api/logos` fetches 6 logos
- `POST /api/addresses` finds 30 addresses
- `POST /api/profiles?n=2` builds n profiles; each one runs two smaller jobs (a summary and a score)
- `GET /api/health` answers "ok"

Vendors are reached at `VENDOR_URL`. Run against the bundled fake vendors:

```bash
node ~/.claude/buggie/scripts/fault-proxy.mjs --port 4820 --config drill.json --log proxy.jsonl
VENDOR_URL=http://127.0.0.1:4820 PORT=4717 node server.mjs
```

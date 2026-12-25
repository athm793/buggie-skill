#!/bin/sh
# up.sh: starts the copy in this folder. Settings in .env: COPY, IMAGE, PORT. Refuses when it could slow the live sites down.
set -e
cd "$(dirname "$0")"
unset COPY IMAGE PORT # .env decides, not whatever this shell has set
cores=$(nproc)
load=$(cut -d. -f1 /proc/loadavg)
[ "$load" -lt $((cores * 7 / 10 + 1)) ] || { echo "load is $load on $cores cores: wait, or stop another copy first"; exit 1; }
docker compose config --format json | docker run --rm -i --cpus 0.5 --memory 128m --network none node:22-alpine node -e '
  const c = JSON.parse(require("fs").readFileSync(0)), bad = []; let sum = 0;
  for (const [n, s] of Object.entries(c.services)) { if (!s.cpus) bad.push(n + ": cpus"); if (!s.mem_limit) bad.push(n + ": mem_limit"); if (!(s.cpu_shares <= 128)) bad.push(n + ": cpu_shares 128 or less"); if (!s.pids_limit) bad.push(n + ": pids_limit"); sum += Number(s.cpus || 0); }
  if (bad.length) { console.error("missing limits: " + bad.join(", ")); process.exit(1); }
  if (sum > process.argv[1] / 2) { console.error("asks for " + sum + " of " + process.argv[1] + " cores: half is the most"); process.exit(1); }' "$cores"
docker compose up -d
docker compose ps --format '{{.Name}} {{.Status}}'

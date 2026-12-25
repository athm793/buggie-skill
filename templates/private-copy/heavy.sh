#!/bin/sh
# heavy.sh <command...>: one heavy job at a time on this machine, for all agents and all copies. The next one waits its turn.
# Gives up after 20 minutes in the queue, or when the machine is already busy with something else.
lock=/tmp/buggie-heavy.lock
cores=$(nproc)
exec 9>"$lock"
flock -w 1200 9 || { echo "another heavy job has held the lock for 20 minutes"; exit 75; }
i=0
while [ "$(cut -d. -f1 /proc/loadavg)" -ge $((cores * 7 / 10 + 1)) ]; do
  i=$((i + 1)); [ $i -lt 30 ] || { echo "the machine is still busy after 5 minutes: not started"; exit 75; }
  sleep 10
done
exec nice -n 15 "$@"

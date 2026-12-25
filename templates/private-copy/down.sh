#!/bin/sh
# down.sh: removes the copy in this folder: its containers, networks and volumes, found by its own project name.
# It never looks for names that only start the same way: other people's apps can share a prefix.
set -e
cd "$(dirname "$0")"
copy=$(sed -n 's/^COPY=//p' .env)
[ -n "$copy" ] || { echo "no COPY in .env: nothing removed"; exit 1; }
docker ps -a --filter "label=com.docker.compose.project=$copy" --format 'removing {{.Names}}'
docker compose -p "$copy" down -v --remove-orphans

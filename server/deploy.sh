#!/bin/bash
# APEX - bring the server up to origin/main (installed by server/setup.sh as /usr/local/sbin/apex-deploy; apex-deploy.timer runs it
# every 2 minutes, so a push to main is live a few minutes later, as it was on Vercel). Nothing new on main: nothing happens.
# Builds the image, then restarts the two game containers one at a time (nginx sends requests to the other meanwhile); a container
# that does not answer within 90 s puts the version before back. --force: build and restart even without a new commit.
set -euo pipefail
REPO=${APEX_REPO:-/opt/apex/repo}
STATE=/var/lib/apex
mkdir -p "$STATE"
exec 9>/run/apex-deploy.lock
flock -n 9 || exit 0

git -C "$REPO" fetch -q --depth 1 origin main
NEW=$(git -C "$REPO" rev-parse FETCH_HEAD)
OLD=$(cat "$STATE/live" 2>/dev/null || true)
if [ "$NEW" = "$OLD" ] && [ "${1:-}" != "--force" ]; then exit 0; fi
echo "deploy ${OLD:0:12} -> ${NEW:0:12}"
# what the copy holds comes from the commit itself (server/sparse.txt): a new kind of game file needs no setup.sh again
git -C "$REPO" show FETCH_HEAD:server/sparse.txt | git -C "$REPO" sparse-checkout set --no-cone --stdin
git -C "$REPO" reset -q --hard FETCH_HEAD

docker build -q -f "$REPO/server/Dockerfile" -t "apex:${NEW:0:12}" "$REPO" >/dev/null
compose() { docker compose -f "$REPO/server/docker-compose.yml" "$@"; }
answers() {      # the container on port $1 answers /api/time (its API workers are up) within 90 s
  for _ in $(seq 1 90); do
    if curl -fs -o /dev/null --max-time 2 "http://127.0.0.1:$1/api/time"; then return 0; fi
    sleep 1
  done
  return 1
}
back() {
  echo "the new version does not answer: back to ${OLD:0:12}" >&2
  if [ -n "$OLD" ] && docker image inspect "apex:${OLD:0:12}" >/dev/null 2>&1; then
    docker tag "apex:${OLD:0:12}" apex:live
    compose up -d apex-a apex-b
  fi
  exit 1
}
docker tag "apex:${NEW:0:12}" apex:live
compose up -d apex-a && answers 8650 || back
compose up -d apex-b && answers 8651 || back
compose up -d goatcounter
# the statistics dashboard: built from goatcounter-dashboard/; a failure here does not hold up the game
compose up -d --build dashboard >/dev/null 2>&1 || echo "the statistics dashboard did not start (docker compose -f $REPO/server/docker-compose.yml logs dashboard)" >&2
echo "$NEW" > "$STATE/live"

# the 3 newest images kept (a way back), the older ones removed
docker image ls apex --format '{{.CreatedAt}}\t{{.Tag}}' | sort -r | cut -f2 | grep -v '^live$' | tail -n +4 | while read -r t; do docker image rm -f "apex:$t" >/dev/null || true; done
docker image prune -f >/dev/null
echo "live: ${NEW:0:12}"

#!/usr/bin/env bash
# Synthetic local cluster only. No live credentials or bucket access.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
root=$(mktemp -d)
data="$root/source"
cleanup() {
  if [[ -f "$data/postmaster.pid" ]]; then
    pg_ctl -D "$data" -m immediate stop >/dev/null || return 1
  fi
  rm -rf -- "$root"
}
trap cleanup EXIT
start_cluster() {
  pg_ctl -D "$data" -l "$root/log" -o "-k $root -h '' -p 5432" start
}
initdb -D "$data" -A trust -U postgres -E UTF8 --locale=C >/dev/null
start_cluster
node restore-drill.mjs "$root" seed
pg_ctl -D "$data" -m fast stop
mkdir "$root/snapshot"
cp -a "$data" "$root/snapshot/database"
cp -a "$root/objects" "$root/snapshot/bucket"
data="$root/restored"
cp -a "$root/snapshot/database" "$data"
cp -a "$root/snapshot/bucket" "$root/recovered"
start_cluster
node restore-drill.mjs "$root" check

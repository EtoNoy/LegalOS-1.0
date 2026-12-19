#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
cluster=$(mktemp -d)
trap 'pg_ctl -D "$cluster/data" -m immediate stop >/dev/null || true; rm -rf -- "$cluster"' EXIT
initdb -D "$cluster/data" -A trust -U postgres -E UTF8 --locale=C >/dev/null
pg_ctl -D "$cluster/data" -l "$cluster/log" -o "-F -k $cluster -h '' -p 5432" start
node verify.mjs "$cluster"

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
cp "$root/inventory.jsonl" "$root/snapshot/inventory.jsonl"
cp "$root/catalog.jsonl" "$root/snapshot/catalog.jsonl"
archive=../../scripts/recovery/archive.sh
openssl rand -hex 32 > "$root/key"
openssl rand -hex 32 > "$root/wrong"
touch "$root/snapshot/bucket/unexpected"
if bash "$archive" seal "$root/key" "$root/snapshot" "$root/bad"; then exit 1; fi
mv "$root/snapshot/bucket/unexpected" "$root/unused"
ln -s "$root/key" "$root/snapshot/link"
if bash "$archive" seal "$root/key" "$root/snapshot" "$root/bad"; then exit 1; fi
unlink "$root/snapshot/link"
[[ ! -e "$root/bad" ]]
bash "$archive" seal "$root/key" "$root/snapshot" "$root/copy.gpg"
if bash "$archive" seal "$root/key" "$root/snapshot" "$root/copy.gpg"; then exit 1; fi
head -c -32 "$root/copy.gpg" > "$root/truncated"
if bash "$archive" open "$root/wrong" "$root/copy.gpg" "$root/bad"; then exit 1; fi
[[ ! -e "$root/bad" ]]
if bash "$archive" open "$root/key" "$root/truncated" "$root/bad"; then exit 1; fi
[[ ! -e "$root/bad" ]]
bash "$archive" open "$root/key" "$root/copy.gpg" "$root/plain.tar"
mkdir "$root/staging"
tar -xf "$root/plain.tar" -C "$root/staging"
cmp "$root/inventory.jsonl" "$root/staging/inventory.jsonl"
data="$root/restored"
mv "$root/staging/database" "$data"
mv "$root/staging/bucket" "$root/recovered"
start_cluster
node restore-drill.mjs "$root" check

# Only a disposable local alias. Exercise the actual rclone transport without any external account.
mkdir "$root/spool" "$root/replica"
export RCLONE_CONFIG="$root/rclone.conf"
printf '[drill]\ntype = alias\nremote = %s\n' "$root/replica" >"$RCLONE_CONFIG"
bash ../../scripts/recovery/replicate.sh "$root/key" "$root/snapshot" "$root/spool" drill:backup
test -s "$root/spool/"*.verified
cmp "$root/spool/"*.gpg "$root/replica/backup/"*.gpg
bash "$archive" open "$root/key" "$root/replica/backup/"*.gpg "$root/remote.tar"
tar -xOf "$root/remote.tar" ./inventory.jsonl | cmp - "$root/inventory.jsonl"
check_remote() { bash ../../scripts/recovery/check-replica.sh "$root/spool" "$1" 24; }
check_remote drill:backup
if check_remote drill:other; then exit 1; fi
printf 'corrupt' >>"$root/replica/backup/"*.gpg
if check_remote drill:backup; then exit 1; fi

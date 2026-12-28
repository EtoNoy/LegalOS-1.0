#!/usr/bin/env bash
# Scheduled read-only check against the last successful transfer.
set -euo pipefail
[[ $# == 3 ]] || { echo 'Usage: check-replica.sh PRIVATE_SPOOL REMOTE:prefix MAX_AGE_HOURS' >&2; exit 2; }
spool=$(realpath -e -- "$1")
[[ -d "$spool" && -O "$spool" && $(stat -c %a "$spool") == 700 ]] || exit 2
[[ "$2" =~ ^[A-Za-z0-9_-]+:[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ && "$3" =~ ^[1-9][0-9]{0,3}$ ]] || exit 2
export LC_ALL=C
shopt -s nullglob
receipts=("$spool"/*.verified)
(( ${#receipts[@]} )) || { echo 'No verified transfer' >&2; exit 1; }
file=${receipts[-1]}
id=$(basename "$file" .verified)
[[ -f "$file" && ! -L "$file" && "$id" =~ ^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{24}$ ]] || exit 1
stamp=$(date -u -d "${id:0:8} ${id:9:2}:${id:11:2}:${id:13:2}" +%s)
age=$(( $(date -u +%s) - stamp ))
(( age >= 0 && age <= 3600 * $3 )) || { echo 'Replica overdue or clock incorrect' >&2; exit 1; }
read -r expected target <"$file"
[[ "$expected" =~ ^[a-f0-9]{64}$ && "$target" == "$2/$id.gpg" ]] || exit 1
actual=$(rclone cat "$target" | sha256sum)
[[ ${actual%% *} == "$expected" ]] || { echo 'Remote ciphertext changed' >&2; exit 1; }
printf 'Replica verified, transfer age %d seconds\n' "$age"

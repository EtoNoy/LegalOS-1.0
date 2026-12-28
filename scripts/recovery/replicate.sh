#!/usr/bin/env bash
# Schedule only with a frozen export, approved named remote and protected local spool.
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo 'Usage: replicate.sh KEY_FILE FROZEN_EXPORT PRIVATE_SPOOL REMOTE:prefix' >&2; exit 2; }
script=$(cd "$(dirname "$0")" && pwd)
source_dir=$(realpath -e -- "$2")
spool=$(realpath -e -- "$3")
[[ -d "$spool" && -O "$spool" && $(stat -c %a "$spool") == 700 ]] || exit 2
[[ "$spool" != "$source_dir" && "$spool" != "$source_dir/"* ]] || exit 2
[[ "$4" =~ ^[A-Za-z0-9_-]+:[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$ ]] || exit 2
exec 9>"$spool/.lock"
flock -n 9 || exit 1
id="$(date -u +%Y%m%dT%H%M%SZ)-$(openssl rand -hex 12)"
archive="$spool/$id.gpg"
bash "$script/archive.sh" seal "$1" "$source_dir" "$archive"
target="$4/$id.gpg"
rclone copyto --immutable --retries 3 "$archive" "$target"
expected=$(sha256sum <"$archive")
actual=$(rclone cat "$target" | sha256sum)
[[ "$expected" == "$actual" ]] || { echo 'Remote verification failed' >&2; exit 1; }
# A receipt exists only after independent byte readback. No automatic local deletion.
printf '%s  %s\n' "${expected%% *}" "$target" >"$spool/$id.pending"
mv "$spool/$id.pending" "$spool/$id.verified"
printf 'Verified encrypted copy %s\n' "$id"

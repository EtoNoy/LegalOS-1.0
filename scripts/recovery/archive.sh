#!/usr/bin/env bash
# Encrypt a frozen export or recover a tar file for isolated inspection. Never extract here.
set -euo pipefail
umask 077
[[ $# == 4 && ( $1 == seal || $1 == open ) ]] || { echo "Usage: archive.sh seal|open KEY_FILE INPUT NEW_OUTPUT" >&2; exit 2; }
script_dir=$(cd "$(dirname "$0")" && pwd)
key=$(realpath -e -- "$2")
input=$(realpath -e -- "$3")
output=$(realpath -m -- "$4")
[[ -f "$key" && ! -L "$2" && -O "$key" && $(stat -c %a "$key") =~ ^[46]00$ ]] || exit 2
[[ $(wc -c < "$key") == 65 ]] && grep -qxE '[a-f0-9]{64}' "$key" || exit 2
[[ ! -e "$4" && ! -L "$4" && "$output" != "$input/"* && "$key" != "$input/"* ]] || exit 2
work=$(mktemp -d -- "$(dirname "$output")/.recover.XXXXXXXX")
export GNUPGHOME="$work"
cleanup() {
  gpgconf --kill gpg-agent || true
  rm -rf -- "$work"
}
trap cleanup EXIT
crypt=(gpg --no-options --batch --no-symkey-cache --pinentry-mode loopback --passphrase-fd 3)
if [[ $1 == seal ]]; then
  [[ -d "$input" && "$input" != / && -s "$input/inventory.jsonl" && -d "$input/bucket" ]] || exit 2
  # Reject symlinks, special files and alternate hard links, including links to key material.
  unsafe=$(find "$input" ! -type d \( ! -type f -o -links +1 \) -print -quit)
  [[ -z "$unsafe" ]] || exit 2
  # Validate against a consistent export before spending time on encryption.
  [[ -d "$input/database" && -n $(find "$input/database" -type f -size +0c -print -quit) ]] || exit 2
  python3 -B "$script_dir/verify_restore.py" "$input/inventory.jsonl" "$input/bucket" \
    --catalog "$input/catalog.jsonl" --require-current
  tar -C "$input" -cf - . | "${crypt[@]}" --cipher-algo AES256 --symmetric --output "$work/result" 3<"$key"
else
  [[ -f "$input" ]] || exit 2
  "${crypt[@]}" --status-fd 4 --decrypt --output "$work/result" "$input" 3<"$key" 4>"$work/status"
  grep -Fxq "[GNUPG:] GOODMDC" "$work/status"
  tar -tf "$work/result" >/dev/null
fi
# Atomic, same-filesystem publication without overwriting an existing recovery point.
ln -T "$work/result" "$output"

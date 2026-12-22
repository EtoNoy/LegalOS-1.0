#!/usr/bin/env bash
# Build a private worker installation outside the repository.
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
root="${LEGALOS_MODEL_DIR:?Choose a private model directory outside the repository}"
mkdir -p "$root"
cd "$root"
python3 -m venv venv
venv/bin/python -m pip install -r "$here/requirements.txt"
while read -r hash file; do
  model="${file%%/*}"
  target="${file##*/}"
  remote="$target"
  if [[ "$target" == *.onnx ]]; then remote="onnx/$target"; fi
  mkdir -p "$model"
  if [[ ! -f "$file" ]]; then
    curl -fsSL --retry 3 "https://huggingface.co/Xenova/$model/resolve/main/$remote" -o "$file.part"
    printf '%s  %s\n' "$hash" "$file.part" | sha256sum -c -
    mv "$file.part" "$file"
  fi
done <"$here/models.sha256"
sha256sum -c "$here/models.sha256"
for cmd in pdftoppm tesseract; do command -v "$cmd"; done

#!/usr/bin/env bash
# Environment must point to an already-running isolated local Supabase project.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export LEGALOS_LOCAL_AI_TOKEN="$(openssl rand -hex 32)"
export PATH="${LEGALOS_MODEL_DIR:?Run setup.sh first}/venv/bin:$PATH"
: "${LOCAL_SUPABASE_ANON_KEY:?Set the local anonymous or publishable key}"
: "${LOCAL_SUPABASE_URL:?Set the local loopback API URL}"
python scripts/matter-ai/worker.py &
worker=$!
trap 'kill "$worker" 2>/dev/null || true' EXIT
for n in {1..40}; do
  kill -0 "$worker"
  if curl -s --max-time 1 http://127.0.0.1:8765/ -o /dev/null; then break; fi
  sleep 0.5
done
bun scripts/matter-ai/e2e.ts

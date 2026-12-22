# Matter AI local verification

Use an isolated synthetic Supabase project. Do not import client files, use a production database URL, expose the worker port or commit local keys.

## Repeat the acceptance test

Install Bun, Supabase CLI, Docker, Python 3.12 with venv, curl, OpenSSL, GNU sha256sum, DejaVu Sans, Poppler utilities and Tesseract with English data. From the repository root run the following in Bash.

```bash
bun install --frozen-lockfile
supabase start
export LEGALOS_MODEL_DIR="$(mktemp -d)"
bash scripts/matter-ai/setup.sh
export LOCAL_SUPABASE_URL=http://127.0.0.1:54321
read -rs -p "Local anonymous JWT from supabase status " LOCAL_SUPABASE_ANON_KEY
export LOCAL_SUPABASE_ANON_KEY
bash scripts/matter-ai/check.sh
```

Check the CLI's local API port and adjust the loopback URL if necessary. Leave email auto-confirm enabled locally. The setup script fetches two Xenova ONNX models and their tokenizers and checks SHA-256 digests. The acceptance script starts a token-protected worker on 127.0.0.1 port 8765 and stops that worker on exit. Stop any prior worker first. The script creates two random users, a firm, a client, a matter and versioned files. It leaves these disposable records in the local database. It never accepts a non-loopback Supabase URL. Repeated runs can encounter local Auth rate limits.

Docker ran out of layer storage during validation in Cloud. The successful run used the official services directly on loopback instead. PostgreSQL 17 used port 55432, GoTrue v2.199.0 used 59999, PostgREST 16.8 used 53000 and Storage API v1.112.4 used 55000 with a local file backend. A local reverse proxy on 55421 mounted /auth/v1, /rest/v1 and /storage/v1. The CLI applied all 108 migrations to this clean database. Service binaries, temporary credentials, database and model cache live outside git and may disappear when the Cloud instance resets. The standard Docker startup above was not verified here.

## Interactive development

Use a synthetic owner or solicitor account in a local firm. Configure the variables below in a trusted development shell. Launch the worker and Vite with the same random token. Never give the token a VITE prefix. Only the public local anon key and loopback URL belong in the browser.

```bash
export LEGALOS_LOCAL_AI_TOKEN="$(openssl rand -hex 32)"
export LEGALOS_LOCAL_DEV=1
export SUPABASE_URL="$LOCAL_SUPABASE_URL"
export SUPABASE_PUBLISHABLE_KEY="$LOCAL_SUPABASE_ANON_KEY"
read -r -p "Synthetic firm UUID " LEGALOS_AI_TEST_FIRM
export LEGALOS_AI_TEST_FIRM
"$LEGALOS_MODEL_DIR/venv/bin/python" scripts/matter-ai/worker.py &
worker=$!
trap 'kill "$worker" 2>/dev/null || true' EXIT
bun run dev --host 127.0.0.1
```

The Vite development plugin replaces the generated client's hosted configuration in memory. It only runs during serve when explicitly enabled. Sign in, open Matters, select Open matter, then Matter AI. Search before selecting Generate answer. Local mode takes precedence over the gateway. Unsetting the worker token restores the existing keyword and optional gateway path. Leave the approved gateway model unset to prevent gateway calls.

## Evidence and limits

- The test checks Auth claims, solicitor access, checksummed upload, exact signed source download, local answer extraction, image OCR, a scanned second page in a digital PDF, semantic retrieval, vector reuse, version replacement and ethical-wall denial. The Chromium smoke test separately exercised sign-in through the rendered answer.
- Search revalidates authorised current versions, rereads bytes, and checks SHA-256 each time. At most 12 recent documents, 1 MiB each and 3 MiB total. OCR handles up to four PNG/JPEG images or PDF pages with empty text layers per request. It does not detect missing words on partly readable pages. The UI marks OCR passages for inspection.
- The worker stores MiniLM vectors in SQLite under the private model directory. Keys include firm, matter, immutable version, chunk position and a digest of the model and text. No document text is persisted by this index. Vectors are sensitive. A refresh prunes omitted chunks for that scope and removes vectors older than 24 hours on the next ranking call. There is no immediate deletion hook. Only current authorised chunks can score. The worker never receives Supabase credentials through its API.
- The first 128 chunks receive cosine scores. A similarity of 0.38 or above contributes twice the similarity alongside the distinct keyword count. The remaining chunks use keyword ranking. Eight passages can reach the answer model. Thresholds need evaluation beyond the supplied synthetic examples.
- DistilBERT selects a single suggested quotation. The application verifies that the text occurs in the cited passage. This cannot establish correctness, resolve conflicting sources or ensure that the model abstains on an unanswerable question.
- No hosted model or hosted vector index was deployed. Pending work includes isolated processing with enforceable resource limits, upload-driven incremental indexing, deletion propagation, durable job retries, calibrated no-answer handling and an Australian processing review. The loopback worker is for trusted synthetic testing only.

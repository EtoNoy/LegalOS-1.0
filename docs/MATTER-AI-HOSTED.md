# Hosted Matter AI operations

## Current deployment

The synthetic Tokyo Supabase project runs the JWT-verified `matter-index` Edge Function (version 36), pgvector, pg_net and pg_cron. A Node production build of `main` is running in a private Cloud preview. The connected Lovable project remains unpublished. Deploying the Edge Function does not update the LegalOS web application. Keep client data out until residency, retention, processor terms, file security and release controls have been reviewed.

The hosted database has these forward migrations.

| Version | Responsibility |
| --- | --- |
| 20261222120100 | Private jobs, chunks, opt-in and dispatch configuration, HNSW cosine index and access-checked retrieval |
| 20261222120200 | Batch offsets, retries and atomic visibility |
| 20261222120300 | Private document refresh, version eligibility and authenticated coverage |
| 20261222205851 | Optional physical PDF page on private excerpts and in authenticated results |
| 20261222212400 | Physical page validation and OCR provenance |
| 20261222212845 | Opening type and reference suggestions returned with authorised file hits |
| 20261222214621 | Atomic page completion markers and resume positions for PDF jobs |
| 20261227124005 | Durable PDF progress, gap list, adaptive retries and independent text retrieval |
| 20261227124213 | Exact cosine ranking within accessible documents |
| 20261227125211 | Job-scoped PDF segments, bounded immediate dispatch and physical page retrieval |
| 20261228003930 | Firm evidence search and document-specific graph publication |

## Firm evidence search

In a configured synthetic firm, an owner or solicitor can use the global search field and choose **Search inside documents**. Requires LEGALOS_HOSTED_INDEX=1 and LEGALOS_AI_TEST_FIRM on the web server plus an opted-in firm. Ordinary record searches now use POST. The explicit search sends the question to the authenticated worker for embedding. Results combine full-text candidates and vector similarity across current, ready, accessible matter documents. The database checks the final versions again and records per-matter access receipts. Restricted, pending, failed and unfiled files can be absent.

The web server rechecks firm role and document visibility under the caller’s session after the worker returns. It drops changed matter links, archived documents and superseded versions. The menu displays up to 12 excerpts, with original document references, version, page or ordinal, and OCR warnings. Filter by matter narrows this returned set only. Use Clear excerpts to remove results. Hiding the page or leaving results open for two minutes clears the display. This does not provide continuous permission monitoring. The browser opens a document by ID. Check its version before relying on the quote. Informal relationship, contact and child-related terms can be expanded and reordered by clue overlap. These matches do not identify the client or establish who struck whom. Compare the actual accounts. No external generation or cross-matter chat is involved.

Run `LEGALOS_SCALE_TEST=1 bash tests/database/run.sh` locally. Fixture setup creates 15,000 documents with one synthetic revision and one excerpt each. It checks a distinctive passage in the final document and absence for unrelated terms. Separate tests check suspension, ethical walls and current versions. This does not measure real uploads, rich documents, model recall or simultaneous users.

## How it works

1. A document insert, matter move, status or description change, or current version switch invalidates the old job and its chunks in the same transaction. Eligible records in an enabled firm receive a new generation. Unfiled and archived records are excluded. A fileless register description is labelled separately and has no download or external generation.
2. Once a minute the scheduler dispatches up to four due jobs using short-lived random tickets. Workers claim one ticket once. Only the service role may claim or finish. The request cannot specify a Storage path. The database resolves the version and the worker checks path, size and SHA-256 before extraction. Successful PDF commits can issue the next ticket via pg_net for up to eight leases per chain. The scheduler resumes after the cap, a dispatch failure or lease expiry. Do not log tickets or document contents.
3. TXT, CSV and DOCX retain the 1 MiB and 512-excerpt limits. Hosted PDFs accept up to 24 MiB, 8,000 physical pages and 64,000 excerpts. On-demand PDFs retain 1 MiB and 50 pages. A cache miss verifies the entire object and reads up to 128 digital pages. The private job retains at most 512 KiB of remaining text. Each successful batch consumes only finished pages. A dense page remains cached with an excerpt offset. Job replacement discards the cache. English GTE-small embeds up to four overlapping 900-character excerpts per lease. Retries reduce the batch to two and then one and retain that reduction for the generation. Dense pages may require multiple passes. The parser caps extracted text at 1 MiB per window and 512 excerpts per page.
   - An empty text layer triggers English OCR on a separate page. No recognised text advances the cursor with a gap. A wholly unreadable PDF fails. Search coverage shows total missing pages and up to 20 page numbers per affected file. Check originals for partial layers and header-only text. Hosted gaps suppress answer generation. Older indexed files require refresh for page progress.
4. Worker leases expire after three minutes. Stale completion cannot publish after a change. A batch may be attempted three times. Permanent errors stop immediately. Incomplete chunks are excluded from search until the final batch commits. Existing rows can remain in a failed generation until refresh or removal.
5. Queries require a signed-in owner or solicitor, current active membership, an accessible matter and accessible documents. The service role is reserved for the worker. `ai_match` unions up to 48 exact cosine candidates within accessible documents with up to 48 independent English full-text hits and returns up to eight excerpts, favouring distinct documents. The application checks current document links and versions again. Coverage shows ready, pending, failed and total non-archived records. Ineligible records may appear only in the total.
6. The web branch lists explicit event starts and invoice due dates in chronological order when at least two statements include a year. It links back to excerpts and does not write to the matter chronology. Same-day deadlines appear before timed events for display only. The UI highlights explicit differences and agreements in start times by event and date, and invoice totals, issue dates and due dates by reference. Bare dollar amounts stay separate from AUD. Comparisons include quotations and source links. A possible conflict suppresses generation. Similar events or reused invoice numbers can be unrelated. The checks cannot determine which account is correct, and they miss paraphrases and facts outside retrieved passages.

## Deployment and recovery

- On an isolated new project apply the published migrations in sequence. Confirm the required extensions, the `ai_vector_cosine` index and the `legalos-matter-index` schedule. The portable PostgreSQL test cluster uses an exact numeric fallback without pgvector.
- Deploy `supabase/functions/matter-index` with its deno.json import map, JWT checks enabled and Supabase-managed runtime credentials. Configure the single private dispatch row with that project's HTTPS function endpoint and legacy anonymous gateway JWT. Never place a service key in this row. The scheduler sends the anonymous JWT plus the single-use job ticket.
- Opt in only an approved synthetic firm in `private.ai_firms`. To backfill or retry one record, run `select private.ai_refresh($1::uuid)` with a bound document ID as the database administrator. This invalidates old derived data immediately. Removing the firm enrolment cascades to derived jobs and chunks. Pausing the cron job alone does not remove data.
- For the branch web server set `LEGALOS_AI_TEST_FIRM` to the synthetic firm UUID and `LEGALOS_HOSTED_INDEX=1`. Leave `LEGALOS_LOCAL_AI_TOKEN` unset. Verify migration `20261228200000` on the target project before deploying the web build. Set the Supabase URL and publishable key through the existing server configuration. No Lovable key is needed for retrieval. With no hosted hits the application attempts bounded on-demand search. An index error fails closed. Local mode remains available for OCR and scanned PDFs as described in [the local guide](MATTER-AI-LOCAL.md).
- Monitor only counts and failure categories. A failed job with a pending offset should be investigated before refresh. Use the following aggregate query in a privileged database session.

```sql
select j.state, j.failure, count(distinct j.document_id) as documents, count(c.ordinal) as chunks
from private.ai_jobs j left join private.ai_chunks c using (document_id)
group by j.state, j.failure;
```

## Verification record

The uploaded DOCX was linked to its existing same-client matter with permission. Its 37 indexed passages reference the current immutable version. A rollback-only authenticated database test returned eight matching excerpts for a stored-vector query, rejected a mismatched firm and showed one ready record. No extracted file text was needed in the test report.

Two separate synthetic register descriptions were indexed. Editing the attendance record removed the 09:30 passage immediately, then indexed 09:45. Comparing the retrieved evidence flagged 09:00 versus 09:45. A semantic probe for car theft in Western Australia matched the witness account's stolen automobile with lexical score zero. Archiving the probe removed its own vectors before the test query.

The hosted worker and authenticated database retrieval were exercised separately. Web verification followed in version 10. This earlier check covered the DOCX and register path. See the OCR checks below.

## Version 5 checks

A generated digital PDF was read in Deno. Tests cover extraction across two pages, rejection of an additional blank page, Unicode boundaries and the excerpt limit. The deployed worker files matched the source and the scheduler rebuilt the synthetic attendance description on its first attempt. This exercises the worker and embeddings. Verify the PDF-specific path separately using a small text PDF in the opted-in synthetic matter. Check its current version, ready state and excerpt count, then compare a unique phrase against the original. Use a blank-page fixture to check that no partial result publishes.

## Version 6 checks and review behaviour

Worker v6 preserves page identity across batch offsets. The database accepts page numbers from 1 to 50 for PDF versions. It discards page labels for register descriptions and other files. Search sends the physical page to the citation view and model context.

The web branch computes a SHA-256 digest over the requesting user, firm, matter, question, provider selection and ordered passages including revision identities. Generation reruns authorised retrieval and compares the digest before inference. A changed result requires another search. This check does not grant access or prove that a human read a passage. The matter component clears results when changing matter or firm.

A rollback-only hosted database test returned the expected version and page 3 under the authenticated role. The worker separately processed a generated PDF in Deno with simulated services and rejected a wrong digest. A hosted register refresh left four ready records and 43 passages. No hosted PDF was available for a complete Storage test.


## Hosted OCR and classification

The worker loads PDFium 3.0.1, tesseract-wasm 0.11.0 and the English best integer model from @tesseract.js-data/eng 1.0.0. Only fixed asset requests go to jsDelivr. The worker verifies pinned SHA-256 digests before using the binaries. Document bytes, page images and recognised text stay inside Supabase during OCR. An unavailable or mismatched asset stops extraction. Vendor assets and review processing terms before any client deployment.

Pages with no digital text are rendered in document order at up to two million pixels and a longest side of 2,000 pixels. Each OCR page requires a fresh verified read. Dense pages may exceed runtime limits even within the caps. Standalone image OCR remains local. Partial digital layers, handwriting, rotated scans and complex layouts need manual review. Retrieving OCR excerpts or detecting incomplete on-demand OCR disables generation. Existing failed uploads require a refresh after deployment.

Private generated columns classify the opening excerpt by explicit heading and extract a labelled reference. Later hits inherit those suggestions with the original page and OCR indicator. Fileless descriptions receive no document classification. The branch also extracts explicit dates, court mentions and identifiers from each matched file excerpt and quotes the source. These suggestions never overwrite the filed category or create a deadline. Differences in fully dated event times and invoice details can now be flagged inside one file. Repeated mentions in one file cannot confirm an account independently.

The temporary JWT-verified v8 Storage probe ran after the synthetic attendance job completed. It uploaded a fixed two-page synthetic PDF to a unique private path, downloaded and checksum-verified it, extracted the digital time 09:00, read TEST-420 and 09:45 from the scan and embedded the OCR text. The probe returned success and left zero matching Storage objects. Normal v9 matched all six repository files. A separate rollback-only authenticated database test returned a page 2 OCR hit with page 1 witness statement metadata. This did not exercise the browser upload flow or persist a PDF in Document Centre.

For a local real-engine smoke test use a two-page mixed PDF with 09:00 on the digital first page and TEST-420 and 09:45 on an English image-only second page. From the repository root run the following command with the synthetic fixture in the working directory.

```sh
deno run --config supabase/functions/matter-index/deno.json --no-lock --node-modules-dir=none --allow-read=LegalOS-OCR-check.pdf --allow-net=cdn.jsdelivr.net scripts/matter-ai/check-pdf-ocr.ts LegalOS-OCR-check.pdf
```


## Version 10 verification and limits

A successful batch stores a page completion marker with its last excerpt. The next lease resumes at the first unfinished excerpt or advances to the next physical page. Database offsets, version checks and final publication remain atomic. Replacing a version invalidates its entire cursor. Empty OCR output still fails the generation to avoid hiding missing evidence. Long pages may repeat OCR until their final excerpt is embedded. Files still download in full for each lease. Watch bandwidth and processing times before enabling larger volumes.

A 1.5 MiB synthetic 60-page PDF with four image-only pages passed all physical page and OCR checks in Deno using simulated Storage, embeddings and RPCs. Separately, a hosted rollback test claimed and completed 60 batches with six synthetic OCR flags. Page 200 and rejection at 201 were exercised locally. No large file was uploaded to the hosted Document Centre in this pass.

The chronology groups equal claims from distinct documents, keeps the additional source links and labels competing values. It checks explicit, fully dated event starts and ends on the same day and invoice issue and due dates for the same reference. The latest start and earliest end give one possible inversion per group. This warning blocks generation. Multiple events on a single day or reused invoice references can yield false positives.

For a private Node deployment build with `NITRO_PRESET=node-server npm run build`. Serve the resulting server/index.mjs with its public assets and the hosted settings above. The server needs outbound HTTPS and trusted system certificates to fetch Supabase signing keys. Missing network configuration produced a misleading invalid-token error after successful sign-in. The owner-only Cloud deployment was verified in shared Chrome after correcting the server environment. Search returned eight versioned excerpts from two ready files and a cited DOCX download completed. No external generation was enabled.

### Browser-to-index verification on 23 December 2026 (Sydney)

A normal signed-in Document Centre upload filed LegalOS-synthetic-large-scan.pdf against the linked test matter. The 1,491,332-byte PDF has one text page and four image-only pages. The stored version digest matched the source. Cron advanced the job to ready with physical pages 1–5, four OCR flags and no failure. The authenticated Matter AI panel reported three ready records and zero failures. Searching “Witness statement page 60” returned version 1, OCR, physical page 5 as S1. The final scan carries the printed number 60 because this file is a subset of the larger fixture. The browser preview displayed five pages. This verifies the previous size and scan limits were exceeded in a real hosted job. A full 200-page hosted upload and generated legal answers remain untested. Retain the synthetic upload for regression checks.

### Repeatable 8,000-page extraction and database checks

Run from the repository root with Python 3, PyMuPDF and Deno 2. The generator writes a synthetic PDF to stdout. The verifier uses the worker's parser, OCR engine and page batching with fixed, checksum-verified software assets from jsDelivr. No document upload is involved.

```sh
python3 scripts/matter-ai/large-fixture.py > /tmp/legalos-8000.pdf
deno run --no-lock --config supabase/functions/matter-index/deno.json \
  --allow-net=cdn.jsdelivr.net --allow-read=/tmp/legalos-8000.pdf \
  scripts/matter-ai/check-large-pdf.ts /tmp/legalos-8000.pdf
```

For the heavier mixed case add `--dense` after `large-fixture.py` and after the PDF path on the verifier command. This places scans on pages 4, 22 and every 80th physical page through 8,000. The local run matched all page labels exactly, with 102 English scans, 103 reads (previously 204) and 2,103 batches. The fixture now uses PDF compression. It measures clean synthetic text, excluding handwriting, damaged scans and complex layouts. Version 34 checks decoded asset sizes against the stream ceiling and SHA-256 digest. Only uncompressed responses must also match the declared wire length.

Worker v36 reads past a leading scan on the first attempt and retains only the following digital pages after the database advances its cursor. Partial scans and retries keep the conservative path. The four-scan test now uses 67 reads. The original 5.2 MiB fixture passed with 70 full-file reads and 2,005 four-excerpt batches including four English scans. The previous 16-excerpt simulation needed 506 reads. These counts model the parser and cursor, excluding real embedding CPU, retries, queue time and network latency. The hosted 16-excerpt attempt hit the CPU limit. Do not derive a hosted time estimate from local execution. Repeated reads remain significant on scan-heavy files.

## Evidence match review

Firm evidence search ranks authorised current excerpts using matching concepts, quoted wording and reference IDs. The review filter keeps OCR, possible denials and reversed or mixed party roles visible for inspection. Labels describe words in a candidate passage. They do not establish identity, legal effect or a factual contradiction. Search is bounded to the retrieved candidates. Open the original version before relying on a match.

## Conversational case search

With hosted indexing enabled, ask “Compare pages 1, 4,000 and 8,000” then “How do those pages differ?” Physical numbers apply across all accessible indexed PDFs in the matter. Check document names and versions. The worker ranks matches on each requested page using the question. Missing pages or ranges over four prevent generation. Generated answers must cite each requested page. OCR, incomplete text and conflict safeguards still apply. Search summaries link to excerpts, not original PDF coordinates.

“Read page 50” followed by “What about the next two pages?” requests physical pages 51 and 52. “Compare that page with page 55” requires one prior page. Only the last three user questions can supply page context. An unrelated turn breaks the chain. Ambiguous or out-of-range relative requests require explicit page numbers before generation. Always check which document each page belongs to.

Other questions can search references, quoted terms and separate issues in parallel. A general case summary can add chronology, disputed evidence and obligations. Up to four passes return eight candidates each. The server interleaves them, deduplicates chunk locators, checks for mixed revisions and sends up to 12 reviewed excerpts to the approved provider. This is selective retrieval. Neither the search nor an answer establishes exhaustive review. Structured findings check exact quotations. Source IDs alone do not verify legal conclusions.

A rolled-back hosted synthetic test verified text, vector and physical page retrieval at 1, 4,000 and 8,000. Keep the arithmetic offset in the vector ORDER BY to avoid approximate global HNSW filtering. Test a full-size Storage upload, signed-in provider responses, dense scans and rate limits before wider deployment.

## Version 11 verification

The hosted synthetic five-page scan returned to ready with five ordered passages including four OCR passages. All six deployed files matched the repository and JWT verification remained enabled. The synthetic 200-page local fixture required 103 leases, down from 200. That test included real extraction and OCR with four scans. A separate local handler run simulated Storage, database and model responses and rejected a mismatched digest. The 103-lease result measures work on that fixture, not elapsed time on hosted infrastructure. Dense pages, scans, retries and the dispatch interval still affect completion time.

## Hosted 200-page verification

Uploaded LegalOS-QA-200.pdf (2,241,659 bytes) through the signed-in Document Centre. The existing v11 worker produced 200 ordered page numbers and 200 embeddings with no page-label mismatches. OCR covered pages 4, 22, 51 and 200. A temporary three-second dispatcher for this synthetic job expired on completion. Confirmed its removal. This run does not establish ordinary one-minute schedule latency.

The private preview required both the synthetic firm allowlist and hosted index flag. With those enabled, Matter AI reported four ready records and no pending or failed records. Searching for “Witness statement page 200” returned the final OCR page first. The cited version downloaded through the browser matched the uploaded SHA-256 digest. This verifies retrieval and original-file access. Answer generation was disabled.

## Conversational generation on synthetic matters

Keep the test firm and hosted index settings above. Unset LEGALOS_LOCAL_AI_TOKEN because the legacy extractive worker takes precedence. Choose a single provider on the server with LEGALOS_AI_PROVIDER and set LEGALOS_AI_APPROVED_MODEL to an approved Chat Completions model supporting JSON responses. The default lovable uses LOVABLE_API_KEY. An independently configured openai deployment uses OPENAI_API_KEY and requests store=false. Keep credentials in server secrets. There is no automatic provider failover. Obtain separate approval before enabling external processing, including for retention and residency.

The reviewer sees the destination and sources before generation. Up to three previous questions are used for context. The provider receives questions and selected passages. Earlier generated answers are never evidence. Each turn checks access and refreshes evidence. Citation IDs establish provenance only. Check factual support manually. The latest accessible conversations are loaded from the private turn table described below. The in-process guard still caps an actor at ten requests per minute. Migration `20261228200000_matter_ai_distributed_rate_limits.sql` adds atomic database windows of ten requests per actor per firm and 25 requests per firm per 60 seconds. Chat and drafting require this RPC before generation. It rechecks active membership, owner/solicitor role and matter access before consuming a slot; database errors fail closed. The counters store IDs and counts only, not prompts or tokens. These are request caps, not token/spend budgets or provider-wide quotas.

For an isolated Linux x64 synthetic smoke test use a private runtime directory outside the checkout. Obtain qwen2.5-1.5b-instruct-q4_k_m.gguf from Qwen/Qwen2.5-1.5B-Instruct-GGUF. The worker checks its SHA-256 before loading. With RUNTIME and GGUF set to absolute paths, run from the checkout in a private shell with tracing disabled.

```sh
npm install --prefix "$RUNTIME" --ignore-scripts --omit=optional node-llama-cpp@3.14.0 @node-llama-cpp/linux-x64@3.14.0
cp scripts/matter-ai/chat.mjs "$RUNTIME/"
export LEGALOS_CHAT_TOKEN="$(openssl rand -hex 32)"
export LEGALOS_AI_PROVIDER=loopback
export LEGALOS_AI_APPROVED_MODEL=qwen2.5-1.5b-instruct-q4_k_m
node "$RUNTIME/chat.mjs" "$GGUF" &
```

After loading, run `bun scripts/matter-ai/check-chat.ts` from that shell. It uses synthetic retrieval fixtures and real local inference. Start the private Node app with the same server variables. Keep port 8766 on loopback. This single-request worker is for testing only.

## Private conversations and briefing reports

Migration `20261223225840_matter_ai_turns.sql` is applied to the synthetic Tokyo database. Successful searches insert a question. Generation updates its answer and citation labels. The database derives the actor from the authenticated session. Policies require an active owner or solicitor, the correct firm and matter, current matter access and all recorded versions still available and accessible. A superseded or archived version hides the affected turn. A question without a version remains scoped to the matter and actor. No passage text, storage URL, access token or embedding is copied into the history table.

Opening Matter AI, refreshing records and resuming a thread fetch the latest 100 accessible turns. New conversation starts a separate thread and retains saved data. A stopped request may already have saved. There is no automatic expiry or user-facing purge. Agree retention, deletion, audit, backup and legal hold requirements before considering real data. Saved content is user-owned and editable under RLS. Never use it as an authoritative legal record. The server obtains up to three recent questions for context before each retrieval and generation. Saved answers are excluded. Inspect context and cited evidence before sending anything to a provider.

The summary and downloadable plain-text briefing are generated on read using the current matter, scheduled and recent events, open tasks and active document register. Dates use Sydney time. Sections indicate display limits. The summary uses exact open task and active document counts. No model call, file-content analysis, scheduled job or saved report copy is involved. Treat downloaded files as private snapshots outside the access controls of LegalOS.

## Issue-specific assessment and evidence briefing

In Matter AI, search for a specific issue. Inspect the retrieved text, context, coverage and source versions. Open **Review evidence briefing** for an extract-based report even if generation is blocked. **Generate case assessment** sends the reviewed question, context and excerpts to the displayed provider after fresh retrieval and access checks. The existing extractive worker cannot write an assessment. With a compatible gateway, a successful draft replaces the preview for that turn and appears in the evidence briefing. Download the plain-text snapshot before switching searches. The chat stores the answer and source labels, not the full briefing. The automatic matter record summary remains separate.

- Scope is the current set of up to eight retrieved excerpts. Results may omit relevant documents, including those pending indexing. A passed check does not establish truth or completeness.
- Rules compare explicit event times, named venues with full dates, attendance statements, numbered interview dates and invoice details. They can miss paraphrases, conflate similarly named events, and flag differences in address precision. Resolve discrepancies against the originals. A matching statement may have been copied.
- Attendance, invoice totals, issue and due dates, numbered interview dates, event times and named venues require a standalone statement. A single line break may wrap a qualification. Embedded claims, questions and trailing qualifications can be omitted from the chronology even when relevant. Raw excerpts remain available for review, including to the selected provider during generation. Check the full record because an excerpt boundary can remove a qualification.
- For attendance and invoice claims, common uncertainty labels and immediately following qualifications can suppress a derived match. A qualification about a due date leaves a separately stated total eligible. Check nearby context manually, especially corrections, vague pronouns, shared names and text split between excerpts.
- Explicit “Correction: Invoice …”, “Revision: Invoice …”, “Corrected invoice …” and “Revised invoice …” statements can be matched by repeated invoice reference, field and currency where applicable. Incompatible values keep both quotes for review. No automatic supersession. Corrections without a repeated identifier may be missed.
- Attendance and venue mentions are checked within the same event type and date. Where a first name, surname or compatible attendance initial could refer to a longer name, **Check identity** links the excerpts. The short form stays out of the chronology and comparisons and generation is blocked. Full names remain separate. A name alone cannot establish identity. Initials, aliases, homonyms, combined names and separate events on the same day still require manual checks.
- Each document gets a stable alias within one model request. Assessments require at least two distinct cited documents with different excerpt text after whitespace and case normalisation. Citation IDs verify membership only. Verify the model's interpretation manually.
- Single-document matches generate separate verification questions. A maximum of three such checks from cited excerpts accompanies the saved assessment. The briefing includes all matched checks, chronology, source text and detected disagreements. Never infer a document is absent from the file based on these matches.
- Conflicts, inverted sequences, register-only excerpts, OCR and detected partial extraction block AI synthesis. Downloaded drafts leave LegalOS access controls. Use synthetic files only.

## Indexed matter review and structured findings

Apply 20261226071053_matter_intelligence.sql after the existing index migrations. In Matter AI choose **Review indexed files**. Refresh after edits. This read uses the current user's permissions and the existing index without a provider call. It covers up to 12 recent eligible files and 1,024 excerpts, with up to 100 results per section. Filter searches displayed results only. Check omitted, unprocessed and older files separately. Verify OCR against the original before relying on it. The question answering path still selects up to eight passages.

OpenAI requires strict JSON Schema support on the approved Chat Completions model. Lovable uses its existing JSON path unless LEGALOS_AI_STRUCTURED=1 is set on the server with a compatible model. Loopback retains its synthetic JSON path. In strict mode expect one to eight findings, each with a known source and a contiguous 8–400 character quotation checked after Unicode and whitespace normalisation. Reject invalid output. Confirm the quoted text actually supports each claim and check contrary evidence manually. Usage appears when reported by the provider. The request caps above do not impose a token or spend cap, and there is no provider-wide quota across firms.

Run `bun scripts/matter-ai/evaluate.ts` offline to check synthetic retrieval and quotation handling. Use separate human-reviewed examples for legal accuracy and false conflicts. Keep external providers disabled until processing and spend are approved.

## Persistent evidence claims

Migration `20261226073113_persistent_intelligence.sql` materialises claims on private index rows, including existing excerpts. Re-indexing maintains them without an extra worker or provider request. Only the current authorised snapshot exposes these claims. Refresh an open review to fetch changes. Superseded claims disappear with their source rows. This is not an approval ledger.

The extractor recognises labelled lines such as “Witness: Alex Smith” and complete standalone statements such as “Alice Smith represents Casey Jones.” It expects two two-part names and one supported verb phrase. It does not infer identity across records or promote OCR to a fact. Review original context, including qualifications outside the excerpt. Updating the extraction logic requires a forward migration that recomputes stored values for existing rows.

Strict provider statements must preserve numeric tokens in the quotation. Values written out in words, units, attribution and meaning still need human checks. The legacy JSON and local loopback paths do not enforce structured findings.

## Evidence graph and solicitor review

Migration `20261226080545_evidence_graph.sql` backfills eligible claims and publishes new edges transactionally when a versioned job becomes ready. The source document or an explicit subject points to a value through the extracted predicate. A mention is scoped to its source. Following a name searches text across accessible files and corrections without merging people.

In Matter AI choose **Open evidence graph**. Review the original source first. Only the solicitor role can confirm a decision. Approve original refers to the extracted text even after a correction. Correct value replaces only the target in the review panel. Reject an incorrect subject or predicate. The original quote is retained. Decisions belong to the matter, visible to authorised solicitors and owners. Refresh after updates or an uncertain save. A changed revision requires a fresh review.

The graph shows 25 links per page. Include superseded evidence to inspect earlier generations and see when they were retired. Each link displays up to 50 recent decisions. Re-indexing never transfers approval. Historical visibility requires an accessible document in the same matter and a retained available version. Archiving hides the links and physical deletion of source rows cascades to graph history. Establish legal retention requirements before real use. The graph does not change the source, normal AI retrieval, or the automatic briefing.

## Drafting workspace

Apply `20261226083331_drafting.sql`. Open **Drafting** or use the matter tab. Owners and solicitors with matter access share working copies. Editing and history work without AI. Autosave creates a revision after 1.8 seconds of inactivity. A competing revision prompts Save as copy. History previews prior text and restores its formatting as a new revision. Drafts are separate from the Document Centre index. Saving a draft does not file it, approve it or send it.

The AI assistant uses the approved server gateway and LEGALOS_AI_TEST_FIRM. Generation sends the instructions and any explicitly selected facts. Rewriting sends those instructions, one selection of up to 5,000 characters in one paragraph and up to 1,200 characters of context on each side. Both tasks can use up to five selected approved or corrected facts. Source versions and review revisions are rechecked before and after generation and again on acceptance. Clear the selection to stop including those facts in later requests. Confirm the displayed provider and model before submitting. Access is checked before generation and again before returning a proposal. Do not submit real client information. A preview may contain incorrect assumptions or change legal meaning. Review against originals before applying. Numeric token checks cannot verify semantics.

For synthetic local testing use the updated scripts/matter-ai/chat.mjs in the private worker environment described above, then run `bun scripts/matter-ai/check-drafting.ts` with the matching loopback configuration. This smoke test checks a receipt request, a rewrite preserving the deadline and a supplied witness fact. It does not measure general drafting quality. No provider fallback. Revisit retention, approved facts, external processing and shared cost controls before production.

## Evidence timeline and clause comparison

In a synthetic matter open **Matter AI → Review indexed files**. Search results also include an evidence timeline when supported accounts are found. The indexed snapshot covers at most 12 files and 1,024 excerpts. The search view covers retrieved passages only. Refresh after changes. Both use pattern matching on text, with OCR excluded from automatic comparisons. These are leads for investigation. A match does not establish identity, reliability or independence.

- **Needs review** includes different values for a shared subject and events that may be out of order. **Check order** shows a specific earlier and later record. **Compare alternative** pairs one different value. Use **Pin** for other combinations. A comparison stays visible as filters change. Reset filters and clear comparison separately.
- Document filtering finds accounts mentioning a file. Open **Sources and verification** for all contributing versions, quotations and suggested checks. A repeated excerpt means the full excerpt text matched after normalising case, whitespace and Unicode. Distinct wording can still come from one underlying record. Multiple mentions in one document do not count as multiple supporting documents.
- Supported new patterns include numbered invoices paid, notices dispatched or received and exhibits collected, submitted or analysed, using full English month dates or ISO dates for these actions. A prepayment can be legitimate. Receipt does not prove effective service. Missing context means an expected earlier event was not matched in this snapshot. It does not prove that the event never occurred.
- Up to 200 accounts are presented with disputed values and sequence issues prioritised. Undated amounts and times without a year are excluded from date-range results. Calendar days are elapsed days, not business days or calculated legal deadlines. Existing generation restrictions apply to conflicts detected in the retrieved excerpts. The indexed review and search may have different coverage.
- **Contract review** shows up to 60 matching lines, sharing space across documents. Select two to compare plain text and distinct numerical strings. Reverse the comparison to change direction. Review the cited versions, schedules, exceptions and definitions. A matching line may be commentary or part of a clause. Topics include payment, indemnity, liability, renewal, termination, confidentiality, governing law, assignment and intellectual property. The search briefing includes up to ten matching lines.
- **Prepare AI question** and **Prepare evidence question** fill an editable question. Neither starts a search nor calls a model. Existing conversation context can affect retrieval. Run the search and check the returned sources before requesting generation. Pinned accounts and selected clauses are temporary and do not constrain retrieval.

## Contract review and evidence tasks

In Matter Intelligence, compare numbered clauses and definitions in the current snapshot. For example, a standalone “Agreement ID: A-92” can connect “4.1 Payment is due within 30 days” in one version with “Amendment 2: Clause 4.1 is deleted.” in another file. Without a shared explicit identifier, review each version separately. Check missing originals, sequence conflicts, later edits after deletion and unresolved references against the complete instruments. Quoted definitions such as “Service Day” means … can expose inconsistent wording or reciprocal references. These are pattern matches within available excerpts, capped at 80 findings and 12 records per finding. A missing reference can reflect incomplete indexing. Verify execution, priority, effective dates and context before advising.

From a cited finding, timeline entry or clause, select the source and assign a task to an eligible solicitor or owner. Review the title and optional deadline before confirming. Tasks retain a locator to the cited version, index generation and excerpt. Recheck the source when its status changes. Access is checked again when reading links. OCR and local-only bundle pages are ineligible.

## Large PDF review

In Matter AI select Large PDF review and choose a local text PDF. Search by phrase or keywords, open matching pages, check timeline and contradictions, then download the page-cited report if needed. Protect downloaded reports as client material. Clearing the review closes the worker. This tool does not upload, attach, OCR or send the file to a model.

Limits are 8,000 pages, 128 MiB, 48 million text characters total and 200,000 per page. Available device memory can impose lower limits. Check pages without text separately from pages skipped by the analysis budget (20,000 characters per candidate page and 25,000 anchor occurrences overall). The timeline prioritises up to 200 items. Repeated values can share the first matching page. A search miss or an empty conflict list cannot establish absence. Keyword questions retrieve passages. Hosted chat cannot access this local text.

After a production build run `node scripts/matter-ai/check-bundle.mjs` to exercise the compiled worker with synthetic pages. Also verify scanned, encrypted, image-heavy and mixed-layout bundles before wider rollout.

## Practice record discovery

Choose **Search across records** to search authorised practice data. Owners and solicitors can also select **Search records + document text** to run the same lookup alongside indexed evidence retrieval. The document search uses the existing embedding worker and its configuration gates. The record search uses local query expansion and PostgreSQL full-text ranking. No business records are sent to an external model by this feature.

The 20 result types cover clients, enquiries, enquiry notes, matters, tasks, communications, document metadata, events, parties, requirements, disclosure, evidence, custody, time, cost reviews, invoices, invoice items, payments, current draft titles and the caller's accessible AI conversations. Subrecords open the relevant parent or matter section. Drafts open the matter's draft library. No private draft body, historical revision, credentials, access log or administrative configuration search is exposed.

The caller's RLS session runs workspace_discovery. A separate restricted helper returns current draft titles only for accessible matters and permitted lawyers. Results are bounded to 30 ranked candidates with per-type diversity. The filter narrows these results only. Queries use up to 24 normalised terms and bounded text per row. Treat a match as a lead, not a finding or exhaustive review. Long text may be truncated. Semantic document retrieval remains limited to current indexed files. Next evaluate structured intent filters, long-record recall, permission changes during review and indexed projections under concurrent production load.

## Ask daily briefing and action decisions

The Ask welcome screen consumes the existing dashboard snapshot in the user's scheduling zone. The workspace polls every minute while active. It suppresses the brief on dashboard errors. The assistant ranks flags by rules and offers live queues. It runs no unattended scheduler or external generation job.

An owner or solicitor can select Plan actions on a matter result or evidence excerpt. Suggested steps use search wording. Check the matter identity and deadlines manually. Each request contains 2–5 tasks for the signed-in actor. The decision records the proposed titles and UTC deadlines even when declined. Approved tasks follow normal matter visibility. The receipt is private to the actor while authorised and the UI shows the latest 20 per matter. It records the caller's decision, with no second-person review. There is no automatic expiry. The foreign key prevents removing referenced matters without addressing their receipts.

If a response is lost, refresh decisions and match the request ID. Retry the same decision only. A new plan has a new key and can create duplicates. The database locks the matter, checks access and active role, serialises actor/request retries, then commits the batch and immutable receipt together. An existing request with a different payload is rejected. Never assume closing the assistant cancels a submitted write.

## Evidence-backed daily briefs

Open Ask LegalOS as an owner or solicitor. Choose **Review evidence by matter** for a dashboard matter or search for the file and select **Daily brief**. The dashboard shortlist groups visible task, unresolved event and missing-action rows by matter ID. It is a sample. The selected matter is fetched again with the caller's session.

The brief reads up to four open tasks, the latest past scheduled event, three upcoming events and four passages from Matter AI retrieval. It compares local calendar dates and exact reference tokens, flags possible overlaps and identifies records to check. Shared dates do not establish a connection. A change mentioned in a passage may concern another obligation. Always check source documents and court records. The editable action plan uses local check templates. AI prose cannot execute tasks.

The generation path requires the existing synthetic firm gate, an operational record, eligible versioned document excerpts and a gateway with structured findings. For Lovable use the approved model and LEGALOS_AI_STRUCTURED=1 with server-only credentials. Check model support, cost and firm policy first. The existing local extractive mode cannot generate this briefing. The dashboard never schedules provider calls. Opening evidence uses existing retrieval and can incur indexing/search costs.

Review displayed source text before sending. Task and event titles and document excerpts can identify clients. The prompt includes local date, zone, source numbers and displayed bodies. Separate identifiers, file names and other matters are excluded. Review is bound to the actor, scope, record snapshot, evidence and provider configuration. The server reserves generation quota and audits document access. It checks the operational snapshot again and revalidates document versions before returning. Changes can invalidate an in-flight request after provider processing has started. Refresh and review again. A failed call may still cost money.

Each finding needs a matched quotation. The answer must cite a document and at least one task or event. Citation checks cannot prove the legal interpretation. Brief text is transient and is not written to Ask history. Existing access receipts and any separately approved task decisions follow their own retention policies.

## Structured synthetic loopback and retrieval diagnostics

Use the private worker setup above with the pinned model. Set LEGALOS_AI_STRUCTURED=1 on the private web server alongside LEGALOS_AI_PROVIDER=loopback, LEGALOS_AI_APPROVED_MODEL and the shared LEGALOS_CHAT_TOKEN. Keep the local extractive mode unset. Copy the updated chat.mjs before restarting the worker. Run `bun scripts/matter-ai/check-structured.ts` with the same settings. It uses two synthetic texts and the real worker, and requires verified quotations from both sources. Run check-chat.ts in a separate shell with LEGALOS_AI_STRUCTURED unset to check legacy responses. The synthetic transport simulates the generation quota RPC. The app still requires a live quota reservation. Never expose port 8766 or commit model weights or tokens.

The worker processes one request at a time. Grammar constraints enforce response shape only. Exact quote, attribution, numeric and access checks still run on the web server. The model can omit evidence or fail verification. Do not use the small test model for legal decisions.

Indexed searches preserve each pass leader, then favour distinct documents, unseen physical pages and finally remaining ranked chunks. Selection stays within four searches, eight candidates per search and twelve displayed excerpts. The evidence panel reports retrieval counts and links each search term to its selected citations. The same chunk returning different content or pages invalidates the search. Daily briefings prioritise differing accounts and renumber citations after operational records.

With structured mode active run `bun scripts/matter-ai/check-chat.ts --daily` to exercise the full daily preview, digest, retrieval, generation and final validation sequence with a synthetic task and hearing notice. It simulates Supabase transport. Run after the build and scale tests to avoid CPU and memory contention. The private preview worker is temporary and must be restarted after the environment is reclaimed.

## Local related wording check

In Matter AI, expand Large PDF review and select Include related wording. This mode looks for common alternatives within 360 characters on each readable page. It shows the closest matching passage and recognises a limited set of English role patterns. Inspect the full page, especially for disputed accounts. Exact phrase remains a separate option. The local worker sends no PDF data to the model. After building, run `node scripts/matter-ai/check-bundle.mjs` to verify the production worker against a generated 8,000-page PDF.

# Hosted Matter AI operations

## Current deployment

The synthetic Tokyo Supabase project runs the JWT-verified `matter-index` Edge Function (version 9), pgvector, pg_net and pg_cron. The application changes live on `work/matter-document-search`. Deploying the Edge Function does not update the LegalOS web application. Keep client data out until residency, retention, processor terms, file security and release controls have been reviewed.

The hosted database has these forward migrations.

| Version | Responsibility |
| --- | --- |
| 20261222120100 | Private jobs, chunks, opt-in and dispatch configuration, HNSW cosine index and access-checked retrieval |
| 20261222120200 | Batch offsets, retries and atomic visibility |
| 20261222120300 | Private document refresh, version eligibility and authenticated coverage |
| 20261222205851 | Optional physical PDF page on private excerpts and in authenticated results |
| 20261222212400 | Physical page validation and OCR provenance |
| 20261222212845 | Opening type and reference suggestions returned with authorised file hits |

## How it works

1. A document insert, matter move, status or description change, or current version switch invalidates the old job and its chunks in the same transaction. Eligible records in an enabled firm receive a new generation. Unfiled and archived records are excluded. A fileless register description is labelled separately and has no download or external generation.
2. Once a minute the scheduler dispatches up to four due jobs using short-lived random tickets. Workers claim one ticket once. Only the service role may claim or finish. The request cannot specify a Storage path. The database resolves the version and the worker checks path, size and SHA-256 before extraction. Do not log tickets or document contents.
3. Digital and mixed PDF, TXT, CSV and the main story in DOCX are read up to 1 MiB. DOCX expansion is bounded to 2 MiB for the story. PDFs are limited to 50 pages and 1 MiB of extracted text. Each passage stays within one page. The worker renders up to three pages without text for English OCR. If a page still has no text, including a blank separator, the job fails. A page with only a text header may still omit scanned content. Check the original. The worker records the physical PDF page (starting at one) with each excerpt. Printed labels may differ. Older excerpts without metadata show the ordinal alone until refreshed. English GTE-small produces 384-dimensional vectors from overlapping excerpts of up to 900 characters. At most 512 excerpts are accepted. Each invocation rereads the source and embeds two passages. A 37-passage file takes 19 successful invocations. A larger batch exhausted hosted CPU during testing. The temporary faster verification schedule has been restored to one minute.
4. Worker leases expire after three minutes. Stale completion cannot publish after a change. A batch may be attempted three times. Permanent errors stop immediately. Incomplete chunks are excluded from search until the final batch commits. Existing rows can remain in a failed generation until refresh or removal.
5. Queries require a signed-in owner or solicitor, current active membership, an accessible matter and accessible documents. The service role is reserved for the worker. `ai_match` ranks up to 48 vector candidates with lexical evidence and returns up to eight excerpts, favouring distinct documents. The application checks current document links and versions again. Coverage shows ready, pending, failed and total non-archived records. Ineligible records may appear only in the total.
6. The web branch lists explicit event starts and invoice due dates in chronological order when at least two statements include a year. It links back to excerpts and does not write to the matter chronology. Same-day deadlines appear before timed events for display only. The UI highlights explicit differences and agreements in start times by event and date, and invoice totals, issue dates and due dates by reference. Bare dollar amounts stay separate from AUD. Comparisons include quotations and source links. A possible conflict suppresses generation. Similar events or reused invoice numbers can be unrelated. The checks cannot determine which account is correct, and they miss paraphrases and facts outside retrieved passages.

## Deployment and recovery

- On an isolated new project apply the published migrations in sequence. Confirm the required extensions, the `ai_vector_cosine` index and the `legalos-matter-index` schedule. The portable PostgreSQL test cluster uses an exact numeric fallback without pgvector.
- Deploy `supabase/functions/matter-index` with its deno.json import map, JWT checks enabled and Supabase-managed runtime credentials. Configure the single private dispatch row with that project's HTTPS function endpoint and legacy anonymous gateway JWT. Never place a service key in this row. The scheduler sends the anonymous JWT plus the single-use job ticket.
- Opt in only an approved synthetic firm in `private.ai_firms`. To backfill or retry one record, run `select private.ai_refresh($1::uuid)` with a bound document ID as the database administrator. This invalidates old derived data immediately. Removing the firm enrolment cascades to derived jobs and chunks. Pausing the cron job alone does not remove data.
- For the branch web server set `LEGALOS_AI_TEST_FIRM` to the synthetic firm UUID and `LEGALOS_HOSTED_INDEX=1`. Leave `LEGALOS_LOCAL_AI_TOKEN` unset. Set the Supabase URL and publishable key through the existing server configuration. No Lovable key is needed for retrieval. With no hosted hits the application attempts bounded on-demand search. An index error fails closed. Local mode remains available for OCR and scanned PDFs as described in [the local guide](MATTER-AI-LOCAL.md).
- Monitor only counts and failure categories. A failed job with a pending offset should be investigated before refresh. Use the following aggregate query in a privileged database session.

```sql
select j.state, j.failure, count(distinct j.document_id) as documents, count(c.ordinal) as chunks
from private.ai_jobs j left join private.ai_chunks c using (document_id)
group by j.state, j.failure;
```

## Verification record

The uploaded DOCX was linked to its existing same-client matter with permission. Its 37 indexed passages reference the current immutable version. A rollback-only authenticated database test returned eight matching excerpts for a stored-vector query, rejected a mismatched firm and showed one ready record. No extracted file text was needed in the test report.

Two separate synthetic register descriptions were indexed. Editing the attendance record removed the 09:30 passage immediately, then indexed 09:45. Comparing the retrieved evidence flagged 09:00 versus 09:45. A semantic probe for car theft in Western Australia matched the witness account's stolen automobile with lexical score zero. Archiving the probe removed its own vectors before the test query.

The hosted worker and authenticated database retrieval were exercised separately. The deployed web UI and a real browser session through the hosted query endpoint were not verified. This earlier check covered the DOCX and register path. See the OCR checks below.

## Version 5 checks

A generated digital PDF was read in Deno. Tests cover extraction across two pages, rejection of an additional blank page, Unicode boundaries and the excerpt limit. The deployed worker files matched the source and the scheduler rebuilt the synthetic attendance description on its first attempt. This exercises the worker and embeddings. Verify the PDF-specific path separately using a small text PDF in the opted-in synthetic matter. Check its current version, ready state and excerpt count, then compare a unique phrase against the original. Use a blank-page fixture to check that no partial result publishes.

## Version 6 checks and review behaviour

Worker v6 preserves page identity across batch offsets. The database accepts page numbers from 1 to 50 for PDF versions. It discards page labels for register descriptions and other files. Search sends the physical page to the citation view and model context.

The web branch computes a SHA-256 digest over the requesting user, firm, matter, question, provider selection and ordered passages including revision identities. Generation reruns authorised retrieval and compares the digest before inference. A changed result requires another search. This check does not grant access or prove that a human read a passage. The matter component clears results when changing matter or firm.

A rollback-only hosted database test returned the expected version and page 3 under the authenticated role. The worker separately processed a generated PDF in Deno with simulated services and rejected a wrong digest. A hosted register refresh left four ready records and 43 passages. No hosted PDF was available for a complete Storage test.


## Hosted OCR and classification

The worker loads PDFium 3.0.1, tesseract-wasm 0.11.0 and the English best integer model from @tesseract.js-data/eng 1.0.0. Only fixed asset requests go to jsDelivr. The worker verifies pinned SHA-256 digests before using the binaries. Document bytes, page images and recognised text stay inside Supabase during OCR. An unavailable or mismatched asset stops extraction. Vendor assets and review processing terms before any client deployment.

Pages with no digital text are rendered in document order at up to two million pixels and a longest side of 2,000 pixels. Each invocation rereads and reprocesses the file. Dense pages may exceed runtime limits even within the caps. Standalone image OCR remains local. Partial digital layers, handwriting, rotated scans and complex layouts need manual review. Retrieving OCR excerpts or detecting incomplete on-demand OCR disables generation. Existing failed uploads require a refresh after deployment.

Private generated columns classify the opening excerpt by explicit heading and extract a labelled reference. Later hits inherit those suggestions with the original page and OCR indicator. Fileless descriptions receive no document classification. The branch also extracts explicit dates, court mentions and identifiers from each matched file excerpt and quotes the source. These suggestions never overwrite the filed category or create a deadline. Differences in fully dated event times and invoice details can now be flagged inside one file. Repeated mentions in one file cannot confirm an account independently.

The temporary JWT-verified v8 Storage probe ran after the synthetic attendance job completed. It uploaded a fixed two-page synthetic PDF to a unique private path, downloaded and checksum-verified it, extracted the digital time 09:00, read TEST-420 and 09:45 from the scan and embedded the OCR text. The probe returned success and left zero matching Storage objects. Normal v9 matches all six repository files. A separate rollback-only authenticated database test returned a page 2 OCR hit with page 1 witness statement metadata. This did not exercise the browser upload flow or persist a PDF in Document Centre.

For a local real-engine smoke test use a two-page mixed PDF with 09:00 on the digital first page and TEST-420 and 09:45 on an English image-only second page. From the repository root run the following command with the synthetic fixture in the working directory.

```sh
deno run --config supabase/functions/matter-index/deno.json --no-lock --node-modules-dir=none --allow-read=LegalOS-OCR-check.pdf --allow-net=cdn.jsdelivr.net scripts/matter-ai/check-pdf-ocr.ts LegalOS-OCR-check.pdf
```

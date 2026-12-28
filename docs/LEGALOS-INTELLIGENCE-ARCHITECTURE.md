# LegalOS Intelligence — Technical Architecture

**Status:** Historical design record for the initial matter-first foundation; implementation has since advanced.
**Decision:** Provider-flexible; firm-wide knowledge target; matter-scoped first release  
**Current implementation and operational limits:** see [current architecture](ARCHITECTURE.md#6-ai-architecture--partially-implemented-synthetic-first), [hosted Matter AI operations](MATTER-AI-HOSTED.md) and [development handover](DEVELOPMENT-HANDOVER.md).
**Initial implementation branch:** `ai/matter-intelligence-foundation`

> **Version note:** Sections below preserve the original design decisions and early implementation notes. They are not a current deployment checklist. In particular, the original on-demand file/page limits and the statement that hosted indexing, OCR or provider paths are not wired may have been superseded. The current hosted index is synthetic-firm-only; provider calls and production confidentiality approval remain separate release gates. Do not use real client documents based on this historical document.

## 1. Product decisions

- **Provider strategy: flexible.** LegalOS owns the orchestration, task contracts, access policy, retrieval and provenance model. Provider SDKs are adapters behind a server-only interface. No provider is the source of truth for firm data.
- **Knowledge scope: firm-wide.** The target knowledge layer includes matter documents, firm-approved precedents, templates and internal knowledge. Retrieval must distinguish matter scope from firm-library scope and enforce ethical walls and role permissions at source level.
- **First build: matter.** The first user workflow is matter Q&A over authorised, indexed documents. The same contracts are designed to support summaries, chronologies and drafting later.

## 2. System boundaries

```text
Matter workspace / LegalOS Intelligence UI
                |
                v
Authenticated server function
                |
                v
AI orchestration (task validation, limits, policy)
                |
       +--------+---------+
       |                  |
       v                  v
Access/context        Provider adapter
assembly              (OpenAI / Anthropic /
       |                approved gateway / future)
       v                  |
Matter retrieval          |
(keyword + semantic)      |
       |                  |
       +--------+---------+
                |
                v
Source-grounded response + citations + audit
```

The browser must never receive provider secrets or call a provider directly. The browser supplies a task and matter identifier, not a trusted list of documents or permissions. The server resolves the user's active firm membership and matter access before retrieving any text.

## 3. Canonical data and document knowledge

The existing Document Centre remains authoritative for original bytes, immutable document versions, matter links, access rules and audit history. AI extraction, chunks, embeddings, summaries and indexes are derived data only.

Planned processing lifecycle:

1. Verify upload finalisation and source document/version identity.
2. Quarantine until malware/type validation is complete.
3. Extract text from supported native PDFs and Word documents.
4. OCR scanned/image-only pages using an approved processor.
5. Preserve document ID, immutable version ID, page, heading and extraction provenance.
6. Chunk text with stable chunk identifiers; retain source locators and content hashes.
7. Index lexical and semantic representations.
8. Retrieve only after current firm/matter/ethical-wall access checks.
9. Recheck source access before returning citations or document links.
10. Re-index new immutable versions and invalidate derived content when access is revoked or a source is deleted.

No real client documents should enter an AI provider or indexing pipeline until data residency, confidentiality, retention, subprocessors, training, deletion, malware and operational controls are approved. The connected Supabase project has been reported in `ap-northeast-1`, which is not an Australian region.

## 4. Retrieval and source-grounding

The first release is matter-scoped. A request is resolved to a trusted server context, then retrieval is constrained to that exact firm and matter and the set of document IDs authorised for the requesting user. The retrieval adapter must not accept a browser-supplied allow-list.

Every passage carries a source reference containing the document ID, immutable version ID, chunk ID, document name and page/heading locator. Provider citations must refer to source IDs actually supplied to that provider. Unknown citation IDs are rejected rather than rendered as valid citations.

Absence from retrieved passages is not proof that a document or fact does not exist. Answers must distinguish recorded facts, inferences and unknowns.

## 5. Provider abstraction

A provider adapter implements one typed generation contract. Provider-specific request/response formats, model names, retries and token accounting stay inside the adapter. The orchestrator selects a configured adapter on the server. Firm configuration may later select provider/model per task, subject to centrally enforced policy and usage limits.

Initial provider candidates may include OpenAI and Anthropic, but neither is wired by this first foundation commit. No API key, provider account, paid service or production setting is created by repository work.

## 6. Human control and audit

Initial matter Q&A is read-only. It cannot create tasks, change matter records, send correspondence, file documents or take financial actions. Later tool use must have typed permissions, a clear preview and explicit human confirmation for consequential actions.

Audit records should capture actor, firm, matter, task, provider/model, request/result identifiers, source document/version IDs, timing, token usage, outcome and policy decision. Do not place full prompts or privileged document text in ordinary application logs. Retention and redaction must be configurable.

## 7. Initial vertical slice and acceptance criteria

1. A user opens a matter and asks a question about its documents.
2. The server authenticates the user and resolves firm membership and matter ethical-wall access.
3. The document index retrieves passages from only currently authorised matter documents.
4. The provider receives minimised matter passages and a prompt that treats source text as untrusted evidence.
5. The answer returns citations with exact document/version/page provenance.
6. Unsupported answers clearly state that the available sources do not establish the answer.
7. Restricted, deleted, stale or cross-matter sources cannot be retrieved or cited.
8. The workflow is auditable, cancellable, rate-limited and evaluated on synthetic/redacted data.

The first code foundation adds provider-neutral request, source, adapter and orchestration contracts plus tests for access ordering, matter isolation, citation validation and no-source behaviour. The follow-on development branch adds the on-demand path described below.

## 8. Delivery sequence

- **Foundation (started):** typed task and provider contracts, matter-scope orchestration, source validation and prompt safety.
- **Access/retrieval:** implement a server-side authorised context resolver and retrieval adapter against a new derived-content index, with RLS and ethical-wall tests.
- **Ingestion:** secure extraction/OCR, quarantine, chunking, version lifecycle and indexing.
- **Provider:** implement one approved adapter after provider/data-processing review; keep the second adapter independent.
- **Matter UI:** matter chat, source drawer, citations, empty/error states and request history.
- **Firm knowledge:** separate approved firm-library scope, firm precedent controls, templates and access-aware search.
- **Drafting/research:** editable document outputs, legal authority integrations and citation verification.

## 9. Working path for a synthetic test firm

The Matter AI tab in ClientMatterWorkspace calls a strict TanStack POST under the existing firm session. The server accepts a firm, matter, question and generation choice. It selects the matter record separately from the document evidence using the caller's JWT. Matter metadata stays outside the model. The existing Document Centre owns original bytes and version downloads. No service key, browser-supplied passages, persistent extracted text, embedding service or new storage bucket is involved.

The server reads up to 12 recently updated non-archived current versions within the requested firm and matter. It checks the file path, size and SHA-256 before parsing. Limits are 1 MiB per file, 3 MiB per request and 30 seconds of cooperative cancellation. TXT and CSV use UTF-8 line numbers, DOCX uses main story paragraph positions, and digital PDF uses physical page numbers up to 50 pages. Unsupported or unreadable inputs can reduce coverage. Search ranks up to eight overlapping excerpts by distinct matching keywords. Ordinary edits, archival, deletion and access changes affect the next request without a reindex. Already displayed excerpts remain visible until the view is cleared. Citations open the exact version through the audited download flow.

The access RPC checks active owner/solicitor membership, ethical walls and current version links under locks before Storage reads, again for selected versions before model dispatch and again before returning results. Each transaction ends before subsequent network I/O. A revocation cannot recall bytes already sent. Access receipts record the caller, scope, phase, versions and time. They attest to an authorised check only. They do not establish provider delivery or success. An authenticated caller can invoke the RPC directly. Chat and drafting enforce distributed request limits. Add trusted dispatch telemetry and audit retention before wider use.

Search does not call an AI provider. A separate Generate answer action reruns retrieval and can send changed excerpts. The adapter replaces document names with source labels and transmits the question, instructions, passage content and locators. Excerpts may still contain names and confidential data. No matches suppress generation. JSON format, nonempty citation lists and membership of cited IDs are checked. These checks cannot prove the answer is faithful. Review the original sources. PDF hidden text, Word revision markup and hostile prompts remain risks. Run parsers in isolated workers with malware screening and hard resource limits before handling untrusted uploads.

### Validation and rollout

1. Use an isolated synthetic project. Replay the migration chain through 20261222120000, then regenerate Supabase types and replace the temporary narrow RPC extension. Never bypass a missing receipt function.
2. Set LEGALOS_AI_TEST_FIRM to that test firm's UUID in server environment settings. Leave LEGALOS_AI_APPROVED_MODEL unset for search only. Use a synthetic matter and upload a text file containing “Interview at 9 am on 12 May”. Search for “interview” and verify the cited download. Replace the file and repeat. Restrict the matter, revoke the test solicitor and verify a new search fails.
3. For synthetic generation only, choose a JSON-capable model in Lovable workspace Connectors → AI Gateway. Confirm the project-managed LOVABLE_API_KEY exists in the server runtime and set LEGALOS_AI_APPROVED_MODEL to the reviewed model ID. Keep both outside VITE variables. Verify a supported answer, conflicting accounts, no-match behaviour, gateway error handling and audit events. Unset the approved model to disable generation. Unset the test firm to disable retrieval.
4. Before client use, obtain documented approval of every processing location, retention period, deletion process, training exclusion and subprocessor. The connected Tokyo database and private Storage bucket provide no Australian residency assurance. Verify backup replicas and restores, application runtime, monitoring and log exports separately. Require a reviewed Australian deployment and migration plan if Australian residency is mandatory. OCR, embeddings and third-party research integrations remain disconnected and need their own reviews.

[Lovable AI](https://docs.lovable.dev/integrations/ai) documents project-managed keys and provider-specific retention. [Workspace privacy settings](https://docs.lovable.dev/features/privacy-and-security-settings) describe extended retention of prompts and outputs for up to 30 days for some models. Neither the actual workspace policy, gateway logging, model training exclusions nor Australian processing was verified. A backend region setting alone cannot establish any of them.

## 10. Local semantic and OCR extension

The hosted synthetic schema now includes the access RPC and generated types. Section 9 describes the original keyword path. [Local verification](MATTER-AI-LOCAL.md) describes the optional loopback OCR, embedding index and extractive QA adapter. Local inference uses the read phase for its pre-answer check. The gateway phase is reserved for external dispatch. No external model is called in local mode.

## 11. Hosted background processing

[Hosted operations](MATTER-AI-HOSTED.md) supersedes the earlier deployment status. The synthetic firm now has a private, version-aware queue, JWT-verified Edge Function, GTE-small embeddings and a pgvector HNSW index. The web branch supports opt-in hosted retrieval. Its source comparison rules operate on retrieved passages and leave discrepancies for human review.

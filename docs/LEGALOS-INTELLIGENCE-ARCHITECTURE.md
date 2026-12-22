# LegalOS Intelligence — Technical Architecture

**Status:** Initial implementation contract  
**Decision:** Provider-flexible; firm-wide knowledge target; matter-scoped first release  
**Initial implementation branch:** `ai/matter-intelligence-foundation`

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

The first code foundation adds provider-neutral request, source, adapter and orchestration contracts plus tests for access ordering, matter isolation, citation validation and no-source behaviour. It does not yet include a concrete provider adapter, document extraction/indexing, database schema, UI or live provider calls.

## 8. Delivery sequence

- **Foundation (started):** typed task and provider contracts, matter-scope orchestration, source validation and prompt safety.
- **Access/retrieval:** implement a server-side authorised context resolver and retrieval adapter against a new derived-content index, with RLS and ethical-wall tests.
- **Ingestion:** secure extraction/OCR, quarantine, chunking, version lifecycle and indexing.
- **Provider:** implement one approved adapter after provider/data-processing review; keep the second adapter independent.
- **Matter UI:** matter chat, source drawer, citations, empty/error states and request history.
- **Firm knowledge:** separate approved firm-library scope, firm precedent controls, templates and access-aware search.
- **Drafting/research:** editable document outputs, legal authority integrations and citation verification.

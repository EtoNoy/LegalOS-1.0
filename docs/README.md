# LegalOS documentation index

This directory contains the product and engineering documentation used to build LegalOS.

## Start here

0. [Continue LegalOS](../CONTINUE-LEGALOS.md) — mandatory fresh-session playbook. If the user says "Continue with LegalOS", follow this file to inspect, develop, verify and update the handover.

1. [Development handover](DEVELOPMENT-HANDOVER.md) — current verified repository, CI and Supabase state; read first when continuing work.
2. [Product blueprint](PRODUCT-BLUEPRINT.md) — product structure, small-firm requirements, workflows and clarity-first principles.
3. [Development roadmap](DEVELOPMENT-ROADMAP.md) — delivery sequence, usability priorities and acceptance gates.
4. [Architecture](ARCHITECTURE.md) — current stack, service boundaries, security model and planned architecture.
5. [Master vision](vision/LEGALOS-MASTER-VISION.md) — stable long-term product ambition; reference only.

- [Intelligent Awareness Engine](INTELLIGENT-AWARENESS-ENGINE.md) — requirement lifecycle, temporal awareness, court preparation intelligence and the implementation architecture.
- [Visual design system](DESIGN-SYSTEM.md) — visual direction, theme tokens, typography, layout and interaction principles.
- [Product usability review](PRODUCT-USABILITY-REVIEW.md) — source-level findings and next validation tasks for the clarity-first small-firm experience.
- [Small-firm usability test](SMALL-FIRM-USABILITY-TEST.md) — practical test script for validating everyday workflows with 1–3 lawyer firms.

## Architecture decisions

- [ADR-001: Supabase and enterprise document storage](architecture/ADR-001-supabase-and-enterprise-document-storage.md).
- [ADR-002: Document quarantine and server-side verification](architecture/ADR-002-document-quarantine-and-server-verification.md) — proposed fail-closed upload lifecycle and security acceptance criteria.

## Existing subsystem design documents

The repository root also contains detailed subsystem documents. Read and update the relevant existing document rather than creating duplicate design specifications:

- `DOCUMENT-CENTRE-DESIGN.md`
- `DOCUMENT-STORAGE-IMPLEMENTATION.md`
- `SETTINGS-DESIGN.md`
- `CRM-DESIGN.md`
- `BACKEND-REQUESTS.md`
- `SECURITY-REVIEW.md`
- `DEVELOPMENT-STATUS.md` (historical development record; the current handover above is the operational snapshot).

## Agent instructions

- [`AGENTS.md`](../AGENTS.md) is the shared source of truth for coding-agent rules.
- [`CLAUDE.md`](../CLAUDE.md) imports those rules for Claude Code.

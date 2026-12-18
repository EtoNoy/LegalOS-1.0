# Claude Code instructions

This repository uses one shared set of coding-agent instructions.

@AGENTS.md

## Mandatory fresh-session continuation

When the user says "Continue with LegalOS", "continue" or "C", follow [CONTINUE-LEGALOS.md](CONTINUE-LEGALOS.md) from beginning to end. This playbook is the mandatory procedure for inspecting the current repository, choosing and implementing the next justified task, verifying it, committing to `main`, and updating the handover.

Before substantial work, also read:
- `docs/DEVELOPMENT-HANDOVER.md` for the latest verified project and backend state.
- `docs/ARCHITECTURE.md` for actual system boundaries.
- `docs/PRODUCT-BLUEPRINT.md` and `docs/DEVELOPMENT-ROADMAP.md` for product intent and priorities.
- `docs/vision/LEGALOS-MASTER-VISION.md` for long-term direction (reference only; do not edit during ordinary development).

Do not assume that an item in the roadmap or handover is still current without checking the repository, latest CI and live Supabase state. Follow all migration, tenant-isolation, ethical-wall, testing, direct-main and spending restrictions in `AGENTS.md`.

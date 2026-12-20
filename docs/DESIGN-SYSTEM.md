# LegalOS visual design system

**Status:** Initial implementation direction  
**Last updated:** 20 December 2026  
**Scope:** Shared application shell, workspace page headings, record/status primitives and primary modules  
**Product context:** Australian small firms with 1–3 practising lawyers

> This document records the visual system being implemented, not a completed usability or accessibility audit. Validate the rendered interface in authenticated desktop, tablet and mobile sessions before declaring the design validated.

## 1. Design intent

LegalOS should feel like a considered professional workspace: calm, confident, legible and quietly distinctive. It should not resemble a generic corporate dashboard, a law-firm website or a decorative analytics product.

The visual identity combines:
- Warm, paper-like neutral surfaces.
- A restrained Forest green brand accent.
- Editorial serif headings for hierarchy and character.
- A highly legible sans-serif for controls and everyday reading.
- Monospaced numerals where dates, references, counts and money benefit from alignment.
- Fine borders, restrained elevation and generous but efficient spacing.

The interface must remain a tool for completing legal work. Visual polish must never obscure a deadline, status, record relationship, permission boundary or next action.

## 2. Core principles

1. **Priority is visible before decoration.** The most consequential work receives the strongest visual emphasis.
2. **Use colour semantically.** Forest is the default brand/action accent; red is reserved for destructive or urgent states; amber is for warnings; green success is not a generic decoration.
3. **Use surfaces to establish grouping.** Cards are appropriate for independent work areas, but do not wrap every line of information in a card.
4. **Readability beats density.** Supporting information should generally be at least 11–12px on desktop and remain comfortably readable on mobile. Compact mode may reduce spacing, not remove meaning.
5. **Keep context visible.** Matter, client, date, assignee and status context should stay close to the action they explain.
6. **Motion is restrained and optional.** Short transitions may clarify hover/focus; reduced-motion preferences must be respected.
7. **Dark mode is designed, not inverted.** Both themes need deliberate surface, border, text and semantic-state values.

## 3. Colour system

The default palette uses warm neutral surfaces and Forest as the primary accent. Existing users who explicitly selected Terracotta retain that choice. Slate and Ocean remain available through personal appearance settings.

| Token | Purpose |
|---|---|
| `--background` | Main workspace background |
| `--card` | Raised content surface |
| `--sidebar` | Navigation surface |
| `--foreground` | Main text |
| `--muted-foreground` | Secondary text; check contrast for every use |
| `--primary` | User-selected accent; Forest is the default |
| `--accent` | Subtle selected/active surface |
| `--border` | Dividers and control boundaries |
| `--success` | Positive/completed state |
| `--warning` | Caution or needs-review state |
| `--destructive` | Overdue, dangerous or destructive state |

Use theme tokens directly. Do not wrap OKLCH variables in legacy `hsl(var(--token))` expressions. For translucent surfaces, use `color-mix()` against the native token.

## 4. Typography

- Display/page headings: Libre Caslon Display.
- Body, navigation, labels and controls: DM Sans.
- Dates, IDs, counts and financial figures: IBM Plex Mono where tabular alignment improves scanning.
- Eyebrows are uppercase and letter-spaced sparingly; do not use them as a substitute for meaningful headings.
- Avoid essential content below 11px. Dense metadata may be smaller only when it is supplementary and remains legible at the rendered size.
- Use consistent heading hierarchy: one page title, section headings, then record/item titles.

## 5. Layout and surfaces

- Keep the shared sidebar visually quieter than the active workspace.
- Give the active navigation item a clear selected surface and accent marker; do not rely on colour alone.
- The utility header should provide stable global search and quick actions without competing with the page title.
- Use consistent page gutters, heading/action alignment and section spacing.
- Use a subtle border and restrained shadow for raised work surfaces. Avoid heavy drop shadows, gradients and glass effects.
- Keep tables aligned and scannable; row hover and keyboard focus must be visible.
- Responsive layouts should reflow before content becomes cramped. Avoid horizontal scrolling for primary navigation or core dashboard actions.

## 6. Today dashboard

Today is the operational command centre. It should answer, in order:
1. What needs attention?
2. What is scheduled?
3. What work should move forward?
4. What is the broader state of the practice?

Current layout:
- Daily greeting and high-priority attention links.
- Compact practice metrics.
- Main column: upcoming dates/deadlines, task queue and enquiries.
- Supporting column: matters without a next action, scheduling gaps, firm snapshot and unresolved past dates.

Keep the exact counts and query failure states already implemented. Never style a failed query to look like a clean zero. Preserve billing access checks and per-currency aggregation. Do not introduce client names or matter information into a surface that lacks the existing access checks.

## 7. Interaction and accessibility

- Every interactive card or row needs a visible hover state and keyboard focus state.
- Status must be expressed with text as well as colour.
- Respect `prefers-reduced-motion`.
- Aim for WCAG 2.2 AA contrast: 4.5:1 for normal text and 3:1 for large text and meaningful UI boundaries. Verify actual computed colours in both themes; source token names alone do not prove contrast.
- Touch targets should be comfortable on mobile. Do not rely on tiny icon-only actions without an accessible name.
- Loading, empty, unavailable and error states must be distinct and explain what the user can do next.

## 8. Current implementation and remaining validation

Implemented in the initial visual pass:
- Forest is the default accent for new/default preferences.
- Explicit existing Terracotta preference is preserved in light and dark themes.
- Shared shell navigation, search and page heading spacing have been refined.
- Today dashboard surfaces, hierarchy, typography, semantic warning states and reduced-motion handling have been refined.
- Dashboard styles use native OKLCH tokens rather than invalid legacy HSL wrappers.

Still required:
- Inspect the actual authenticated UI at desktop, tablet and mobile sizes.
- Check computed contrast in both themes and with every accent choice.
- Validate compact density and high-contrast preference interactions.
- Continue page-specific visual refinement across Matters, Clients & enquiries, Calendar, Tasks, Documents and Billing, then review every module in the rendered app.
- Run the small-firm usability script with a lawyer using synthetic data and record observed issues.

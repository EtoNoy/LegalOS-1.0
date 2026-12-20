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
- A contemporary sans-serif hierarchy for page titles, navigation and everyday reading.
- Tabular numerals for counts, dates and money; monospace is reserved for references and identifiers.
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

- Page titles: DM Sans, 27–32px, semibold, tightly tracked.
- Section headings: DM Sans, approximately 15–17px.
- Body and table content: 13–14px where space permits; supporting metadata 11–12px.
- Use tabular numerals for dates, counts and financial values. IBM Plex Mono is reserved for references and identifiers.
- Eyebrows are restrained supporting labels, not a substitute for meaningful headings.
- Avoid essential content below 11px. Use one clear page title, then section headings and record/item titles.

## 5. Layout and surfaces

- Keep the shared sidebar visually quieter than the active workspace.
- Give the active navigation item a clear selected surface and accent marker; do not rely on colour alone.
- The utility header should provide stable global search and quick actions without competing with the page title. Search results should read like a compact navigation palette: clear record names, type/context, bounded height with scrolling, keyboard focus and a mobile-safe position.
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
- Status must be expressed with text as well as colour. A conflict check that has not started or is not clear is not a successful state; reserve destructive styling for a flagged, found or identified potential conflict.
- Respect `prefers-reduced-motion`.
- Aim for WCAG 2.2 AA contrast: 4.5:1 for normal text and 3:1 for large text and meaningful UI boundaries. Verify actual computed colours in both themes; source token names alone do not prove contrast.
- Touch targets should be comfortable on mobile. Do not rely on tiny icon-only actions without an accessible name.
- Loading, empty, unavailable and error states must be distinct and explain what the user can do next.

## 8. Current implementation and remaining validation

Implemented in the initial visual pass:
- Forest is the default accent for new/default preferences.
- Explicit existing Terracotta preference is preserved in light and dark themes.
- Shared shell navigation, search and page heading spacing have been refined.
- The focused matter summary now uses a clear record-title hierarchy, semantic matter status, and a compact metadata grid; duplicated court/bail/legal-aid fields are kept in the case snapshot rather than repeated in the summary.
- The Document Centre's default register, filters, folder navigation, readiness banner and pagination now use more legible type and controls. Compact density remains denser without shrinking document names and metadata to unreadable sizes.
- Billing uses the destructive semantic treatment for overdue balances, more legible invoice/payment tables and responsive multi-currency totals that can wrap without clipping.
- Today dashboard surfaces, hierarchy, typography, semantic warning states and reduced-motion handling have been refined.
- Dashboard styles use native OKLCH tokens rather than invalid legacy HSL wrappers.

Still required:
- Inspect the actual authenticated UI at desktop, tablet and mobile sizes.
- Check computed contrast in both themes and with every accent choice.
- Validate compact density and high-contrast preference interactions.
- Continue page-specific visual refinement across Matters, Clients & enquiries, Calendar, Tasks, Documents and Billing, then review every module in the rendered app.
- Run the small-firm usability script with a lawyer using synthetic data and record observed issues.


## 9. Practice-management benchmark research

The design direction was cross-checked against current official product guidance from established legal practice-management products. These are workflow references, not visual templates to copy.

### What the products emphasise

- **Clio Today:** its current Today experience groups work into *Top priority* and *Upcoming*. Top priority includes overdue and due-today tasks, high-priority work coming due soon, near-term calendar events and automation items waiting for a person's input. Each item keeps its due status and matter context visible. This reinforces the need for LegalOS Today to answer "what needs action now?" before presenting general firm metrics.
- **Clio task management:** tasks should have a named owner and due date, appear in the matter context and calendar, and make overdue work visible. Clio also documents task privacy by creator, assignee and administrators. LegalOS should keep ownership, due date, matter relationship and permission-aware visibility close to the task.
- **Smokeball dashboard:** its Daily Digest brings together calendar events, firm tasks and phone messages; it also highlights recently viewed matters, recent activity and an activity timeline. This supports a dashboard that helps a lawyer resume work, not merely inspect counts.
- **Clio matter workspace:** the matter dashboard brings core matter details, status, key dates, responsible lawyer, contacts, conflict checks and financial context together, with related work organised into matter-specific areas. LegalOS should make the matter the reliable home for its documents, tasks, dates, correspondence and billing history.

### Resulting LegalOS design recommendations

1. Keep the Today page priority-led. Show genuinely urgent tasks and unresolved dates/enquiries before general metrics; distinguish overdue, due today and upcoming rather than relying on a single count. The current implementation now gives overdue and due-today tasks a dedicated top-level action card. Due-today counts use the selected schedule timezone and a timezone-specific query-cache key, so a server or another user's cache cannot shift the day boundary. Task buckets are non-overlapping: overdue is before the current instant, due today is still upcoming within the local day, and the next-seven-days group begins at the next local midnight.
2. Every task preview should make the title, due date, responsible person and linked matter easy to scan. A task without a due date or owner should be visibly identified, not silently blended into the queue.
3. Provide a small "pick up where I left off" area for recently viewed matters or recent activity once there is a reliable, permission-filtered source for it.
4. Keep dashboard cards as entry points into the underlying record. Do not turn Today into a second, partially editable copy of the matter, task or calendar systems.
5. Use compact but legible data presentation: clear headings, stable columns, semantic status labels, visible filters and predictable record navigation.

### Sources

- Clio, [Navigate Today Page](https://help.clio.com/hc/en-us/articles/57690406623643-Navigate-Today-Page) (updated October 2026).
- Clio, [Legal task management](https://www.clio.com/features/task-management/).
- Smokeball Australia, [Introducing the All-New Smokeball Dashboard](https://www.smokeball.com.au/blog/introducing-the-all-new-smokeball-dashboard).
- Clio, [Get Started With Matters](https://help.clio.com/hc/en-au/articles/9285920226075-Get-Started-With-Matters).

## Today daily-briefing refinement — 20 December 2026

The Today page uses a clearer briefing hierarchy: the greeting and actionable priority links form one restrained, accent-led surface; practice metrics have stronger numeric hierarchy and a semantic top rule; and the schedule's no-data state is compact and aligned with its explanation rather than occupying a large empty block. Supporting panels retain their existing information and navigation. At tablet widths the supporting column moves below the main work queue, while mobile stacks priority actions and panels. Reduced-motion preferences remain respected.

This is a source-level design refinement. The current authenticated Lovable preview screenshot informed the work, but no connected browser visual comparison, computed-colour contrast audit or lawyer usability test has yet been completed.


## 10. 2027 visual refresh — current direction

This section supersedes the initial editorial-serif direction above. The first visual pass established warm neutrals, Forest and the shared shell; the current refinement deliberately moves LegalOS toward a more contemporary productivity-software aesthetic.

- The page-title and section-heading system is now sans-serif rather than editorial serif. This creates a tighter, more consistent hierarchy across Today and the operational modules.
- The default light canvas is `#F5F6F3`; the dark canvas is `#101311`. The dark workspace uses `#191E1B` content surfaces and `#131815` navigation, with a restrained Forest accent.
- The expanded sidebar is 236px, the desktop utility bar is sticky at 60px, and content uses a centred responsive width.
- Today panels and metric tiles now use fine borders and minimal shadows. The previous decorative metric top rules and hover-lift effects are removed; emphasis comes from typography, grouping and semantic status.
- The existing Forest, Slate, Ocean and Terracotta accent preferences remain supported. User theme, density, high-contrast and reduced-motion preferences must continue to work.
- The palette's secondary text was checked at source-value level: `#69736A` on `#F5F6F3` is approximately 4.54:1; `#A0AAA1` on `#101311` is approximately 7.80:1. These calculations do not constitute a rendered contrast audit for every component, state or accent.

The implementation is in the final section of `src/styles.css`, with source-level regression assertions in `src/components/legalos/primitives.test.tsx`. Shared buttons, text inputs, text areas and select triggers now use consistent compact sizing, flat surfaces, restrained radii and visible focus rings. The stylesheet still contains accumulated historical overrides; consolidate them only after the current visual direction has been reviewed in the authenticated preview. Browser screenshot comparison and small-firm usability testing remain outstanding.

## 11. Today page composition refinement

The first visual pass changed shared styling but retained the original dashboard composition. That was not a sufficiently visible redesign. The current Today page therefore has a more deliberate information hierarchy:

- A two-part **daily briefing** replaces the generic welcome card. The left side carries the greeting and firm/date context; the right side presents three numbered operational checks.
- The priority checks are quiet, full-width rows with fine separators rather than three small nested cards. Warning states remain semantic and are not communicated by colour alone.
- The five overview metrics form one continuous, divided metric rail. This reduces the repeated-card effect while preserving clear links and responsive wrapping.
- The main schedule and task queues receive more visual weight than secondary matter-health and firm-snapshot information.
- At tablet and mobile widths, the briefing stacks, the metric rail becomes a two- or three-column grid, and the content columns collapse without hiding actions or data.

This is a structural page redesign, not just a palette or radius adjustment. The visual implementation lives in the Today section of src/components/legalos/firm-overview.tsx and the final Today composition rules in src/styles.css. It still requires review in the actual Lovable preview at desktop, tablet and mobile sizes.

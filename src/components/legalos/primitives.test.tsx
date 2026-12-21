import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PageHeading, Status } from './primitives';

afterEach(cleanup);

const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
const matterWorkspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/client-matter-workspace.tsx'), 'utf8');

describe('shared workspace visual primitives', () => {
  it('renders a clear page eyebrow, title, supporting context and actions', () => {
    render(
      <PageHeading eyebrow="MATTER MANAGEMENT" title="Matters" subtitle="Frontline Lawyers">
        <button type="button">Create matter</button>
      </PageHeading>,
    );

    expect(screen.getByText('MATTER MANAGEMENT')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Matters' })).toBeInTheDocument();
    expect(screen.getByText('Frontline Lawyers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create matter' })).toBeInTheDocument();
  });

  it.each([
    ['Overdue', 'status-danger'],
    ['Rejected', 'status-danger'],
    ['Awaiting client', 'status-warning'],
    ['Pending review', 'status-warning'],
    ['In progress', 'status-progress'],
    ['Paid', 'status-progress'],
    ['Archived', 'status-neutral'],
    ['Inactive', 'status-neutral'],
    ['Unpaid', 'status-neutral'],
    ['Conflict check not started', 'status-warning'],
    ['Conflict check passed', 'status-progress'],
    ['Conflict check not clear', 'status-warning'],
    ['Potential conflict identified', 'status-danger'],
  ])('uses the semantic status treatment for %s', (value, className) => {
    render(<Status value={value} />);
    expect(screen.getByText(value)).toHaveClass('status', className);
  });
});


it('keeps dashboard supporting text and mobile layout legible', () => {
  expect(styles).toContain('.today-metric-label { font-size: 11px; }');
  expect(styles).toContain('.today-metric-card > small { font-size: 11px;');
  expect(styles).toContain('.today-agenda-detail span,.today-task-detail span,.today-enquiry-detail span { font-size: 11px;');
  expect(styles).toContain('@media (max-width: 700px)');
  expect(styles).toContain('.today-content-grid { grid-template-columns: minmax(0,1fr); }');
});


it('gives the focused matter a clear record identity and concise operational summary', () => {
  expect(matterWorkspace).toContain('className="matter-focus-primary"');
  expect(matterWorkspace).toContain('<Status value={focusedMatter.status.replaceAll');
  expect(matterWorkspace).toContain('DOCUMENT RECORDS');
  expect(matterWorkspace).toContain("partialTasks ? 'Loaded records only' : 'All recorded tasks'");
  expect(matterWorkspace).not.toContain('<span>COURT</span>');
  expect(styles).toContain('.matter-focus-summary .matter-focus-primary');
  expect(styles).toContain('grid-column:1/-1;');
  expect(styles).toContain('.matter-focus-summary .matter-focus-overdue { color:var(--destructive); }');
});

it('keeps task and calendar supporting information comfortably readable', () => {
  expect(styles).toContain('.firm-calendar-task-context { color:var(--muted-foreground); font-size:11px;');
  expect(styles).toContain('.task-list .task-item p { margin-top:4px; font-size:11px;');
  expect(styles).toContain('.task-list .task-item small { display:block; margin-top:5px; font-size:11px;');
});

it('uses the destructive semantic colour for overdue calendar deadlines', () => {
  expect(styles).toContain('.firm-calendar-task.overdue { border-left:3px solid var(--destructive);');
});

it('keeps the document register readable in comfortable and compact density', () => {
  expect(styles).toContain('font-size:11px;\n  vertical-align:middle;');
  expect(styles).toContain('.document-list-open { max-width:340px; font-size:12px;');
  expect(styles).toContain('.document-density-compact .document-list-open { font-size:10px; }');
  expect(styles).toContain('.document-density-compact .document-list-type { font-size:9px; }');
  expect(styles).toContain('.document-storage-readiness small { font-size:11px;');
  expect(styles).toContain('.documents-filters label { gap:6px; font-size:11px; }');
});

it('uses clear semantic warning and readable typography in Billing', () => {
  expect(styles).toContain('.billing-metric-alert > span svg, .billing-metric-alert strong { color: var(--destructive); }');
  expect(styles).toContain('.billing-metric > span { display: flex; align-items: center; gap: 8px; color: var(--muted-foreground); font-size: 11px; }');
  expect(styles).toContain('.billing-table td { padding: 16px 15px; border-bottom: 1px solid var(--border); font-size: 11px;');
  expect(styles).toContain('overflow-wrap:anywhere; font:clamp(16px,2vw,25px)/1.3 var(--font-mono);');
});

it('keeps global search results readable and contained on narrow screens', () => {
  expect(styles).toContain('max-height: min(68vh, 560px)');
  expect(styles).toContain('.search-results .search-result strong { font-size: 13px;');
  expect(styles).toContain('.search-results .search-result small { font-size: 11px;');
  expect(styles).toContain('@media (max-width: 640px)');
  expect(styles).toContain('.search-results { top: 57px; right: 12px;');
});

it('gives Today a distinct daily-briefing hierarchy without hiding empty schedule states', () => {
  expect(styles).toContain('.today-welcome-copy h2 {');
  expect(styles).toContain('border-left: 3px solid var(--primary);');
  expect(styles).toContain('.today-priority-card {');
  expect(styles).toContain('min-height: 72px;');
  expect(styles).toContain('.today-metric-card::before {');
  expect(styles).toContain('.today-metric-card.is-warning::before');
  expect(styles).toContain('.today-main-column > .today-panel:first-child .today-empty-state');
  expect(styles).toContain('@media (max-width: 820px)');
  expect(styles).toContain('.today-content-grid { grid-template-columns: minmax(0, 1fr); }');
  expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
});

it('applies the LegalOS 2027 visual system in light and dark themes', () => {
  expect(styles).toContain('/* LegalOS 2027 visual system — quiet, precise, and built for daily legal work. */');
  expect(styles).toContain('--background:#f5f6f3;');
  expect(styles).toContain('--background:#101311;');
  expect(styles).toContain('--sidebar:#131815;');
  expect(styles).toContain('.page-heading h1{font:650 clamp(27px,2.3vw,32px)/1.15 var(--font-sans);');
  expect(styles).toContain('.today-metric-card::before{display:none}');
});
it('keeps the compact application frame and sticky utility bar', () => {
  expect(styles).toContain('.firm-sidebar{width:236px;');
  expect(styles).toContain('.main-workspace{margin-left:236px;min-width:0}');
  expect(styles).toContain('.utility-header{position:sticky;top:0;');
});

it('uses one contemporary sans-serif hierarchy for application headings', () => {
  expect(styles).toContain("@theme inline{--font-serif:'DM Sans',sans-serif;");
});

it('keeps shared action buttons restrained and consistent', () => {
  const buttonSource = readFileSync(resolve(process.cwd(), 'src/components/ui/button.tsx'), 'utf8');
  expect(buttonSource).toContain('rounded-md text-[13px]');
  expect(buttonSource).toContain('duration-150');
  expect(buttonSource).not.toContain('shadow-sm');
});

it('uses flat, readable shared form controls', () => {
  const input = readFileSync(resolve(process.cwd(), 'src/components/ui/input.tsx'), 'utf8');
  const textarea = readFileSync(resolve(process.cwd(), 'src/components/ui/textarea.tsx'), 'utf8');
  const select = readFileSync(resolve(process.cwd(), 'src/components/ui/select.tsx'), 'utf8');
  expect(input).toContain('bg-card px-3 py-1 text-sm');
  expect(textarea).toContain('bg-card px-3 py-2 text-sm');
  expect(select).toContain('bg-card px-3 py-2 text-sm');
  expect(input).not.toContain('shadow-sm');
  expect(textarea).not.toContain('shadow-sm');
});

it('gives Today a distinctive briefing and a unified metric rail', () => {
  const overview = readFileSync(resolve(process.cwd(), 'src/components/legalos/firm-overview.tsx'), 'utf8');
  expect(overview).toContain('className="today-briefing"');
  expect(overview).toContain('DAILY BRIEFING');
  expect(overview).toContain('PRIORITY CHECK');
  expect(overview).toContain('today-priority-index');
  expect(overview).not.toContain('className="today-welcome"');
  expect(styles).toContain('.today-briefing{');
  expect(styles).toContain('.today-briefing-focus{');
  expect(styles).toContain('.today-metrics{');
  expect(styles).toContain('border-right:1px solid var(--border)');
  expect(styles).toContain('@media(max-width:900px)');
});

it('scopes the editorial page heading treatment to Today only', () => {
  const overview = readFileSync(resolve(process.cwd(), 'src/components/legalos/firm-overview.tsx'), 'utf8');
  expect(overview).toContain('className="today-page"');
  expect(overview).toContain('subtitle="Your practice at a glance"');
  expect(styles).toContain('.today-page>.page-heading{');
  expect(styles).toContain('.today-page .today-side-panel-quiet{background:transparent}');
});

it('keeps the experimental editorial typography expressive but readable', () => {
  expect(styles).toContain('font-family:Georgia,"Times New Roman",serif;');
  expect(styles).toContain('.today-page .today-metric-label{font-size:11px;line-height:1.4}');
  expect(styles).toContain('.today-page .today-side-record span,.today-page .today-side-record small{font-size:11px;');
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const server = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');
const workspace = readFileSync('src/components/legalos/workspace.tsx', 'utf8');
const settings = readFileSync('src/components/legalos/firm-settings.tsx', 'utf8');
const overview = readFileSync('src/components/legalos/firm-overview.tsx', 'utf8');
const intake = readFileSync('src/lib/legalos/intake.functions.ts', 'utf8');
const events = readFileSync('src/lib/legalos/events.functions.ts', 'utf8');
const styles = readFileSync('src/styles.css', 'utf8');

describe('firm dashboard attention centre', () => {
  it('counts scheduled court dates in the past until an outcome is recorded', () => {
    const dashboard = server.slice(server.indexOf('export const getFirmDashboard'), server.indexOf('export const updateFirmTask'));
    expect(dashboard).toContain("from('matter_events')");
    expect(dashboard).toContain(".eq('status', 'scheduled').lt('starts_at', new Date().toISOString())");
    expect(dashboard).toContain("unresolvedCourtDates: courtDatesAvailable ? pastCourtEvents.count ?? 0 : 0");
    expect(dashboard).toContain('pastCourtDates: dashboardPastCourtDates');
  });

  it('keeps the dashboard usable when the optional matter-events table is not installed', () => {
    expect(server).toContain("function isMissingRelation(error:");
    expect(server).toContain("isMissingRelation(pastCourtEvents.error, 'matter_events')");
    expect(server).toContain('courtDatesAvailable');
  });

  it('provides responsive dashboard layouts for tablet and mobile widths', () => {
    expect(styles).toContain('@media (max-width: 1100px)');
    expect(styles).toContain('.today-metrics { grid-template-columns: repeat(3');
    expect(styles).toContain('@media (max-width: 900px)');
    expect(styles).toContain('.today-content-grid { grid-template-columns: minmax(0,1fr); }');
    expect(styles).toContain('@media (max-width: 700px)');
    expect(styles).toContain('.today-side-column { grid-template-columns: minmax(0,1fr); }');
    expect(styles).toContain('.today-agenda-item > .today-record-open { margin-left: 54px; }');
    expect(overview).toContain('Overdue invoices');
    expect(overview).toContain('Overdue fees');
    expect(styles).toContain('.today-snapshot-row.is-warning strong');
  });

  it('uses the ethical-wall-aware currency summary and never sums different invoice currencies', () => {
    const dashboard = server.slice(server.indexOf('export const getFirmDashboard'), server.indexOf('export const updateFirmTask'));
    expect(dashboard).toContain("billingRpc('get_firm_billing_summary_by_currency'");
    expect(dashboard).toContain('billingByCurrency.reduce((sum, row) => sum + row.outstandingInvoices, 0)');
    expect(dashboard).toContain('billingByCurrency.reduce((sum, row) => sum + row.overdueInvoices, 0)');
    expect(dashboard).toContain('billingSummary: canViewBilling.data ? { currencyAware: billingCurrencyAware, currencies: billingByCurrency } : null');
    expect(overview).toContain('Outstanding fees · {balance.currency}');
    expect(overview).toContain('Overdue fees · {balance.currency}');
    expect(overview).toContain('money(balance.outstandingCents, balance.currency)');
    expect(overview).toContain('formatBillingAmount(cents, currency)');
    expect(overview).toContain('Update the database to display each currency separately. Combined totals are hidden to avoid mixing currencies.');
    expect(dashboard).not.toContain('outstandingCents = Number(legacyRow');
  });

  it('calculates dashboard due-today counts in the selected schedule timezone', () => {
    const dashboard = server.slice(server.indexOf('export const getFirmDashboard'), server.indexOf('export const updateFirmTask'));
    expect(dashboard).toContain("firmInput.extend({ zone: z.string().max(100).optional() })");
    expect(dashboard).toContain('getTaskCountWindow(new Date(), scheduleZone(data.zone))');
    expect(dashboard).toContain(".gte('due_at', taskWindow.now).lt('due_at', taskWindow.tomorrowStart)");
    expect(overview).toContain('loadDashboard({ data: { firmId, zone } })');
    expect(overview).toContain("queryKey: ['firm', firmId, 'dashboard', zone]");
  });

  it('surfaces overdue and due-today tasks alongside enquiries and unresolved dates', () => {
    expect(server).toContain('dueToday: dueTodayResult.count ?? 0');
    expect(overview).toContain("label: 'Overdue tasks'");
    expect(overview).toContain("label: 'Urgent enquiries'");
    expect(overview).toContain("label: 'New enquiries'");
    expect(overview).toContain("countLabel(counts?.openTasks, 'open task')");
    expect(overview).toContain('<Link to="/tasks"');
    expect(overview).not.toContain('DAILY BRIEFING');
    expect(overview).not.toContain('PRIORITY CHECK');
    expect(styles).toContain('.today-metrics{');
  });

  it('returns exact urgent-enquiry counts separately from the five-record preview', () => {
    expect(intake).toContain("select('id,name,email,phone,message,urgency,lead_source,created_at,status', { count: 'exact' })");
    expect(intake).toContain('return { enquiries: result.data ?? [], total: result.count ?? 0 }');
    expect(overview).toContain('urgent.data?.total');
    expect(overview).toContain('warning: urgent.isError || !!urgent.data?.total');
    expect(overview).toContain('urgent.data?.total ?? 0');
    expect(overview).toContain('overdueQuery.isError');
    expect(overview).toContain('Some live information could not be refreshed');
    expect(overview).toContain('events.isPending ?');
  });

  it('filters the upcoming-date dashboard query to scheduled dates and uses its exact count', () => {
    expect(events).toContain('status: z.enum(EVENT_STATUSES).optional()');
    expect(overview).toContain("status: 'scheduled'");
    expect(overview).toContain("events.data?.total ?? 0");
  });

  it('shows unresolved court dates and uses exact enquiry counts in the notification badge', () => {
    expect(workspace).toContain('Past dates · outcome needed');
    expect(workspace).toContain('dashboard.counts.unresolvedCourtDates');
    expect(workspace).toContain('pastCourtDateNotifications.map');
    expect(workspace).toContain('Enquiries needing follow-up');
    expect(workspace).toContain('dashboard.counts.staleEnquiries');
    expect(workspace).toContain('New enquiries <span>{dashboard.counts.newEnquiries}</span>');
  });
});


describe('LegalOS visual system', () => {
  it('uses native OKLCH theme tokens throughout the Today dashboard', () => {
    const todayStyles = styles.slice(styles.lastIndexOf('/* LegalOS visual system — refined daily workspace */'));
    expect(todayStyles).toContain('border: 1px solid var(--border)');
    expect(todayStyles).toContain('background: var(--card)');
    expect(todayStyles).not.toContain('hsl(var(--border');
    expect(todayStyles).not.toContain('hsl(var(--destructive');
  });

  it('keeps Today supporting information comfortably readable', () => {
    const todayStyles = styles.slice(styles.lastIndexOf('/* LegalOS visual system — refined daily workspace */'));
    expect(todayStyles).toContain('.today-priority-copy small { color: var(--muted-foreground); font-size: 11px');
    expect(todayStyles).toContain('.today-agenda-detail span,.today-task-detail span,.today-enquiry-detail span');
    expect(todayStyles).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('defines semantic warning and destructive colours for light and dark themes', () => {
    expect(styles).toContain('--destructive: oklch(0.52 0.14 28)');
    expect(styles).toContain('--destructive: oklch(0.72 0.12 28)');
    expect(styles).toContain('--warning: oklch(0.59 0.12 55)');
  });
});


describe('LegalOS brand defaults', () => {
  it('uses Forest for new workspace and personal appearance preferences', () => {
    expect(workspace).toContain("accent: 'forest'");
    expect(settings).toContain("theme: 'system', accent: 'forest', paletteMode: 'colour', accentIntensity: 55");
    expect(styles).toContain('--primary: oklch(0.48 0.085 155)');
  });

  it('preserves the existing explicit Terracotta appearance preference', () => {
    expect(styles).toContain(':root[data-accent="terracotta"]');
    expect(styles).toContain(':root.dark[data-accent="terracotta"]');
    expect(settings).toContain("key:'terracotta',label:'Terracotta'");
  });
});


describe('global theme token compatibility', () => {
  it('does not wrap OKLCH theme tokens in legacy HSL functions', () => {
    expect(styles).not.toContain('hsl(var(--');
    expect(styles).toContain('--ring: var(--primary)');
    expect(styles).toContain('--destructive: oklch');
    expect(styles).toContain('--color-destructive: var(--destructive)');
    expect(styles).toContain('--warning: oklch');
  });
});


describe('complete accent palette coverage', () => {
  it('derives workspace surfaces and atmospheric gradients from the selected palette', () => {
    expect(styles).toContain(':root[data-accent="custom"] { --palette-color:var(--custom-theme-color, #47765e); }');
    expect(styles).toContain(':root[data-accent="terracotta"] { --palette-color:#a65e3d; }');
    expect(styles).toContain(':root[data-accent="slate"] { --palette-color:#64748b; }');
    expect(styles).toContain(':root[data-accent="forest"] { --palette-color:#47765e; }');
    expect(styles).toContain(':root[data-accent="ocean"] { --palette-color:#397c9a; }');
    for (const token of ['--background:', '--card:', '--secondary:', '--muted:', '--accent:', '--border:', '--sidebar:', '--success:', '--chart-fill:']) {
      expect(styles.slice(styles.indexOf('Authoritative palette layer.'))).toContain(token);
    }
    expect(styles).toContain('radial-gradient(ellipse at 3% 0%, color-mix(in oklch, var(--palette-color)');
    expect(styles).toContain(':root.dark[data-accent]');
  });
});


describe('personal palette controls', () => {
  it('supports monochrome and adjustable colour intensity as saved preferences', () => {
    expect(settings).toContain("paletteMode: 'colour' | 'monochrome'");
    expect(settings).toContain('accentIntensity: number');
    expect(settings).toContain('Palette style');
    expect(settings).toContain('Colour intensity');
    expect(settings).toContain('type="range" min="0" max="100"');
    expect(workspace).toContain("dataset['paletteMode']");
    expect(workspace).toContain("setProperty('--palette-intensity'");
    expect(styles).toContain(':root[data-palette-mode="monochrome"]');
    expect(styles).toContain(':root.dark[data-palette-mode="monochrome"]');
    expect(styles).toContain('--palette-intensity, 55');
  });
  it('uses genuinely neutral surfaces in monochrome light and dark themes', () => {
    expect(styles).toContain('--background:#f7f7f7');
    expect(styles).toContain('--foreground:#202020');
    expect(styles).toContain('--background:#111111');
    expect(styles).toContain('--foreground:#eeeeee');
    expect(styles).toContain(':root.dark[data-palette-mode="monochrome"]');
  });
});

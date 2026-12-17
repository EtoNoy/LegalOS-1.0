import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const billingFunctions = readFileSync('src/lib/legalos/billing.functions.ts', 'utf8');
const timeMigration = readFileSync('supabase/migrations/20261216063856_matter_time_entries.sql', 'utf8');
const workspace = readFileSync('src/components/legalos/billing-workspace.tsx', 'utf8');
const functionStart = billingFunctions.indexOf('export const getFirmTimeEntries');
const timeRegisterFunction = billingFunctions.slice(functionStart);

describe('Firm time register access and workflow', () => {
  it('restricts the firm-wide time register to owners and solicitors', () => {
    expect(timeRegisterFunction).toContain("has_firm_role");
    expect(timeRegisterFunction).toContain("_roles: ['owner', 'solicitor']");
    expect(timeRegisterFunction).toContain("from('matter_time_entries')");
    expect(timeRegisterFunction).toContain(".eq('firm_id', data.firmId)");
  });

  it('relies on matter-level RLS so ethical walls remain effective', () => {
    expect(timeRegisterFunction).not.toContain('service_role');
    expect(timeMigration).toContain('public.can_access_matter(matter_id)');
    expect(timeMigration).toContain('Members read accessible matter time');
  });

  it('uses the privacy-aware member directory and paginates time entries', () => {
    expect(timeRegisterFunction).toContain('loadFirmMemberDirectory');
    expect(timeRegisterFunction).toContain('.range(data.offset, data.offset + data.limit - 1)');
    expect(timeRegisterFunction).toContain('total: result.count ?? 0');
  });

  it('provides a central time tab, manual recording, filtering and export', () => {
    expect(workspace).toContain("view === 'time'");
    expect(workspace).toContain('Record time');
    expect(workspace).toContain('Load more matters');
    expect(workspace).toContain('Billable only');
    expect(workspace).toContain('exportTimeEntries');
    expect(workspace).toContain('Load next 100 time entries');
    expect(workspace).toContain('Billable status classifies recorded work; it does not mean the time has been invoiced or paid.');
  });
});

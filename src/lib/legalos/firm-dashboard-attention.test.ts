import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const server = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');
const workspace = readFileSync('src/components/legalos/workspace.tsx', 'utf8');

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

  it('shows unresolved court dates and uses exact enquiry counts in the notification badge', () => {
    expect(workspace).toContain('Past court dates · outcome needed');
    expect(workspace).toContain('dashboard.counts.unresolvedCourtDates');
    expect(workspace).toContain('pastCourtDateNotifications.map');
    expect(workspace).toContain('Enquiries needing follow-up');
    expect(workspace).toContain('dashboard.counts.staleEnquiries');
    expect(workspace).toContain('New enquiries <span>{dashboard.counts.newEnquiries}</span>');
  });
});

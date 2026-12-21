import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const component = readFileSync('src/components/legalos/matter-preparation.tsx', 'utf8');
const workspace = readFileSync('src/components/legalos/client-matter-workspace.tsx', 'utf8');
const profile = readFileSync('src/lib/legalos/crm.functions.ts', 'utf8');

describe('matter court preparation snapshot', () => {
  it('shows recorded matter context neutrally instead of scoring unrecorded fields as failed readiness', () => {
    expect(component).toContain('Matter information');
    expect(component).toContain('MatterRequirementsPanel');
    expect(component).toContain('not automatically overdue or missing');
    expect(component).not.toContain('Administrative readiness');
    expect(component).not.toContain('Readiness checks');
    expect(component).toContain('does not assess legal merits');
    expect(component).toContain('window.print()');
    expect(component).toContain("onNavigate('dates')");
    expect(component).toContain("onNavigate('disclosure')");
    expect(component).toContain("onNavigate('evidence')");
    expect(component).toContain('memberName(task.assignee_id)');
    expect(component).toContain('Disclosure requiring attention');
    expect(component).toContain('Evidence register');
    expect(component).toContain('database migrations have not been applied');
    expect(component).toContain('availability.evidence');
    expect(component).toContain("event.status === 'scheduled'");
    expect(component).toContain('evaluateRequirementTiming');
    expect(component).toContain('new Date(checkedAt)');
  });
  it('loads disclosure and evidence document links through matter-scoped queries', () => {
    expect(profile).toContain("select('id,matter_id,title,source,status,requested_on,due_on,received_on,document_id,created_at')");
    expect(profile).toContain("select('id,matter_id,title,exhibit_reference,evidence_type,obtained_on,document_id,created_at')");
    expect(profile).toContain("from('matter_parties')");
    expect(component).toContain('People involved');
    expect(workspace).toContain('<MatterPreparation');
    expect(workspace).toContain('Disclosure register unavailable');
    expect(workspace).toContain('Evidence register unavailable');
  });
});

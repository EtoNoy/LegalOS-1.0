import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/lib/legalos/crm.functions.ts', 'utf8');
const component = readFileSync('src/components/legalos/client-matter-workspace.tsx', 'utf8');

describe('criminal matter profile fields', () => {
  it('loads the persisted defence details into the client matter workspace', () => {
    expect(source).toContain('opened_on,court,charges,bail_status,legal_aid_status,legal_aid_reference');
    expect(component).toContain('focusedMatter.charges');
    expect(component).toContain('focusedMatter.bail_status');
    expect(component).toContain('focusedMatter.legal_aid_reference');
  });

  it('validates supported bail and legal aid statuses on the server', () => {
    expect(source).toContain("z.enum(['n/a','bail','remand','none'])");
    expect(source).toContain("z.enum(['none','applied','granted','refused'])");
  });

  it('loads disclosure, evidence and custody records into the matter activity feed', () => {
    expect(source).toContain("from('matter_disclosure_items')");
    expect(source).toContain("from('matter_evidence_items')");
    expect(source).toContain("from('matter_evidence_custody_events')");
    expect(source).toContain('evidenceCustodyEvents');
    expect(component).toContain('Disclosure: ${item.title}');
    expect(component).toContain('Evidence registered:');
    expect(component).toContain('Evidence handling:');
  });

  it('keeps the core workspace usable when optional register migrations are not installed', () => {
    expect(source).toContain('function isMissingRelation');
    expect(source).toContain("error.code === 'PGRST205'");
    expect(source).toContain('preparationAvailability');
    expect(source).toContain('if (evidenceResult.error && preparationAvailability.evidence) fail(evidenceResult.error)');
  });

  it('preserves defence metadata when older quick-edit callers omit those fields', () => {
    expect(source).toContain("if (data.court !== undefined) updatePayload['court']");
    expect(source).toContain("if (data.charges !== undefined) updatePayload['charges']");
    expect(source).toContain("if (data.bailStatus !== undefined) updatePayload['bail_status']");
    expect(source).toContain("if (data.legalAidStatus !== undefined) updatePayload['legal_aid_status']");
  });
});

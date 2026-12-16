import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const evidenceMigration = readFileSync('supabase/migrations/20261216115024_matter_evidence_register.sql', 'utf8');
const atomicEvidenceMigration = readFileSync('supabase/migrations/20261216115027_atomic_evidence_receipt.sql', 'utf8');
const disclosureMigration = readFileSync('supabase/migrations/20261216115020_matter_disclosure_register.sql', 'utf8');
const evidenceFunctions = readFileSync('src/lib/legalos/evidence.functions.ts', 'utf8');
const disclosureFunctions = readFileSync('src/lib/legalos/disclosure.functions.ts', 'utf8');

describe('matter evidence and disclosure security boundaries', () => {
  it('scopes evidence records to a firm and matter and applies the restrictive ethical wall', () => {
    expect(evidenceMigration).toContain('foreign key (matter_id, firm_id)');
    expect(evidenceMigration).toContain('alter table public.matter_evidence_items enable row level security');
    expect(evidenceMigration).toContain('on public.matter_evidence_items as restrictive for all to authenticated');
    expect(evidenceMigration).toContain('using (public.can_access_matter(matter_id))');
  });

  it('makes custody history append-only for authenticated users', () => {
    expect(evidenceMigration).toContain('grant select, insert on public.matter_evidence_custody_events to authenticated');
    expect(evidenceMigration).not.toMatch(/grant\s+(?:all|[^;]*update|[^;]*delete)[^;]*matter_evidence_custody_events[^;]*to authenticated/i);
    expect(evidenceMigration).toContain('audit_matter_evidence_custody_events');
  });

  it('protects evidence custody events with the same matter ethical wall', () => {
    expect(evidenceMigration).toContain('on public.matter_evidence_custody_events as restrictive for all to authenticated');
    expect(evidenceMigration).toContain('foreign key (evidence_id, matter_id, firm_id)');
    expect(evidenceMigration).toContain('evidence_item_matter_firm_unique unique (id, matter_id, firm_id)');
  });

  it('creates evidence and its first receipt event atomically with database-side scope checks', () => {
    expect(atomicEvidenceMigration).toContain('security invoker');
    expect(atomicEvidenceMigration).toContain('public.can_access_matter(m.id)');
    expect(atomicEvidenceMigration).toContain('public.is_firm_member(_firm_id)');
    expect(atomicEvidenceMigration).toContain("'Initial receipt recorded when the evidence item was registered.'");
    expect(atomicEvidenceMigration).toContain('revoke all on function public.create_matter_evidence_with_receipt');
    expect(evidenceFunctions).toContain("rpc('create_matter_evidence_with_receipt'");
    expect(evidenceFunctions).not.toContain("from('matter_evidence_items').insert");
  });

  it('checks matter access and linked document scope in evidence server functions', () => {
    expect(evidenceFunctions).toContain("rpc('can_access_matter'");
    expect(evidenceFunctions).toContain("from('documents')");
    expect(evidenceFunctions).toContain('data.documentId');
    expect(evidenceFunctions).toContain("from('matter_evidence_custody_events').insert");
  });

  it('keeps disclosure records firm-scoped and protected by matter ethical walls', () => {
    expect(disclosureMigration).toContain('alter table public.matter_disclosure_items enable row level security');
    expect(disclosureMigration).toContain('on public.matter_disclosure_items as restrictive for all to authenticated');
    expect(disclosureMigration).toContain('using (public.can_access_matter(matter_id))');
    expect(disclosureFunctions).toContain("rpc('can_access_matter'");
    expect(disclosureFunctions).toContain("from('matter_disclosure_items')");
  });
});

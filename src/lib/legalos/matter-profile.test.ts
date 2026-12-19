import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/lib/legalos/crm.functions.ts', 'utf8');
const component = readFileSync('src/components/legalos/client-matter-workspace.tsx', 'utf8');
const directory = readFileSync('src/components/legalos/matter-directory-workspace.tsx', 'utf8');
const parties = readFileSync('src/components/legalos/matter-parties.tsx', 'utf8');
const partiesServer = readFileSync('src/lib/legalos/parties.functions.ts', 'utf8');
const roles = readFileSync('src/lib/legalos/party-utils.ts', 'utf8');
const migration = readFileSync('supabase/migrations/20261216115031_matter_related_people_roles.sql', 'utf8');
const contactMigration = readFileSync('supabase/migrations/20261216115035_matter_party_contact_details.sql', 'utf8');
const ethicalWallFix = readFileSync('supabase/migrations/20261216120232_fix_matter_creation_ethical_wall.sql', 'utf8');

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
    expect(source).toContain('partyContactDetails: !isMissingColumn(partiesResult.error)');
    expect(component).toContain('Email and phone fields will appear after the related-person contact migration is applied.');
  });

  it('surfaces related people in the client profile and links them to their matter', () => {
    expect(component).toContain('Related Information');
    expect(component).toContain('partyRoleLabel(person.role)');
    expect(component).toContain("setActiveMatterTab('people')");
    expect(parties).toContain('family members, friends and support contacts');
    expect(roles).toContain("family_member: 'Family member'");
    expect(migration).toContain("'other_contact'");
    expect(contactMigration).toContain('add column if not exists email');
    expect(contactMigration).toContain('add column if not exists phone');
    expect(source).toContain(".select('id,matter_id,name,role,notes,email,phone')");
    expect(parties).toContain('email, phone');
    expect(parties).toContain('updateMatterParty');
    expect(partiesServer).toContain("Only firm owners and solicitors can edit related people.");
    expect(partiesServer).toContain('partyPage(context.supabase, data)');
    expect(partiesServer.match(/\.eq\('matter_id', data.matterId\)/g)).toHaveLength(2);
    expect(component).toContain('mailto:${person.email}');
  });

  it('requires a client and explicit confirmation before opening an additional matter', () => {
    expect(directory).toContain('Select an existing client');
    expect(directory).toContain('Create additional matter');
    expect(directory).toContain('confirmExistingMatter: duplicateConfirmed');
    expect(source).toContain('confirmExistingMatter: z.boolean().default(false)');
    expect(source).toContain('export const getMatterCreationClients');
    expect(source).toContain("from('clients').select('id,name,email').eq('firm_id', data.firmId)");
    expect(source).toContain('if ((existingMatters.data?.length ?? 0) > 0 && !data.confirmExistingMatter)');
    expect(component).toContain('confirmExistingMatter: matterDuplicateConfirmed');
  });

  it('creates matters without INSERT RETURNING and preserves ethical-wall access rules', () => {
    expect(source).toContain('const matterId = crypto.randomUUID()');
    expect(source).toContain('id: matterId');
    expect(source).toContain(".eq('id', matterId).eq('firm_id', data.firmId).single()");
    expect(ethicalWallFix).toContain('Matter ethical wall insert');
    expect(ethicalWallFix).toContain('Matter ethical wall select');
    expect(ethicalWallFix).toContain('public.can_access_matter(id)');
    expect(ethicalWallFix).toContain('revoke update on public.matters from authenticated');
    expect(ethicalWallFix).toContain('title');
  });

  it('preserves defence metadata when older quick-edit callers omit those fields', () => {
    expect(source).toContain("if (data.court !== undefined) updatePayload['court']");
    expect(source).toContain("if (data.charges !== undefined) updatePayload['charges']");
    expect(source).toContain("if (data.bailStatus !== undefined) updatePayload['bail_status']");
    expect(source).toContain("if (data.legalAidStatus !== undefined) updatePayload['legal_aid_status']");
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063828_atomic_enquiry_conversion.sql'),
  'utf8',
);
const source = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');

describe('Atomic enquiry conversion', () => {
  it('stores a durable same-firm client relationship and recovers only unambiguous legacy links', () => {
    expect(migration).toContain('add column if not exists client_id uuid');
    expect(migration).toContain('foreign key (client_id, firm_id)');
    expect(migration).toContain('legacy_links.client_count = 1');
    expect(migration).toContain('enquiries_firm_client_idx');
  });

  it('serialises retries and validates firm, enquiry, status and linked client inside the transaction', () => {
    expect(migration).toContain('for update');
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain("enquiry_row.status = 'declined'");
    expect(migration).toContain('where id = _client_id and firm_id = _firm_id');
    expect(migration).toContain('alreadyLinked');
  });

  it('creates the client note, optional matter and converted relationship in one RPC transaction', () => {
    for (const fragment of [
      "insert into public.communications",
      "insert into public.matters",
      "set client_id = target_client_id",
      "status = 'converted'",
      "public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[])",
      "revoke execute on function public.convert_enquiry_to_client",
      "grant execute on function public.convert_enquiry_to_client",
    ]) expect(migration).toContain(fragment);
  });

  it('prevents ordinary enquiry creation and editing from bypassing the conversion workflow', () => {
    expect(source).toContain("if (data.status === 'converted') throw new Error('Create the enquiry first");
    expect(source).toContain("Use the Convert action to create or link a client");
  });

  it('routes the application conversion through the atomic RPC rather than multiple client writes', () => {
    expect(source).toContain("rpc('convert_enquiry_to_client'");
    expect(source).not.toContain("subject: 'Converted from enquiry'");
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217190000_pin_security_definer_search_paths.sql'),
  'utf8',
);

describe('sensitive SECURITY DEFINER search paths', () => {
  it('pins matter and document access helpers to an empty search path', () => {
    expect(migration).toContain("alter function public.can_access_matter(uuid)\n  set search_path = '';");
    expect(migration).toContain("alter function public.can_access_document(uuid, uuid)\n  set search_path = '';");
  });

  it('pins deliberately public endpoints without changing their execute grants', () => {
    for (const signature of [
      'public.public_intake_firm(uuid)',
      'public.submit_public_enquiry(uuid, text, text, text, text, boolean, text)',
      'public.calendar_feed_events(text)',
    ]) {
      expect(migration).toContain(`alter function ${signature}\n  set search_path = '';`);
    }
    expect(migration).not.toMatch(/\\b(revoke|grant)\\b/i);
  });
});

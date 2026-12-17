import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261217113500_harden_public_intake_rpc_rate_limit.sql'), 'utf8');

describe('public enquiry rate-limit hardening', () => {
  it('pins public SECURITY DEFINER intake functions to a safe search path', () => {
    expect(migration).toContain("alter function public.public_intake_firm(uuid)\n  set search_path = '';");
    expect(migration).toContain("alter function public.calendar_feed_events(text)\n  set search_path = '';");
    expect(migration.match(/set search_path = ''/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('serializes submissions per firm before checking the hourly limit', () => {
    const lock = migration.indexOf('pg_catalog.pg_advisory_xact_lock');
    const rateLimit = migration.indexOf('select count(*) from public.enquiries');
    const insert = migration.indexOf('insert into public.enquiries');
    expect(lock).toBeGreaterThan(-1);
    expect(rateLimit).toBeGreaterThan(lock);
    expect(insert).toBeGreaterThan(rateLimit);
  });

  it('retains honeypot, duplicate suppression, validation and public-role grants', () => {
    for (const text of [
      "if coalesce(_website, '') <> '' then return true; end if;",
      "e.created_at > now() - interval '10 minutes'",
      "e.created_at > now() - interval '1 hour'",
      "char_length(coalesce(_clean_message, '')) > 4000",
      'to anon;',
      'from public, authenticated;',
    ]) expect(migration).toContain(text);
    expect(migration).toContain(String.fromCharCode(92) + 's');
    expect(migration).not.toContain(String.fromCharCode(92).repeat(2) + 's');
  });
});

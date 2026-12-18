import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const calendarMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063353_calendar_feed.sql'),
  'utf8',
);
const publicIntakeMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063357_matter_parties_and_public_enquiries.sql'),
  'utf8',
);
const hardenedIntakeMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217113500_harden_public_intake_rpc_rate_limit.sql'),
  'utf8',
);

function functionBody(source: string, signature: string, nextSignature: string) {
  const start = source.indexOf(signature);
  const end = source.indexOf(nextSignature, start + signature.length);
  expect(start, `Expected to find ${signature}`).toBeGreaterThanOrEqual(0);
  expect(end, `Expected to find end marker ${nextSignature}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe('Public endpoint data minimisation and access boundaries', () => {
  it('stores only a hash of calendar feed secrets and allows users to revoke their own feed', () => {
    expect(calendarMigration).toContain('token_hash text not null unique');
    expect(calendarMigration).toContain("encode(sha256(convert_to(_token, 'UTF8')), 'hex')");
    expect(calendarMigration).toContain('where firm_id = _firm and user_id = auth.uid() and revoked_at is null');
    expect(calendarMigration).toContain('revoke all on public.calendar_feed_tokens from anon, authenticated;');
    expect(calendarMigration).toContain('using (user_id = auth.uid() and public.is_firm_member(firm_id))');
  });

  it('requires an unrevoked token belonging to a currently active firm member', () => {
    const body = functionBody(
      calendarMigration,
      'create or replace function public.calendar_feed_events(_token text)',
      'revoke all on function public.create_calendar_feed_token(uuid)',
    );
    expect(body).toContain("ft.token_hash = encode(sha256(convert_to(_token, 'UTF8')), 'hex')");
    expect(body).toContain('ft.revoked_at is null');
    expect(body).toContain("fm.status = 'active'");
    expect(body).toContain('fm.user_id = ft.user_id');
  });

  it('filters restricted matters using the feed owner rather than the anonymous caller', () => {
    const body = functionBody(
      calendarMigration,
      'create or replace function public.calendar_feed_events(_token text)',
      'revoke all on function public.create_calendar_feed_token(uuid)',
    );
    expect(body).toContain('not m.is_restricted');
    expect(body).toContain("fm.role = 'owner'");
    expect(body).toContain('g.user_id = t.user_id');
    expect(body).toContain("e.status = 'scheduled'");
    expect(body).toContain("e.starts_at >= now() - interval '30 days'");
    expect(body).toContain("e.starts_at <= now() + interval '400 days'");
    expect(body).toContain('limit 1000');
    for (const forbiddenField of ['notes', 'charges', 'outcome', 'message', 'description']) {
      expect(body.toLowerCase()).not.toContain(forbiddenField);
    }
  });

  it('exposes only the opted-in firm name and phone through public intake lookup', () => {
    const body = functionBody(
      publicIntakeMigration,
      'create or replace function public.public_intake_firm(_firm uuid)',
      'create or replace function public.submit_public_enquiry(',
    );
    expect(body).toContain('returns table (name text, phone text)');
    expect(body).toContain('f.public_intake_enabled');
    expect(body).not.toContain('contact_email');
    expect(body).not.toContain('address');
    expect(publicIntakeMigration).toContain('revoke all on function public.public_intake_firm(uuid) from public;');
    expect(hardenedIntakeMigration).toContain("alter function public.public_intake_firm(uuid)\n  set search_path = '';");
  });

  it('keeps anonymous submission narrow, validates contact details and rate-limits atomically', () => {
    expect(hardenedIntakeMigration).toContain(
      'revoke all on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) from public, authenticated;',
    );
    expect(hardenedIntakeMigration).toContain(
      'grant execute on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) to anon;',
    );
    expect(hardenedIntakeMigration).toContain("if coalesce(_website, '') <> '' then return true; end if;");
    expect(hardenedIntakeMigration).toContain("where f.id = _firm and f.public_intake_enabled");
    expect(hardenedIntakeMigration).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(hardenedIntakeMigration).toContain("e.created_at > now() - interval '1 hour'");
    expect(hardenedIntakeMigration).toContain("e.created_at > now() - interval '10 minutes'");
    expect(hardenedIntakeMigration).toContain('char_length(coalesce(_clean_message, \'\')) > 4000');
  });
});

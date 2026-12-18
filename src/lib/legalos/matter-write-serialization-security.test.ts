import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261218115500_serialize_matter_writes_with_ethical_wall_changes.sql'),
  'utf8',
);

function functionBlock(signature: string, nextSignature: string) {
  const start = migration.indexOf(signature);
  const end = migration.indexOf(nextSignature, start + signature.length);
  expect(start, `missing ${signature}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${nextSignature}`).toBeGreaterThan(start);
  return migration.slice(start, end);
}

describe('Matter-write serialization with ethical-wall changes', () => {
  it('locks the parent matter before checking access and creating an invoice', () => {
    const body = functionBlock(
      'create or replace function public.create_firm_invoice(',
      'create or replace function public.issue_firm_invoice(',
    );
    const lock = body.indexOf('for share');
    const access = body.indexOf('public.can_access_matter(_matter)');
    const invoiceInsert = body.indexOf('insert into public.invoices(');
    expect(lock).toBeGreaterThan(-1);
    expect(access).toBeGreaterThan(lock);
    expect(invoiceInsert).toBeGreaterThan(access);
  });

  it('rechecks matter access before returning an already-issued invoice', () => {
    const body = functionBlock(
      'create or replace function public.issue_firm_invoice(',
      'create or replace function public.record_invoice_payment(',
    );
    const lock = body.indexOf('for share');
    const access = body.indexOf('public.can_access_matter(invoice_matter)');
    const replay = body.indexOf("if invoice_status = 'sent' then return _invoice; end if");
    expect(lock).toBeGreaterThan(-1);
    expect(access).toBeGreaterThan(lock);
    expect(replay).toBeGreaterThan(access);
  });

  it('holds the parent matter lock through payment creation and idempotent replay', () => {
    const body = functionBlock(
      'create or replace function public.record_invoice_payment(',
      'create or replace function public.record_matter_time_entry(',
    );
    const lock = body.indexOf('for share');
    const access = body.indexOf('public.can_access_matter(invoice_row.matter_id)');
    const replay = body.indexOf('select * into existing_payment');
    const insert = body.indexOf('insert into public.payments');
    expect(lock).toBeGreaterThan(-1);
    expect(access).toBeGreaterThan(lock);
    expect(replay).toBeGreaterThan(access);
    expect(insert).toBeGreaterThan(replay);
  });

  it('serializes time-entry creation with concurrent matter restriction changes', () => {
    const body = functionBlock(
      'create or replace function public.record_matter_time_entry(',
      'create or replace function public.adjourn_matter_event(',
    );
    const lock = body.indexOf('for share');
    const access = body.indexOf('public.can_access_matter(_matter_id)');
    const insert = body.indexOf('insert into public.matter_time_entries');
    expect(lock).toBeGreaterThan(-1);
    expect(access).toBeGreaterThan(lock);
    expect(insert).toBeGreaterThan(access);
  });

  it('serializes court-event adjournment with concurrent matter restriction changes', () => {
    const body = functionBlock(
      'create or replace function public.adjourn_matter_event(',
      '-- CREATE OR REPLACE preserves the existing function ACLs',
    );
    const eventLock = body.indexOf('for update');
    const matterLock = body.indexOf('for share');
    const access = body.indexOf('public.can_access_matter(previous_event.matter_id)');
    const update = body.indexOf("set status = 'adjourned'");
    expect(eventLock).toBeGreaterThan(-1);
    expect(matterLock).toBeGreaterThan(eventLock);
    expect(access).toBeGreaterThan(matterLock);
    expect(update).toBeGreaterThan(access);
  });


  it('locks document then matter then version before changing checksum metadata', () => {
    const body = functionBlock(
      'create or replace function public.record_document_version_checksum(',
      '-- CREATE OR REPLACE preserves the existing function ACLs',
    );
    const documentLock = body.indexOf('from public.documents');
    const documentForUpdate = body.indexOf('for update', documentLock);
    const matterLock = body.indexOf('for share');
    const versionLock = body.indexOf('from public.document_versions', matterLock);
    const versionForUpdate = body.indexOf('for update', versionLock);
    const access = body.indexOf('public.can_access_document(v.document_id, _firm_id)');
    const update = body.indexOf('update public.document_versions');
    expect(documentForUpdate).toBeGreaterThan(documentLock);
    expect(matterLock).toBeGreaterThan(documentForUpdate);
    expect(versionForUpdate).toBeGreaterThan(matterLock);
    expect(access).toBeGreaterThan(versionForUpdate);
    expect(update).toBeGreaterThan(access);
  });

  it('retains SECURITY DEFINER, fixed search paths and authenticated-only RPC grants', () => {
    expect(migration.match(/security definer/gi)?.length).toBe(6);
    expect(migration.match(/set search_path = (?:''|pg_catalog, public, pg_temp)/gi)?.length).toBe(6);
    expect(migration.match(/revoke all on function public\./g)?.length).toBe(6);
    expect(migration.match(/grant execute on function public\./g)?.length).toBe(6);
    expect(migration).not.toMatch(/grant execute on function public\.[^;]+ to anon/i);
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any -- Matter-party tables are not yet represented in generated Supabase database types. */

import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { PARTY_ROLES } from '@/lib/legalos/party-utils';

const firmInput = z.object({ firmId: z.uuid() });
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }
function isMissingContactColumns(error: { code?: string; message: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST204' || error.code === '42703' || /column .* does not exist|could not find .* column|schema cache/i.test(error.message);
}

export const getMatterParties = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmInput.extend({ matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const recordsDb = context.supabase as any;
    let result = await recordsDb.from('matter_parties').select('id,name,role,notes,email,phone,created_at')
      .eq('firm_id', data.firmId).eq('matter_id', data.matterId).order('created_at', { ascending: true }).limit(200);
    if (isMissingContactColumns(result.error)) {
      result = await recordsDb.from('matter_parties').select('id,name,role,notes,created_at')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId).order('created_at', { ascending: true }).limit(200);
    }
    fail(result.error);
    return (result.data ?? []).map((person: { email?: string | null; phone?: string | null }) => ({ ...person, email: person.email ?? null, phone: person.phone ?? null }));
  });

export const addMatterParty = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmInput.extend({
    matterId: z.uuid(),
    name: z.string().trim().min(1, 'Enter a name.').max(200),
    role: z.enum(PARTY_ROLES),
    email: z.string().trim().email('Enter a valid email address.').max(254).or(z.literal('')).optional(),
    phone: z.string().trim().max(40, 'Phone number is too long.').optional(),
    notes: z.string().trim().max(2000).transform(value => value || null).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const recordsDb = context.supabase as any;
    const result = await recordsDb.from('matter_parties')
      .insert({ firm_id: data.firmId, matter_id: data.matterId, name: data.name, role: data.role, notes: data.notes ?? null, email: data.email || null, phone: data.phone?.trim() || null })
      .select('id').single();
    fail(result.error);
    return result.data;
  });

export const updateMatterParty = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmInput.extend({
    id: z.uuid(),
    name: z.string().trim().min(1, 'Enter a name.').max(200),
    role: z.enum(PARTY_ROLES),
    email: z.string().trim().email('Enter a valid email address.').max(254).or(z.literal('')).optional(),
    phone: z.string().trim().max(40, 'Phone number is too long.').optional(),
    notes: z.string().trim().max(2000).transform(value => value || null).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc('has_firm_role', {
      _firm: data.firmId, _roles: ['owner', 'solicitor'],
    });
    fail(permission.error);
    if (!permission.data) throw new Error('Only firm owners and solicitors can edit related people.');
    const recordsDb = context.supabase as any;
    const result = await recordsDb.from('matter_parties').update({
      name: data.name, role: data.role, email: data.email || null,
      phone: data.phone?.trim() || null, notes: data.notes ?? null,
    }).eq('id', data.id).eq('firm_id', data.firmId).select('id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Person not found or you do not have permission to edit this matter.');
    return result.data;
  });

export const deleteMatterParty = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmInput.extend({ id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('matter_parties').delete().eq('id', data.id).eq('firm_id', data.firmId).select('id');
    fail(result.error);
    if (!result.data?.length) throw new Error('Only owners and solicitors can remove a person.');
    return { id: data.id };
  });

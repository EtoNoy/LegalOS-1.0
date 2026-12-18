/* eslint-disable @typescript-eslint/no-explicit-any -- Disclosure tables are not yet represented in generated Supabase database types. */

import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';

const base = z.object({ firmId: z.uuid(), matterId: z.uuid() });
const statuses = ['requested', 'part_received', 'received', 'not_available', 'not_required'] as const;
const sources = ['prosecution', 'police', 'court', 'other'] as const;
const optionalDate = z.string().date().nullable();
const clean = (max: number) => z.string().trim().max(max).transform(value => value || null);

function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }

async function assertMatterAccess(supabase: any, firmId: string, matterId: string) {
  const [member, access] = await Promise.all([
    supabase.rpc('is_firm_member', { _firm: firmId }),
    supabase.rpc('can_access_matter', { _matter_id: matterId }),
  ]);
  fail(member.error);
  fail(access.error);
  if (!member.data || !access.data) throw new Error('Matter not found or you do not have permission to access it.');
}

async function assertDisclosureDocument(supabase: any, firmId: string, matterId: string, documentId: string | null | undefined) {
  if (!documentId) return;
  // The document query itself is subject to document RLS and its ethical-wall policy.
  const result = await supabase.from('documents').select('id,matter_id')
    .eq('id', documentId).eq('firm_id', firmId).maybeSingle();
  fail(result.error);
  if (!result.data || (result.data.matter_id && result.data.matter_id !== matterId)) {
    throw new Error('Choose a document filed to this matter or a general firm document that you can access.');
  }
}

export const getMatterDisclosure = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => base.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    const db = context.supabase as any;
    const result = await db.from('matter_disclosure_items')
      .select('id,matter_id,title,description,source,status,requested_on,due_on,received_on,document_id,notes,created_at,updated_at')
      .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
      .order('requested_on', { ascending: false }).order('created_at', { ascending: false });
    fail(result.error);
    return result.data ?? [];
  });

export const createMatterDisclosure = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => base.extend({
    title: z.string().trim().min(1).max(200),
    description: clean(2000),
    source: z.enum(sources),
    requestedOn: z.string().date(),
    dueOn: optionalDate.optional(),
    receivedOn: optionalDate.optional(),
    status: z.enum(statuses),
    documentId: z.uuid().nullable().optional(),
    notes: clean(4000),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    if (data.dueOn && data.dueOn < data.requestedOn) throw new Error('The due date cannot be before the request date.');
    if (data.receivedOn && data.receivedOn < data.requestedOn) throw new Error('The received date cannot be before the request date.');
    await assertDisclosureDocument(context.supabase, data.firmId, data.matterId, data.documentId);
    const db = context.supabase as any;
    const result = await db.from('matter_disclosure_items').insert({
      firm_id: data.firmId, matter_id: data.matterId, title: data.title, description: data.description,
      source: data.source, requested_on: data.requestedOn, due_on: data.dueOn ?? null,
      received_on: data.receivedOn ?? null, status: data.status, document_id: data.documentId ?? null, notes: data.notes,
    }).select('id').single();
    fail(result.error);
    return result.data;
  });

export const updateMatterDisclosure = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => z.object({
    firmId: z.uuid(), id: z.uuid(), matterId: z.uuid(),
    status: z.enum(statuses).optional(), dueOn: optionalDate.optional(),
    receivedOn: optionalDate.optional(), documentId: z.uuid().nullable().optional(),
    notes: clean(4000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    await assertDisclosureDocument(context.supabase, data.firmId, data.matterId, data.documentId);
    const db = context.supabase as any;
    const current = await db.from('matter_disclosure_items').select('id,requested_on')
      .eq('id', data.id).eq('firm_id', data.firmId).eq('matter_id', data.matterId).maybeSingle();
    fail(current.error);
    if (!current.data) throw new Error('Disclosure record not found.');
    if (data.dueOn && data.dueOn < current.data.requested_on) throw new Error('The due date cannot be before the request date.');
    if (data.receivedOn && data.receivedOn < current.data.requested_on) throw new Error('The received date cannot be before the request date.');
    const patch: Record<string, unknown> = {};
    if (data.status !== undefined) patch['status'] = data.status;
    if (data.dueOn !== undefined) patch['due_on'] = data.dueOn;
    if (data.receivedOn !== undefined) patch['received_on'] = data.receivedOn;
    if (data.documentId !== undefined) patch['document_id'] = data.documentId;
    if (data.notes !== undefined) patch['notes'] = data.notes;
    if (!Object.keys(patch).length) throw new Error('Nothing to update.');
    const result = await db.from('matter_disclosure_items').update(patch)
      .eq('id', data.id).eq('firm_id', data.firmId).eq('matter_id', data.matterId).select('id').single();
    fail(result.error);
    return result.data;
  });

export const deleteMatterDisclosure = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => z.object({ firmId: z.uuid(), matterId: z.uuid(), id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    const db = context.supabase as any;
    const result = await db.from('matter_disclosure_items').delete()
      .eq('id', data.id).eq('firm_id', data.firmId).eq('matter_id', data.matterId).select('id');
    fail(result.error);
    if (!result.data?.length) throw new Error('Only owners and solicitors can delete a disclosure record.');
    return { id: data.id };
  });

/* eslint-disable @typescript-eslint/no-explicit-any -- Evidence tables are not yet represented in generated Supabase database types. */

import { registerTerm, evidenceFilter } from './register-search';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';

const base = z.object({ firmId: z.uuid(), matterId: z.uuid() });
const evidenceTypes = ['document','photograph','video','audio','physical','digital','forensic','other'] as const;
const custodyTypes = ['received','transferred','inspected','copied','stored','released','returned','other'] as const;
const clean = (max: number) => z.string().trim().max(max).transform(value => value || null);
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }

async function assertMatterAccess(supabase: any, firmId: string, matterId: string) {
  const [member, access] = await Promise.all([
    supabase.rpc('is_firm_member', { _firm: firmId }),
    supabase.rpc('can_access_matter', { _matter_id: matterId }),
  ]);
  fail(member.error); fail(access.error);
  if (!member.data || !access.data) throw new Error('Matter not found or you do not have permission to access it.');
}

async function assertEvidenceDocument(supabase: any, firmId: string, matterId: string, documentId: string | null | undefined) {
  if (!documentId) return;
  const result = await supabase.from('documents').select('id,matter_id')
    .eq('id', documentId).eq('firm_id', firmId).maybeSingle();
  fail(result.error);
  if (!result.data || (result.data.matter_id && result.data.matter_id !== matterId))
    throw new Error('Choose a document filed to this matter or a general firm document you can access.');
}

export const getMatterEvidence = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => base.extend({search:registerTerm,evidenceType:z.enum(evidenceTypes).optional(),offset:z.number().int().min(0).max(10000000).default(0)}).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    const db = context.supabase;
    let register = db.from('matter_evidence_items').select('id,exhibit_reference,title,evidence_type,source_name,source_reference,obtained_on,received_by,document_id,description,created_at,updated_at',{count:'exact'})
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId);
    if(data.evidenceType) register=register.eq('evidence_type',data.evidenceType);
    if(data.search) register=register.or(evidenceFilter(data.search));
    const [items, events] = await Promise.all([
      register.order('created_at', { ascending: false }).order('id',{ascending:false}).range(data.offset,data.offset+99),
      db.from('matter_evidence_custody_events').select('id,evidence_id,event_type,occurred_at,from_person,to_person,location,notes,created_at',{count:'exact'})
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId).order('occurred_at', { ascending: false }).order('id',{ascending:false}).limit(50),
    ]);
    fail(items.error); fail(events.error);
    if (items.count === null || events.count === null) throw new Error('Evidence register counts unavailable.');
    return { itemCount:items.count, eventCount:events.count, items: items.data ?? [], events: events.data ?? [] };
  });

export const createMatterEvidence = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => base.extend({
    title: z.string().trim().min(1).max(200), exhibitReference: clean(100),
    evidenceType: z.enum(evidenceTypes), sourceName: clean(200), sourceReference: clean(200),
    obtainedOn: z.string().date().nullable().optional(), documentId: z.uuid().nullable().optional(),
    description: clean(4000),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    await assertEvidenceDocument(context.supabase, data.firmId, data.matterId, data.documentId);
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await rpc('create_matter_evidence_with_receipt', {
      _firm_id: data.firmId,
      _matter_id: data.matterId,
      _title: data.title,
      _exhibit_reference: data.exhibitReference,
      _evidence_type: data.evidenceType,
      _source_name: data.sourceName,
      _source_reference: data.sourceReference,
      _obtained_on: data.obtainedOn ?? null,
      _document_id: data.documentId ?? null,
      _description: data.description,
    });
    fail(result.error);
    if (!result.data) throw new Error('Evidence item could not be created.');
    return { id: result.data };
  });

export const updateMatterEvidence = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => z.object({
    firmId: z.uuid(), matterId: z.uuid(), evidenceId: z.uuid(),
    exhibitReference: clean(100).optional(), title: z.string().trim().min(1).max(200).optional(),
    evidenceType: z.enum(evidenceTypes).optional(), sourceName: clean(200).optional(),
    sourceReference: clean(200).optional(), obtainedOn: z.string().date().nullable().optional(),
    documentId: z.uuid().nullable().optional(), description: clean(4000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    await assertEvidenceDocument(context.supabase, data.firmId, data.matterId, data.documentId);
    const patch: Record<string, unknown> = {};
    for (const [key, column] of Object.entries({
      title: 'title', exhibitReference: 'exhibit_reference', evidenceType: 'evidence_type',
      sourceName: 'source_name', sourceReference: 'source_reference', obtainedOn: 'obtained_on',
      documentId: 'document_id', description: 'description',
    })) if ((data as any)[key] !== undefined) patch[column] = (data as any)[key];
    if (!Object.keys(patch).length) throw new Error('Nothing to update.');
    const db = context.supabase as any;
    const result = await db.from('matter_evidence_items').update(patch)
      .eq('id', data.evidenceId).eq('firm_id', data.firmId).eq('matter_id', data.matterId).select('id').single();
    fail(result.error);
    return result.data;
  });

export const addEvidenceCustodyEvent = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => base.extend({
    evidenceId: z.uuid(), eventType: z.enum(custodyTypes), occurredAt: z.string().datetime(),
    fromPerson: clean(200), toPerson: clean(200), location: clean(300), notes: clean(4000),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    const db = context.supabase as any;
    const result = await db.from('matter_evidence_custody_events').insert({
      firm_id: data.firmId, matter_id: data.matterId, evidence_id: data.evidenceId,
      event_type: data.eventType, occurred_at: data.occurredAt, from_person: data.fromPerson,
      to_person: data.toPerson, location: data.location, notes: data.notes,
    }).select('id').single();
    fail(result.error);
    return result.data;
  });

export const getCustodyPage = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => base.extend({ evidenceId:z.uuid(), offset:z.number().int().min(0).max(10000000) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await assertMatterAccess(context.supabase, data.firmId, data.matterId);
    const item = await context.supabase.from('matter_evidence_items').select('id')
      .eq('firm_id', data.firmId).eq('matter_id', data.matterId).eq('id', data.evidenceId).maybeSingle();
    if (item.error || !item.data) throw new Error('Evidence item unavailable.');
    const result = await context.supabase.from('matter_evidence_custody_events')
      .select('id,event_type,occurred_at,from_person,to_person,location,notes', {count:'exact'})
      .eq('firm_id', data.firmId).eq('matter_id', data.matterId).eq('evidence_id', data.evidenceId)
      .order('occurred_at',{ascending:false}).order('id',{ascending:false}).range(data.offset,data.offset+49);
    if (result.error || result.count === null) throw new Error('Unable to load handling history.');
    return { records:result.data, total:result.count };
  });

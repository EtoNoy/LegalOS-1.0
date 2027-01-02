/* eslint-disable @typescript-eslint/no-explicit-any -- These legacy table queries use Supabase tables not yet represented in generated database types. */

import { upcomingCourtEvent, finderRequest, findMatters, profileRequest, matterPage, invoicePage } from './profile-page.server';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { loadFirmMemberDirectory } from '@/lib/legalos/member-directory';
import { buildSearchOrFilter, crmRegisterSearchFilter, nextMatterReference, normalizePracticeAreas, pipelineMatchesPracticeArea } from '@/lib/legalos/crm-utils';

const firmIdSchema = z.object({ firmId: z.uuid() });
const optionalEmail = z.union([z.literal(''), z.email()]).optional();
const clientFields = {
  name: z.string().trim().min(1, 'Client name is required').max(200),
  email: optionalEmail,
  phone: z.string().trim().max(50).optional(),
  client_type: z.enum(['individual', 'business']),
  status: z.enum(['active', 'inactive']),
};
const enquiryFields = {
  name: z.string().trim().min(1, 'Enquirer name is required').max(200),
  email: optionalEmail,
  phone: z.string().trim().max(50).optional(),
  practice_area: z.string().trim().max(120).optional(),
  message: z.string().trim().max(5000).optional(),
  status: z.enum(['new', 'contacted', 'consultation_booked', 'converted', 'declined']),
  lead_source: z.enum(['website', 'phone', 'email', 'referral', 'repeat_client', 'walk_in', 'other']).default('other'),
  referral_details: z.string().trim().max(500).optional(),
  urgency: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  conflict_check_status: z.enum(['not_started', 'in_progress', 'clear', 'potential_conflict', 'conflict']).default('not_started'),
  consultation_at: z.union([z.literal(''), z.iso.datetime({ offset: true })]).optional(),
  pipeline_id: z.uuid().optional(),
  pipeline_stage_id: z.uuid().optional(),
  assigned_to: z.union([z.uuid(), z.literal('')]).optional(),
  preferred_contact: z.enum(['unspecified','phone','email','sms','other']).optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  key_date: z.union([z.iso.date(), z.literal('')]).optional(),
  qualification_status: z.enum(['unassessed','needs_information','qualified','not_suitable']).optional(),
  qualification_notes: z.string().trim().max(2000).optional(),
};

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
function isMissingColumn(error: { code?: string; message: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST204' || error.code === '42703' || /column .* does not exist|could not find .* column|schema cache/i.test(error.message);
}

function isMissingRelation(error: { code?: string; message: string } | null, table: string) {
  if (!error) return false;
  const message = error.message.toLowerCase();
  return error.code === '42P01' || (error.code === 'PGRST205' && message.includes(table.toLowerCase())) || (message.includes('relation') && message.includes(table.toLowerCase()) && message.includes('does not exist'));
}

async function requireActiveFirm(context: { supabase: SupabaseClient<Database> }, firmId: string) {
  const access = await context.supabase.rpc('is_firm_member', { _firm: firmId });
  fail(access.error);
  if (!access.data) throw new Error('Your firm membership is no longer active.');
}

export const getCrmWorkspace = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ offset: z.number().int().min(0).max(10000000).default(0), limit: z.number().int().min(1).max(100).default(100), search: z.string().max(200).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const clientFilter = buildSearchOrFilter(['name', 'email', 'phone'], data.search ?? '');
    const enquiryFilter = buildSearchOrFilter(['name', 'email', 'phone', 'practice_area', 'message'], data.search ?? '');
    let clientQuery = context.supabase.from('clients').select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').eq('firm_id', data.firmId);
    if (clientFilter) clientQuery = clientQuery.or(clientFilter);
    let enquiryQuery = context.supabase.from('enquiries').select('id,firm_id,client_id,name,email,phone,practice_area,message,status,lead_source,referral_details,urgency,conflict_check_status,consultation_at,pipeline_id,pipeline_stage_id,assigned_to,stage_entered_at,closed_reason,hold_reason,review_at,preferred_contact,jurisdiction,key_date,qualification_status,qualification_notes,created_at,updated_at').eq('firm_id', data.firmId);
    if (enquiryFilter) enquiryQuery = enquiryQuery.or(enquiryFilter);
    const [clients, enquiries] = await Promise.all([
      clientQuery.order('created_at', { ascending: false }).order('id', { ascending: false }).range(data.offset, data.offset + data.limit - 1),
      enquiryQuery.order('created_at', { ascending: false }).order('id', { ascending: false }).range(data.offset, data.offset + data.limit - 1),
    ]);
    fail(clients.error);
    fail(enquiries.error);
    return { clients: clients.data ?? [], enquiries: enquiries.data ?? [] };
  });

// Filter and order before pagination, so a firm is not limited to records loaded by the browser.
const registerPageFields = {
  offset: z.number().int().min(0).max(10000000).default(0),
  limit: z.number().int().min(1).max(100).default(100),
  search: z.string().trim().max(200).refine(value => !/[\p{Cc}]/u.test(value)).default(''),
};
const registerSort = z.enum(['recent', 'oldest', 'name_asc', 'name_desc']);

export const getCrmClientRegister = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    ...registerPageFields,
    status: z.enum(['all', 'active', 'inactive']).default('all'),
    clientType: z.enum(['all', 'individual', 'business']).default('all'),
    sort: registerSort.default('recent'),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    let query = context.supabase.from('clients')
      .select('id,name,email,phone,client_type,status,created_at', { count: 'exact' })
      .eq('firm_id', data.firmId);
    const filter = crmRegisterSearchFilter(['name', 'email', 'phone'], data.search);
    if (filter) query = query.or(filter);
    if (data.status !== 'all') query = query.eq('status', data.status);
    if (data.clientType !== 'all') query = query.eq('client_type', data.clientType);
    const byName = data.sort === 'name_asc' || data.sort === 'name_desc';
    const result = await query.order(byName ? 'name' : 'created_at', { ascending: data.sort === 'name_asc' || data.sort === 'oldest' })
      .order('id').range(data.offset, data.offset + data.limit - 1);
    fail(result.error);
    return { records: result.data ?? [], total: result.count ?? 0, offset: data.offset };
  });

export const getCrmEnquiryRegister = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    ...registerPageFields,
    pipelineId: z.uuid(),
    stageId: z.union([z.uuid(), z.literal('all')]).default('all'),
    status: z.enum(['all', 'new', 'contacted', 'consultation_booked', 'converted', 'declined']).default('all'),
    practiceArea: z.string().trim().max(120).refine(value => !/[\p{Cc}]/u.test(value)).default(''),
    urgency: z.enum(['all', 'low', 'normal', 'high', 'urgent']).default('all'),
    conflict: z.enum(['all', 'not_started', 'in_progress', 'clear', 'potential_conflict', 'conflict']).default('all'),
    owner: z.union([z.uuid(), z.enum(['all', 'unassigned', 'mine'])]).default('all'),
    qualification: z.enum(['all','unassessed','needs_information','qualified','not_suitable']).default('all'),
    reviewDue: z.boolean().default(false),
    source: z.enum(['all', 'website', 'phone', 'email', 'referral', 'repeat_client', 'walk_in', 'other']).default('all'),
    view: z.enum(['all', 'follow_up', 'stale', 'consultations', 'closed', 'open']).default('all'),
    sort: z.enum(['recent', 'oldest', 'name_asc', 'name_desc', 'consultation']).default('oldest'),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    // The FK includes firm_id. The embedded task query uses the caller's task RLS,
    // never a service-role read. One earliest incomplete task per enquiry is enough.
    const columns = 'id,client_id,name,email,phone,practice_area,message,status,created_at,updated_at,lead_source,referral_details,urgency,conflict_check_status,consultation_at,pipeline_id,pipeline_stage_id,assigned_to,stage_entered_at,closed_reason,hold_reason,review_at,preferred_contact,jurisdiction,key_date,qualification_status,qualification_notes';
    const taskRelation = data.view === 'follow_up'
      ? 'next_follow_up:tasks!tasks_enquiry_id_firm_id_fkey!inner(id,due_at)'
      : 'next_follow_up:tasks!tasks_enquiry_id_firm_id_fkey(id,due_at)';
    let query = context.supabase.from('enquiries')
      .select(`${columns},${taskRelation}`, { count: 'exact' })
      .eq('firm_id', data.firmId).eq('pipeline_id', data.pipelineId)
      .eq('next_follow_up.completed', false);
    const now = new Date();
    const filter = crmRegisterSearchFilter(['name', 'email', 'phone', 'practice_area', 'message'], data.search);
    if (filter) query = query.or(filter);
    if (data.stageId !== 'all') query = query.eq('pipeline_stage_id', data.stageId);
    if (data.status !== 'all') query = query.eq('status', data.status);
    if (data.practiceArea.trim()) {
      query = query.filter('practice_area', 'imatch', '***=' + data.practiceArea.trim());
    }
    if (data.urgency !== 'all') query = query.eq('urgency', data.urgency);
    if (data.conflict !== 'all') query = query.eq('conflict_check_status', data.conflict);
    if (data.source !== 'all') query = query.eq('lead_source', data.source);
    if (data.owner === 'unassigned') query = query.is('assigned_to', null);
    else if (data.owner !== 'all') query = query.eq('assigned_to', data.owner === 'mine' ? context.userId : data.owner);
    if (data.qualification !== 'all') query = query.eq('qualification_status', data.qualification);
    if (data.reviewDue) query = query.not('status', 'in', '(converted,declined)').lte('review_at', now.toISOString());
    if (data.view === 'closed') query = query.in('status', ['converted', 'declined']);
    if (['open', 'follow_up', 'stale', 'consultations'].includes(data.view)) query = query.not('status', 'in', '(converted,declined)');
    if (data.view === 'follow_up') query = query.lte('next_follow_up.due_at', now.toISOString());
    if (data.view === 'stale') query = query.lte('created_at', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString());
    if (data.view === 'consultations') query = query.gte('consultation_at', now.toISOString());
    const byName = data.sort === 'name_asc' || data.sort === 'name_desc';
    const result = await query
      .order('due_at', { referencedTable: 'next_follow_up', ascending: true, nullsFirst: false })
      .order('id', { referencedTable: 'next_follow_up' })
      .limit(1, { referencedTable: 'next_follow_up' })
      .order(byName ? 'name' : data.sort === 'consultation' ? 'consultation_at' : 'created_at', {
        ascending: data.sort !== 'recent' && data.sort !== 'name_desc', nullsFirst: false,
      }).order('id').range(data.offset, data.offset + data.limit - 1);
    fail(result.error);
    // The select is dynamic only to choose left versus inner embedding; its shape is identical.
    type Record = Pick<Database['public']['Tables']['enquiries']['Row'],
      'id' | 'client_id' | 'name' | 'email' | 'phone' | 'practice_area' | 'message' | 'status' | 'created_at' | 'updated_at' |
      'lead_source' | 'referral_details' | 'urgency' | 'conflict_check_status' | 'consultation_at' | 'pipeline_id' | 'pipeline_stage_id' | 'assigned_to' | 'stage_entered_at' | 'closed_reason' | 'hold_reason' | 'review_at' | 'preferred_contact' | 'jurisdiction' | 'key_date' | 'qualification_status' | 'qualification_notes'> & { next_follow_up: { id: string; due_at: string | null }[] };
    return { records: (result.data ?? []) as unknown as Record[], total: result.count ?? 0, offset: data.offset };
  });

/** Quick-view totals are computed for the entire selected pipeline, independently of the current page. */
export const getCrmPipelineQuickCounts = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ pipelineId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const now = new Date();
    const base = () => context.supabase.from('enquiries').select('id', { count: 'exact', head: true })
      .eq('firm_id', data.firmId).eq('pipeline_id', data.pipelineId);
    const open = () => base().not('status', 'in', '(converted,declined)');
    const due = context.supabase.from('enquiries')
      .select('id,due_tasks:tasks!tasks_enquiry_id_firm_id_fkey!inner(id)', { count: 'exact', head: true })
      .eq('firm_id', data.firmId).eq('pipeline_id', data.pipelineId).not('status', 'in', '(converted,declined)')
      .eq('due_tasks.completed', false).lte('due_tasks.due_at', now.toISOString());
    const [all, active, followUp, stale, consultations, closed] = await Promise.all([
      base(), open(), due, open().lte('created_at', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString()),
      open().gte('consultation_at', now.toISOString()), base().in('status', ['converted', 'declined']),
    ]);
    for (const result of [all, active, followUp, stale, consultations, closed]) fail(result.error);
    return { all: all.count ?? 0, open: active.count ?? 0, follow_up: followUp.count ?? 0,
      stale: stale.count ?? 0, consultations: consultations.count ?? 0, closed: closed.count ?? 0 };
  });

/** The client Documents tab uses the same RLS-protected, keyset-paginated register as Document Centre.
 * Do not fall back to a firm-wide search if the client-filtered RPC is unavailable. */
export const getCrmClientDocumentRegister = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    clientId: z.uuid(),
    search: z.string().trim().max(100).default(''),
    before: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() }).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const client = await context.supabase.from('clients').select('id')
      .eq('firm_id', data.firmId).eq('id', data.clientId).maybeSingle();
    fail(client.error);
    if (!client.data) throw new Error('Client not found in this firm.');
    const result = await context.supabase.rpc('document_register_page', {
      _firm_id: data.firmId, _search: data.search, _limit: 50,
      ...(data.before ? { _before_created_at: data.before.createdAt, _before_id: data.before.id } : {}),
      _filters: { clientId: data.clientId, quickView: 'all', filingScope: 'all', folderId: '', matterId: '', status: 'all', category: 'all', categoryGroup: 'All documents', days: 'all' },
    });
    fail(result.error);
    const payload = z.object({
      total: z.number().int().nonnegative(),
      records: z.array(z.object({
        id: z.uuid(), name: z.string(), category: z.string().nullable(), status: z.string(),
        created_at: z.string(), client_id: z.uuid().nullable(), matter_id: z.uuid().nullable(),
        matter_client_id: z.uuid().nullable(), matter_exists: z.boolean(),
      })),
      nextCursor: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() }).nullable(),
    }).parse(result.data);
    if (payload.records.some(record => (record.client_id ?? record.matter_client_id) !== data.clientId)) {
      throw new Error('The document register returned a record outside the selected client.');
    }
    return payload;
  });

/** Show the original intake records on the client profile without recreating them. */
export const getCrmClientEnquiryHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    clientId: z.uuid(), offset: z.number().int().min(0).max(10000000).default(0),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const client = await context.supabase.from('clients').select('id')
      .eq('firm_id', data.firmId).eq('id', data.clientId).maybeSingle();
    fail(client.error);
    if (!client.data) throw new Error('Client not found in this firm.');
    const result = await context.supabase.from('enquiries')
      .select('id,name,practice_area,lead_source,status,conflict_check_status,created_at,assigned_to', { count: 'exact' })
      .eq('firm_id', data.firmId).eq('client_id', data.clientId)
      .order('created_at', { ascending: false }).order('id').range(data.offset, data.offset + 9);
    fail(result.error);
    return { records: result.data ?? [], total: result.count ?? 0, offset: data.offset };
  });

export const createCrmClient = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend(clientFields).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('clients').insert({
      firm_id: data.firmId,
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      client_type: data.client_type,
      status: data.status,
      created_by: context.userId,
    }).select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').single();
    fail(result.error);
    return result.data;
  });

export const updateCrmClient = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ id: z.uuid(), ...clientFields }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('clients').update({
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      client_type: data.client_type,
      status: data.status,
    }).eq('id', data.id).eq('firm_id', data.firmId)
      .select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Client not found or you do not have permission to update it.');
    return result.data;
  });

export const createCrmEnquiry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend(enquiryFields).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    if (data.status === 'converted') throw new Error('Create the enquiry first, then use the conversion workflow to link a client.');
    const pipelinesResult = await context.supabase.from('crm_pipelines')
      .select('id,applies_to_practice_areas,is_default')
      .eq('firm_id', data.firmId).eq('is_active', true);
    fail(pipelinesResult.error);
    const availablePipelines = pipelinesResult.data ?? [];
    const chosenPipeline = data.pipeline_id
      ? availablePipelines.find(pipeline => pipeline.id === data.pipeline_id)
      : availablePipelines.find(pipeline => pipeline.applies_to_practice_areas.length > 0 && pipelineMatchesPracticeArea(data.practice_area, pipeline.applies_to_practice_areas))
        ?? availablePipelines.find(pipeline => pipeline.is_default);
    if (!chosenPipeline) throw new Error('Choose an active pipeline for this enquiry, or ask a firm owner to configure one.');
    const entryStage = await context.supabase.from('crm_pipeline_stages')
      .select('id').eq('firm_id', data.firmId).eq('pipeline_id', chosenPipeline.id)
      .eq('is_entry_stage', true).maybeSingle();
    fail(entryStage.error);
    if (!entryStage.data) throw new Error('The selected pipeline does not have a starting stage. Ask a firm owner to correct its configuration.');
    const assignedTo = data.assigned_to === undefined ? context.userId : (data.assigned_to || null);
    if (assignedTo) {
      const member = await context.supabase.from('firm_memberships').select('user_id')
        .eq('firm_id', data.firmId).eq('user_id', assignedTo).eq('status', 'active').maybeSingle();
      fail(member.error);
      if (!member.data) throw new Error('The selected enquiry owner is not an active member of this firm.');
    }
    const result = await context.supabase.from('enquiries').insert({
      firm_id: data.firmId,
      assigned_to: assignedTo,
      pipeline_id: chosenPipeline.id,
      pipeline_stage_id: entryStage.data.id,
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      practice_area: data.practice_area || null,
      message: data.message || null,
      status: data.status,
      lead_source: data.lead_source,
      referral_details: data.referral_details || null,
      urgency: data.urgency,
      conflict_check_status: data.conflict_check_status,
      consultation_at: data.consultation_at || null,
      preferred_contact: data.preferred_contact ?? 'unspecified', jurisdiction: data.jurisdiction || null,
      key_date: data.key_date || null, qualification_status: data.qualification_status ?? 'unassessed', qualification_notes: data.qualification_notes || null,
    }).select('id,firm_id,name,email,phone,practice_area,message,status,lead_source,referral_details,urgency,conflict_check_status,consultation_at,pipeline_id,pipeline_stage_id,assigned_to,stage_entered_at,closed_reason,hold_reason,review_at,preferred_contact,jurisdiction,key_date,qualification_status,qualification_notes,created_at,updated_at').single();
    fail(result.error);
    return result.data;
  });

export const updateCrmEnquiry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ id: z.uuid(), expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(), ...enquiryFields }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const current = await context.supabase.from('enquiries').select('id,status,client_id,updated_at,pipeline_stage_id')
      .eq('id', data.id).eq('firm_id', data.firmId).maybeSingle();
    fail(current.error);
    if (!current.data) throw new Error('Enquiry not found in this firm.');
    if (data.expectedUpdatedAt && data.expectedUpdatedAt !== current.data.updated_at) {
      throw new Error('This enquiry changed since you opened it. Close and reopen it before saving.');
    }
    if (data.status === 'converted' && current.data.status !== 'converted') throw new Error('Use the Convert action to create or link a client before marking an enquiry converted.');
    if ((current.data.status === 'converted' || current.data.client_id) && data.status !== 'converted') {
      throw new Error('A converted enquiry must retain its client relationship and successful outcome.');
    }
    const updateValues: Database['public']['Tables']['enquiries']['Update'] = {
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      practice_area: data.practice_area || null,
      message: data.message || null,
      status: data.status,
      lead_source: data.lead_source,
      referral_details: data.referral_details || null,
      urgency: data.urgency,
      conflict_check_status: data.conflict_check_status,
      consultation_at: data.consultation_at || null,
    };
    if (data.preferred_contact !== undefined) updateValues.preferred_contact = data.preferred_contact;
    if (data.jurisdiction !== undefined) updateValues.jurisdiction = data.jurisdiction || null;
    if (data.key_date !== undefined) updateValues.key_date = data.key_date || null;
    if (data.qualification_status !== undefined) updateValues.qualification_status = data.qualification_status;
    if (data.qualification_notes !== undefined) updateValues.qualification_notes = data.qualification_notes || null;
    if (data.assigned_to !== undefined) {
      const assignedTo = data.assigned_to || null;
      if (assignedTo) {
        const member = await context.supabase.from('firm_memberships').select('user_id')
          .eq('firm_id', data.firmId).eq('user_id', assignedTo).eq('status', 'active').maybeSingle();
        fail(member.error);
        if (!member.data) throw new Error('The selected enquiry owner is not an active member of this firm.');
      }
      updateValues.assigned_to = assignedTo;
    }
    if (data.pipeline_id || data.pipeline_stage_id) {
      if (!data.pipeline_id || !data.pipeline_stage_id) throw new Error('Choose both a pipeline and a stage.');
      const stage = await context.supabase.from('crm_pipeline_stages').select('id,stage_type')
        .eq('id', data.pipeline_stage_id).eq('pipeline_id', data.pipeline_id).eq('firm_id', data.firmId).maybeSingle();
      fail(stage.error);
      if (!stage.data) throw new Error('That stage does not belong to the selected firm pipeline.');
      if (stage.data.stage_type === 'won' && data.status !== 'converted') throw new Error('Convert the enquiry before moving it to a successful outcome stage.');
      if ((current.data.client_id || current.data.status === 'converted') && data.pipeline_stage_id !== current.data.pipeline_stage_id && stage.data.stage_type !== 'won') throw new Error('Converted enquiries must remain in a successful outcome stage.');
      updateValues.pipeline_id = data.pipeline_id;
      updateValues.pipeline_stage_id = data.pipeline_stage_id;
    }
    const result = await context.supabase.from('enquiries').update(updateValues)
      .eq('id', data.id).eq('firm_id', data.firmId).eq('updated_at', current.data.updated_at)
      .select('id,firm_id,name,email,phone,practice_area,message,status,lead_source,referral_details,urgency,conflict_check_status,consultation_at,pipeline_id,pipeline_stage_id,assigned_to,stage_entered_at,closed_reason,hold_reason,review_at,preferred_contact,jurisdiction,key_date,qualification_status,qualification_notes,created_at,updated_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The enquiry changed or access was lost. Reopen it before saving.');
    return result.data;
  });



// Targeted mutations avoid resending stale contact details, notes or conflict outcomes.
export const assignCrmEnquiry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    enquiryId: z.uuid(), assignedTo: z.union([z.uuid(), z.literal('')]),
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    if (data.assignedTo) {
      const member = await context.supabase.from('firm_memberships').select('user_id')
        .eq('firm_id', data.firmId).eq('user_id', data.assignedTo).eq('status', 'active').maybeSingle();
      fail(member.error);
      if (!member.data) throw new Error('Choose an active member of this firm.');
    }
    const result = await context.supabase.from('enquiries').update({ assigned_to: data.assignedTo || null })
      .eq('firm_id', data.firmId).eq('id', data.enquiryId).eq('updated_at', data.expectedUpdatedAt)
      .select('id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The enquiry changed or access was lost. Refresh and try again.');
    return result.data;
  });

export const markCrmEnquiryContacted = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ enquiryId: z.uuid(), expectedUpdatedAt: z.iso.datetime({ offset: true }) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('enquiries').update({ status: 'contacted' })
      .eq('firm_id', data.firmId).eq('id', data.enquiryId).eq('status', 'new').is('client_id', null).eq('updated_at', data.expectedUpdatedAt)
      .select('id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The enquiry changed or is no longer new. Refresh and try again.');
    return result.data;
  });

export const getMatterCreationClients = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ offset: z.number().int().min(0), search: z.string().trim().max(200).refine(value => !/[\p{Cc}]/u.test(value)) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    let clients = context.supabase.from('clients').select('id,name,email').eq('firm_id', data.firmId);
    const filter = crmRegisterSearchFilter(['name', 'email', 'phone'], data.search);
    if (filter) clients = clients.or(filter);
    const result = await clients.order('name').order('id').range(data.offset, data.offset + 49);
    fail(result.error);
    return result.data ?? [];
  });

export const getExistingClientMatters = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ clientId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('matters').select('id,title,reference,status')
      .eq('firm_id', data.firmId).eq('client_id', data.clientId)
      .order('created_at', { ascending: false }).order('id').limit(50);
    fail(result.error);
    return result.data ?? [];
  });

export const getAccessibleMatter = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('matters').select('id,client_id')
      .eq('firm_id', data.firmId).eq('id', data.id).maybeSingle();
    fail(result.error);
    return result.data;
  });

export const getAccessibleEnquiry = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('enquiries').select('id,firm_id,client_id,name,email,phone,practice_area,message,status,lead_source,referral_details,urgency,conflict_check_status,consultation_at,pipeline_id,pipeline_stage_id,assigned_to,stage_entered_at,closed_reason,hold_reason,review_at,preferred_contact,jurisdiction,key_date,qualification_status,qualification_notes,created_at,updated_at')
      .eq('firm_id', data.firmId).eq('id', data.id).maybeSingle();
    fail(result.error);
    return result.data;
  });

export const getAccessibleTask = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('tasks').select('id,matter_id,enquiry_id,title,due_at,assignee_id,completed,completed_at,created_at,updated_at')
      .eq('firm_id', data.firmId).eq('id', data.id).maybeSingle();
    fail(result.error);
    return result.data;
  });

const clientActivityPageInput = firmIdSchema.extend({
  clientId: z.uuid(),
  matterId: z.uuid().optional(),
  offset: z.number().int().min(0).max(10000000).default(0),
  limit: z.number().int().min(1).max(100).default(100),
  search: z.string().trim().max(200).refine(value => !/[\p{Cc}]/u.test(value)).default(''),
  channel: z.enum(['all', 'internal_note', 'email', 'phone', 'meeting', 'other']).default('all'),
});

export const getClientActivityPage = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => clientActivityPageInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const client = await context.supabase.from('clients').select('id')
      .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(client.error);
    if (!client.data) throw new Error('Client not found or you do not have permission to view it.');
    if (data.matterId) {
      const matter = await context.supabase.from('matters').select('id')
        .eq('firm_id', data.firmId).eq('client_id', data.clientId).eq('id', data.matterId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Matter not found or you do not have permission to view it.');
    }
    const records = context.supabase.from('communications')
      .select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at', { count: 'exact' })
      .eq('firm_id', data.firmId).eq('client_id', data.clientId);
    if (data.matterId) records.eq('matter_id', data.matterId);
    if (data.channel !== 'all') records.eq('channel', data.channel);
    const filter = crmRegisterSearchFilter(['subject', 'body', 'channel', 'direction'], data.search);
    if (filter) records.or(filter);
    const result = await records
      .order('occurred_at', { ascending: false }).order('id', { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    fail(result.error);
    return { records: result.data ?? [], total: result.count ?? 0, offset: data.offset, limit: data.limit };
  });

export const getClientProfile = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => profileRequest.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const clientResult = await context.supabase.from('clients')
      .select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at')
      .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(clientResult.error);
    if (!clientResult.data) throw new Error('Client not found or you do not have permission to view it.');
    const [mattersResult, communicationsResult, membersResult] = await Promise.all([
      matterPage(context.supabase, data),
      context.supabase.from('communications')
        .select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at', { count: 'exact' })
        .eq('firm_id', data.firmId).eq('client_id', data.clientId)
        .match(data.matterId ? { matter_id: data.matterId } : {})
        .order('occurred_at', { ascending: false }).limit(200),
      loadFirmMemberDirectory(context.supabase, data.firmId),
    ]);
    fail(mattersResult.error);
    fail(communicationsResult.error);
    const members = membersResult;
    const matters = mattersResult.data ?? [];
    if (data.matterId && !matters.length) throw new Error('Matter unavailable for this client or your access has changed.');
    const matterIds = matters.map((matter) => matter.id);
    const checkedAt = new Date().toISOString();
    const nextEvent = data.matterId ? await upcomingCourtEvent(context.supabase, data.firmId, data.matterId, checkedAt) : null;
    if (nextEvent?.error) fail(nextEvent.error);
    const partialRegisters: string[] = [];
    let documentCount = 0;
    let taskCount = 0;
    let eventCount = 0;
    let matterEvents: Array<{id:string;matter_id:string;title:string;kind:string;starts_at:string;ends_at:string|null;court:string|null;location:string|null;status:string;outcome:string|null}> = [];
    if (matterIds.length) {
      const eventResult = await context.supabase.from('matter_events')
        .select('id,matter_id,title,kind,starts_at,ends_at,court,location,status,outcome', { count: 'exact' })
        .eq('firm_id', data.firmId).in('matter_id', matterIds)
        .order('starts_at', { ascending: false }).order('id', { ascending: false }).limit(200);
      fail(eventResult.error);
      eventCount = eventResult.count ?? eventResult.data?.length ?? 0;
      matterEvents = eventResult.data ?? [];
    }
    let documents: Array<{id:string;firm_id:string;matter_id:string|null;name:string;category:string|null;status:string;storage_path:string|null;created_at:string}> = [];
    if (matterIds.length) {
      const documentsResult = await context.supabase.from('documents')
        .select('id,firm_id,matter_id,name,category,status,storage_path,created_at', { count: 'exact' })
        .eq('firm_id', data.firmId).in('matter_id', matterIds)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(data.documentOffset, data.documentOffset + 199);
      fail(documentsResult.error);
      documentCount = documentsResult.count ?? documentsResult.data?.length ?? 0;
      documents = documentsResult.data ?? [];
    }
    let tasks: Array<{id:string;firm_id:string;matter_id:string|null;title:string;due_at:string|null;assignee_id:string|null;completed:boolean;completed_at:string|null;updated_at:string;created_at:string}> = [];
    if (matterIds.length) {
      const taskResult = await context.supabase.from('tasks')
        .select('id,firm_id,matter_id,title,due_at,assignee_id,completed,completed_at,created_at,updated_at', { count: 'exact' })
        .eq('firm_id', data.firmId).in('matter_id', matterIds)
        .order('due_at', { ascending: true }).order('id', { ascending: false }).range(data.taskOffset, data.taskOffset + 199);
      fail(taskResult.error);
      taskCount = taskResult.count ?? taskResult.data?.length ?? 0;
      tasks = (taskResult.data ?? []) as unknown as typeof tasks;
    }
    let disclosureItems: Array<{id:string;matter_id:string;title:string;source:string;status:string;requested_on:string;due_on:string|null;received_on:string|null;document_id:string|null;created_at:string}> = [];
    let evidenceItems: Array<{id:string;matter_id:string;title:string;exhibit_reference:string|null;evidence_type:string;obtained_on:string|null;document_id:string|null;created_at:string}> = [];
    let evidenceCustodyEvents: Array<{id:string;matter_id:string;evidence_id:string;event_type:string;occurred_at:string;to_person:string|null;location:string|null;notes:string|null}> = [];
    let matterParties: Array<{id:string;matter_id:string;name:string;role:string;notes:string|null;email:string|null;phone:string|null}> = [];
    let preparationAvailability = { disclosure: true, evidence: true, custody: true, parties: true, partyContactDetails: true };
    if (matterIds.length) {
      const recordsDb = context.supabase as any;
      const [disclosureResult, evidenceResult, custodyResult, partiesResult] = await Promise.all([
        recordsDb.from('matter_disclosure_items')
          .select('id,matter_id,title,source,status,requested_on,due_on,received_on,document_id,created_at')
          .eq('firm_id', data.firmId).in('matter_id', matterIds)
          .order('created_at', { ascending: false }).order('id').limit(301),
        recordsDb.from('matter_evidence_items')
          .select('id,matter_id,title,exhibit_reference,evidence_type,obtained_on,document_id,created_at')
          .eq('firm_id', data.firmId).in('matter_id', matterIds)
          .order('created_at', { ascending: false }).order('id').limit(301),
        recordsDb.from('matter_evidence_custody_events')
          .select('id,matter_id,evidence_id,event_type,occurred_at,to_person,location,notes')
          .eq('firm_id', data.firmId).in('matter_id', matterIds)
          .order('occurred_at', { ascending: false }).order('id').limit(501),
        recordsDb.from('matter_parties')
          .select('id,matter_id,name,role,notes,email,phone')
          .eq('firm_id', data.firmId).in('matter_id', matterIds)
          .order('created_at', { ascending: false }).order('id').limit(301),
      ]);
      let availablePartiesResult = partiesResult;
      if (isMissingColumn(partiesResult.error)) {
        availablePartiesResult = await recordsDb.from('matter_parties')
          .select('id,matter_id,name,role,notes')
          .eq('firm_id', data.firmId).in('matter_id', matterIds)
          .order('created_at', { ascending: false }).order('id').limit(301);
      }
      preparationAvailability = {
        disclosure: !isMissingRelation(disclosureResult.error, 'matter_disclosure_items'),
        evidence: !isMissingRelation(evidenceResult.error, 'matter_evidence_items'),
        custody: !isMissingRelation(custodyResult.error, 'matter_evidence_custody_events'),
        parties: !isMissingRelation(partiesResult.error, 'matter_parties'),
        partyContactDetails: !isMissingColumn(partiesResult.error),
      };
      if (disclosureResult.error && preparationAvailability.disclosure) fail(disclosureResult.error);
      if (evidenceResult.error && preparationAvailability.evidence) fail(evidenceResult.error);
      if (custodyResult.error && preparationAvailability.custody) fail(custodyResult.error);
      if (partiesResult.error && preparationAvailability.parties && !isMissingColumn(partiesResult.error)) fail(partiesResult.error);
      if (availablePartiesResult.error && preparationAvailability.parties) fail(availablePartiesResult.error);
      if (disclosureResult.data?.length > 300) partialRegisters.push('disclosure');
      if (evidenceResult.data?.length > 300) partialRegisters.push('evidence');
      if (availablePartiesResult.data?.length > 300) partialRegisters.push('people');
      if (custodyResult.data?.length > 500) partialRegisters.push('custody');
      disclosureItems = disclosureResult.data?.slice(0, 300) ?? [];
      evidenceItems = evidenceResult.data?.slice(0, 300) ?? [];
      evidenceCustodyEvents = custodyResult.data?.slice(0, 500) ?? [];
      matterParties = (availablePartiesResult.data?.slice(0, 300) ?? []).map((person: { email?: string | null; phone?: string | null }) => ({ ...person, email: person.email ?? null, phone: person.phone ?? null }));
    }
    const canViewBilling = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner', 'solicitor'] });
    fail(canViewBilling.error);
    let invoiceCount = 0;
    let paymentCount = 0;
    let invoices: Array<{id:string;firm_id:string;matter_id:string|null;number:string;amount_cents:number;currency:string;status:string;due_on:string|null;created_at:string}> = [];
    let payments: Array<{id:string;firm_id:string;invoice_id:string;amount_cents:number;method:string|null;paid_on:string;created_at:string}> = [];
    if (canViewBilling.data) {
      const invoiceResult = await invoicePage(context.supabase, data, matterIds);
      fail(invoiceResult.error);
      invoices = invoiceResult.data ?? [];
      invoiceCount = invoiceResult.count ?? invoices.length;
      const invoiceIds = invoices.map(invoice => invoice.id);
      if (invoiceIds.length) {
        const paymentResult = await context.supabase.from('payments')
          .select('id,firm_id,invoice_id,amount_cents,method,paid_on,created_at', { count: 'exact' })
          .eq('firm_id', data.firmId).in('invoice_id', invoiceIds)
          .order('paid_on', { ascending: false }).order('id', { ascending: false }).limit(500);
        fail(paymentResult.error);
        payments = paymentResult.data ?? [];
        paymentCount = paymentResult.count ?? payments.length;
      }
    }
    let timeEntries: Array<{ id: string; firm_id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string; updated_at: string }> = [];
    if (matterIds.length) {
      const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      const timeResult = await rpc('get_matter_time_entries', { _firm_id: data.firmId, _matter_ids: matterIds });
      fail(timeResult.error);
      timeEntries = Array.isArray(timeResult.data) ? timeResult.data as typeof timeEntries : [];
    }
    return { client: clientResult.data, matters, communications: communicationsResult.data ?? [], communicationCount: communicationsResult.count ?? 0, matterEvents, eventCount, checkedAt, nextCourtEvent: nextEvent?.data ?? null, partialRegisters, tasks, taskCount, documents, documentCount, disclosureItems, evidenceItems, evidenceCustodyEvents, matterParties, preparationAvailability, members, invoices, payments, invoiceCount, paymentCount, matterCount: mattersResult.count ?? matters.length, timeEntries };
  });

export const addMatterTimeEntry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    matterId: z.uuid(),
    description: z.string().trim().min(1).max(1000),
    durationMinutes: z.number().int().min(1).max(1440),
    workDate: z.iso.date(),
    billable: z.boolean().default(true),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('record_matter_time_entry', {
      _firm_id: data.firmId, _matter_id: data.matterId, _description: data.description,
      _duration_minutes: data.durationMinutes, _work_date: data.workDate, _billable: data.billable,
    });
    fail(result.error);
    return result.data as { id: string; firm_id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string; updated_at: string };
  });

export const updateMatterTimeEntry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    entryId: z.uuid(),
    matterId: z.uuid(),
    description: z.string().trim().min(1).max(1000),
    durationMinutes: z.number().int().min(1).max(1440),
    workDate: z.iso.date(),
    billable: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('update_matter_time_entry', {
      _firm_id: data.firmId, _entry_id: data.entryId, _matter_id: data.matterId,
      _description: data.description, _duration_minutes: data.durationMinutes,
      _work_date: data.workDate, _billable: data.billable,
    });
    fail(result.error);
    return result.data as { id: string; firm_id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string; updated_at: string };
  });

export const deleteMatterTimeEntry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ entryId: z.uuid(), matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('delete_matter_time_entry', {
      _firm_id: data.firmId, _entry_id: data.entryId, _matter_id: data.matterId,
    });
    fail(result.error);
    return { id: result.data as string };
  });

const activityInput = firmIdSchema.extend({
  clientId: z.uuid(),
  matterId: z.union([z.uuid(), z.literal('')]).optional(),
  channel: z.enum(['internal_note', 'email', 'phone', 'meeting', 'other']),
  direction: z.enum(['inbound', 'outbound']).optional(),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1, 'Add some details before saving.').max(10000),
  occurredAt: z.iso.datetime().optional(),
});

export const addClientActivity = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => activityInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const client = await context.supabase.from('clients').select('id')
      .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(client.error);
    if (!client.data) throw new Error('Client not found in this firm.');
    if (data.matterId) {
      const matter = await context.supabase.from('matters').select('id')
        .eq('id', data.matterId).eq('client_id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Choose a matter belonging to this client.');
    }
    const result = await context.supabase.from('communications').insert({
      firm_id: data.firmId,
      client_id: data.clientId,
      matter_id: data.matterId || null,
      channel: data.channel,
      direction: data.channel === 'internal_note' ? 'internal' : (data.direction ?? 'outbound'),
      subject: data.subject || null,
      body: data.body,
      occurred_at: data.occurredAt || new Date().toISOString(),
    }).select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at').single();
    fail(result.error);
    return result.data;
  });

const followUpInput = firmIdSchema.extend({
  clientId: z.uuid(),
  matterId: z.union([z.uuid(), z.literal('')]),
  title: z.string().trim().min(1).max(200),
  dueAt: z.iso.datetime(),
  assigneeId: z.uuid().optional(),
});

export const addClientFollowUp = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => followUpInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    if (data.matterId) {
      const matter = await context.supabase.from('matters').select('id')
        .eq('id', data.matterId).eq('client_id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Choose a matter belonging to this client.');
    } else {
      const client = await context.supabase.from('clients').select('id')
        .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
      fail(client.error);
      if (!client.data) throw new Error('Client not found in this firm.');
    }
    const assigneeId = data.assigneeId ?? context.userId;
    const assignee = await context.supabase.from('firm_memberships').select('user_id').eq('firm_id', data.firmId)
      .eq('user_id', assigneeId).eq('status', 'active').maybeSingle();
    fail(assignee.error);
    if (!assignee.data) throw new Error('Choose an active firm member for this follow-up.');
    const result = await context.supabase.from('tasks').insert({
      firm_id: data.firmId, matter_id: data.matterId || null, ...(data.matterId ? {} : { client_id: data.clientId }), title: data.title,
      due_at: data.dueAt, assignee_id: assigneeId, created_by: context.userId,
    }).select('id,firm_id,matter_id,title,due_at,completed,created_at').single();
    fail(result.error);
    return result.data;
  });

export const getCrmClientFollowUpPage = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({clientId:z.uuid(),offset:z.number().int().min(0).max(10000000).default(0)}).parse(input))
  .handler(async ({data,context}) => {
    setResponseHeader('Cache-Control','private, no-store');
    const result = await context.supabase.rpc('crm_client_followups_page',{_firm_id:data.firmId,_client_id:data.clientId,_offset:data.offset,_limit:50});
    fail(result.error);
    return z.object({total:z.number().int().nonnegative(),open:z.number().int().nonnegative(),overdue:z.number().int().nonnegative(),offset:z.number().int(),
      records:z.array(z.object({id:z.uuid(),title:z.string(),matter_id:z.uuid().nullable(),client_id:z.uuid().nullable(),matter_title:z.string().nullable(),
        due_at:z.string().nullable(),completed:z.boolean(),updated_at:z.string(),assignee_id:z.uuid().nullable()})),
    }).parse(result.data);
  });

export const setClientFollowUpCompleted = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ taskId: z.uuid(), completed: z.boolean(), expectedUpdatedAt: z.iso.datetime({ offset: true }) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const write = context.supabase.from('tasks').update({ completed: data.completed })
      .eq('id', data.taskId).eq('firm_id', data.firmId)
      .eq('updated_at', data.expectedUpdatedAt);
    const result = await write.select('id,firm_id,matter_id,title,due_at,completed,created_at,updated_at,assignee_id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The task changed or is no longer available. Refresh and review it before retrying.');
    return result.data;
  });


const matterInput = firmIdSchema.extend({
  clientId: z.uuid(),
  title: z.string().trim().min(1, 'Matter title is required').max(200),
  reference: z.string().trim().max(80).optional(),
  practiceArea: z.string().trim().max(120).optional(),
  status: z.enum(['new', 'in_progress', 'awaiting_client', 'in_review', 'closed']),
  responsibleUserId: z.union([z.uuid(), z.literal('')]).optional(),
  openedOn: z.iso.date().optional(),
  court: z.string().trim().max(200).optional(),
  charges: z.string().trim().max(4000).optional(),
  bailStatus: z.enum(['n/a','bail','remand','none']).optional(),
  legalAidStatus: z.enum(['none','applied','granted','refused']).optional(),
  legalAidReference: z.string().trim().max(120).optional(),
  confirmExistingMatter: z.boolean().default(false),
});

export const createClientMatter = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => matterInput.parse(input))
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc('has_firm_role', {
      _firm: data.firmId, _roles: ['owner', 'solicitor'],
    });
    fail(permission.error);
    if (!permission.data) throw new Error('Only firm owners and solicitors can open matters.');
    const client = await context.supabase.from('clients').select('id')
      .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(client.error);
    if (!client.data) throw new Error('Client not found in this firm.');
    const existingMatters = await context.supabase.from('matters')
      .select('id').eq('firm_id', data.firmId).eq('client_id', data.clientId).limit(1);
    fail(existingMatters.error);
    if ((existingMatters.data?.length ?? 0) > 0 && !data.confirmExistingMatter) {
      throw new Error('This client already has a matter. Review the existing matter list and explicitly confirm that this is a separate matter before continuing.');
    }
    if (data.responsibleUserId) {
      const member = await context.supabase.from('firm_memberships').select('user_id,role')
        .eq('firm_id', data.firmId).eq('user_id', data.responsibleUserId).eq('status', 'active').maybeSingle();
      fail(member.error);
      if (!member.data || !['owner', 'solicitor'].includes(member.data.role)) throw new Error('The responsible person must be an active firm owner or solicitor.');
    }
    if (data.reference) {
      const duplicate = await context.supabase.from('matters').select('id').eq('firm_id', data.firmId).ilike('reference', data.reference.replace(/[%_\\]/g, '\\$&')).limit(1).maybeSingle();
      fail(duplicate.error);
      if (duplicate.data) throw new Error(`Matter reference ${data.reference} is already in use.`);
    }
    // Do not request INSERT RETURNING here: Postgres also evaluates the SELECT
    // ethical-wall policy against the not-yet-visible row. Read it in a second request.
    const matterId = crypto.randomUUID();
    const result = await context.supabase.from('matters').insert({
      id: matterId,
      firm_id: data.firmId, client_id: data.clientId, title: data.title,
      reference: data.reference || null, practice_area: data.practiceArea || null,
      status: data.status, responsible_user_id: data.responsibleUserId || context.userId,
      court: data.court || null, charges: data.charges || null,
      bail_status: data.bailStatus ?? 'n/a', legal_aid_status: data.legalAidStatus ?? 'none',
      legal_aid_reference: data.legalAidReference || null,
      opened_on: data.openedOn || new Date().toISOString().slice(0, 10),
      created_by: context.userId,
    });
    fail(result.error);
    const created = await context.supabase.from('matters')
      .select('id,firm_id,client_id,reference,title,practice_area,status,responsible_user_id,opened_on,court,charges,bail_status,legal_aid_status,legal_aid_reference,created_at')
      .eq('id', matterId).eq('firm_id', data.firmId).single();
    fail(created.error);
    return created.data;
  });

export const updateClientMatter = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({
    matterId: z.uuid(),
    title: z.string().trim().min(1).max(200),
    reference: z.string().trim().max(80).optional(),
    practiceArea: z.string().trim().max(120).optional(),
    status: z.enum(['new', 'in_progress', 'awaiting_client', 'in_review', 'closed']),
    responsibleUserId: z.union([z.uuid(), z.literal('')]).optional(),
    court: z.string().trim().max(200).optional(),
    charges: z.string().trim().max(4000).optional(),
    bailStatus: z.enum(['n/a','bail','remand','none']).optional(),
    legalAidStatus: z.enum(['none','applied','granted','refused']).optional(),
    legalAidReference: z.string().trim().max(120).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc('has_firm_role', {
      _firm: data.firmId, _roles: ['owner', 'solicitor'],
    });
    fail(permission.error);
    if (!permission.data) throw new Error('Only firm owners and solicitors can update matters.');
    if (data.responsibleUserId) {
      const member = await context.supabase.from('firm_memberships').select('user_id,role')
        .eq('firm_id', data.firmId).eq('user_id', data.responsibleUserId).eq('status', 'active').maybeSingle();
      fail(member.error);
      if (!member.data || !['owner', 'solicitor'].includes(member.data.role)) throw new Error('The responsible person must be an active firm owner or solicitor.');
    }
    const updatePayload: Database['public']['Tables']['matters']['Update'] = {
      title: data.title, reference: data.reference || null,
      practice_area: data.practiceArea || null, status: data.status,
      responsible_user_id: data.responsibleUserId || null,
    };
    // Older callers (e.g. quick status/assignee changes) omit these fields.
    // Preserve existing defence metadata unless the editor explicitly submitted it.
    if (data.court !== undefined) updatePayload['court'] = data.court || null;
    if (data.charges !== undefined) updatePayload['charges'] = data.charges || null;
    if (data.bailStatus !== undefined) updatePayload['bail_status'] = data.bailStatus;
    if (data.legalAidStatus !== undefined) updatePayload['legal_aid_status'] = data.legalAidStatus;
    if (data.legalAidReference !== undefined) updatePayload['legal_aid_reference'] = data.legalAidReference || null;
    const result = await context.supabase.from('matters').update(updatePayload)
      .eq('id', data.matterId).eq('firm_id', data.firmId)
      .select('id,firm_id,client_id,reference,title,practice_area,status,responsible_user_id,opened_on,court,charges,bail_status,legal_aid_status,legal_aid_reference,created_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Matter not found or you do not have permission to update it.');
    return result.data;
  });

export const addMatterTask = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({
    matterId: z.uuid(), title: z.string().trim().min(1).max(200),
    dueAt: z.union([z.iso.datetime(), z.literal('')]).optional(),
    assigneeId: z.union([z.uuid(), z.literal('')]).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const matter = await context.supabase.from('matters').select('id')
      .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
    fail(matter.error);
    if (!matter.data) throw new Error('Matter not found in this firm.');
    const assigneeId = data.assigneeId || context.userId;
    const member = await context.supabase.from('firm_memberships').select('user_id')
      .eq('firm_id', data.firmId).eq('user_id', assigneeId).eq('status', 'active').maybeSingle();
    fail(member.error);
    if (!member.data) throw new Error('The task assignee must be an active member of this firm.');
    const result = await context.supabase.from('tasks').insert({
      firm_id: data.firmId, matter_id: data.matterId, title: data.title,
      due_at: data.dueAt || null, assignee_id: assigneeId, created_by: context.userId,
    }).select('id,firm_id,matter_id,title,due_at,assignee_id,completed,created_at').single();
    fail(result.error);
    return result.data;
  });

export const addMatterDocumentRecord = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({
    matterId: z.uuid(), name: z.string().trim().min(1).max(240),
    category: z.string().trim().max(120).optional(),
    status: z.enum(['draft', 'received', 'reviewed', 'final', 'archived']),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const matter = await context.supabase.from('matters').select('id')
      .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
    fail(matter.error);
    if (!matter.data) throw new Error('Matter not found in this firm.');
    const result = await context.supabase.from('documents').insert({
      firm_id: data.firmId, matter_id: data.matterId, name: data.name,
      category: data.category || null, status: data.status, created_by: context.userId,
    }).select('id,firm_id,matter_id,name,category,status,storage_path,created_at').single();
    fail(result.error);
    return result.data;
  });


export const recordInvoicePayment = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({
    invoiceId: z.uuid(),
    amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    method: z.enum(['bank_transfer', 'card', 'cash', 'cheque', 'other']),
    paidOn: z.iso.date(),
    idempotencyKey: z.uuid(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const paymentRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await paymentRpc('record_invoice_payment', {
      _firm_id: data.firmId,
      _invoice_id: data.invoiceId,
      _amount_cents: data.amountCents,
      _method: data.method === 'card' ? 'card_external' : data.method,
      _paid_on: data.paidOn,
      _idempotency_key: data.idempotencyKey,
    });
    fail(result.error);
    return { id: result.data as string };
  });


export const getCrmAssignees = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    return directory.filter(member => member.status === 'active').map(({ user_id, role, full_name, email }) => ({
      user_id, role, full_name, email,
    }));
  });


export const getCrmEnquiryFollowUps = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ enquiryId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const enquiry = await context.supabase.from('enquiries').select('id')
      .eq('id', data.enquiryId).eq('firm_id', data.firmId).maybeSingle();
    fail(enquiry.error);
    if (!enquiry.data) throw new Error('Enquiry not found in this firm.');
    const result = await context.supabase.from('tasks')
      .select('id,title,due_at,assignee_id,completed,created_at,updated_at')
      .eq('firm_id', data.firmId).eq('enquiry_id', data.enquiryId)
      .order('completed').order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }).limit(100);
    fail(result.error);
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const byId = new Map(directory.map(member => [member.user_id, member]));
    return (result.data ?? []).map(task => ({
      ...task,
      assignee_name: task.assignee_id ? byId.get(task.assignee_id)?.full_name || byId.get(task.assignee_id)?.email || 'Firm member' : 'Unassigned',
    }));
  });

export const getCrmEnquiryNotes = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ enquiryId: z.uuid(), offset: z.number().int().min(0).max(10000000).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('crm_enquiry_notes')
      .select('id,author_id,body,created_at,channel,direction,outcome,occurred_at')
      .eq('firm_id', data.firmId).eq('enquiry_id', data.enquiryId)
      .order('created_at', { ascending: false }).order('id').range(data.offset, data.offset + 49);
    fail(result.error);
    const rows = result.data ?? [];
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const profileById = new Map(directory.map(member => [member.user_id, member]));
    return rows.map(note => ({
      ...note,
      author_name: profileById.get(note.author_id)?.full_name || profileById.get(note.author_id)?.email || 'Firm member',
    }));
  });

export const addCrmEnquiryNote = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    enquiryId: z.uuid(),
    body: z.string().trim().min(1, 'Enter a note before saving.').max(10000),
    channel: z.enum(['internal_note','phone','email','meeting','sms','other']).default('internal_note'), direction: z.enum(['internal','incoming','outgoing']).default('internal'),
    outcome: z.enum(['not_applicable','reached','no_answer','message_left','response_received','follow_up_required','appointment_booked','other']).default('not_applicable'), occurredAt: z.iso.datetime({ offset: true }).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    if (data.occurredAt && Date.parse(data.occurredAt) > Date.now()) throw new Error('Actual contact time cannot be in the future.');
    const enquiry = await context.supabase.from('enquiries').select('id')
      .eq('id', data.enquiryId).eq('firm_id', data.firmId).maybeSingle();
    fail(enquiry.error);
    if (!enquiry.data) throw new Error('Enquiry not found in this firm.');
    const result = await context.supabase.from('crm_enquiry_notes').insert({
      firm_id: data.firmId, enquiry_id: data.enquiryId, author_id: context.userId, body: data.body, channel: data.channel,
      direction: data.channel === 'internal_note' ? 'internal' : data.direction, outcome: data.channel === 'internal_note' ? 'not_applicable' : data.outcome, occurred_at: data.occurredAt ?? null,
    }).select('id,author_id,body,created_at,channel,direction,outcome,occurred_at').single();
    fail(result.error);
    return result.data;
  });

export const getEnquiryAuditHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({
    enquiryId: z.uuid(),
    offset: z.number().int().min(0).max(10000000).default(0),
    limit: z.number().int().min(1).max(100).default(50),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', {
      _firm: data.firmId, _roles: ['owner'],
    });
    fail(permission.error);
    if (!permission.data) throw new Error('Only firm owners can view enquiry audit history.');

    const result = await context.supabase.from('audit_events')
      .select('id,actor_id,action,old_data,new_data,created_at', { count: 'exact' })
      .eq('firm_id', data.firmId)
      .eq('table_name', 'enquiries')
      .eq('record_id', data.enquiryId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    fail(result.error);
    const records = result.data ?? [];
    const total = result.count ?? 0;
    return {
      records,
      total,
      nextOffset: data.offset + records.length < total ? data.offset + data.limit : null,
    };
  });

const searchTermSchema = z.string().trim().min(2, 'Enter at least two characters').max(100);

export const runConflictSearch = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ term: searchTermSchema }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const people = buildSearchOrFilter(['name', 'email', 'phone'], data.term);
    const enquiryFilter = buildSearchOrFilter(['name', 'email', 'phone', 'message'], data.term);
    const matterFilter = buildSearchOrFilter(['title', 'reference'], data.term);
    const commFilter = buildSearchOrFilter(['subject', 'body'], data.term);
    const partyFilter = buildSearchOrFilter(['name', 'notes', 'email', 'phone'], data.term);
    if (!people || !enquiryFilter || !matterFilter || !commFilter || !partyFilter) throw new Error('Enter at least two letters or digits.');
    let partyContactSearchAvailable = true;
    const loadParties = async () => {
      const recordsDb = context.supabase as any;
      const current = await recordsDb.from('matter_parties').select('id,matter_id,name,role,notes,email,phone', { count: 'exact' }).eq('firm_id', data.firmId).or(partyFilter).order('created_at', { ascending: false }).range(0, 99);
      if (!isMissingColumn(current.error)) return current;
      partyContactSearchAvailable = false;
      const legacyFilter = buildSearchOrFilter(['name', 'notes'], data.term);
      if (!legacyFilter) return current;
      return await recordsDb.from('matter_parties').select('id,matter_id,name,role,notes', { count: 'exact' }).eq('firm_id', data.firmId).or(legacyFilter).order('created_at', { ascending: false }).range(0, 99);
    };
    const [clients, enquiries, matters, communications, parties, contacts] = await Promise.all([
      context.supabase.from('clients').select('id,name,email,phone,client_type,status', { count: 'exact' }).eq('firm_id', data.firmId).or(people).order('name').range(0, 99),
      context.supabase.from('enquiries').select('id,name,email,phone,practice_area,status,created_at', { count: 'exact' }).eq('firm_id', data.firmId).or(enquiryFilter).order('created_at', { ascending: false }).range(0, 99),
      context.supabase.from('matters').select('id,client_id,reference,title,practice_area,status', { count: 'exact' }).eq('firm_id', data.firmId).or(matterFilter).order('created_at', { ascending: false }).range(0, 99),
      context.supabase.from('communications').select('id,client_id,matter_id,channel,subject,body,occurred_at', { count: 'exact' }).eq('firm_id', data.firmId).or(commFilter).order('occurred_at', { ascending: false }).range(0, 99),
      loadParties(),
      context.supabase.from('crm_client_contacts').select('id,client_id,name,relationship,email,phone,archived_at', { count: 'exact' }).eq('firm_id', data.firmId).or(people).order('name').range(0, 99),
    ]);
    fail(clients.error); fail(enquiries.error); fail(matters.error); fail(communications.error); fail(parties.error); fail(contacts.error);
    const capped: string[] = [];
    if ((clients.count ?? 0) > 100) capped.push('clients');
    if ((enquiries.count ?? 0) > 100) capped.push('enquiries');
    if ((matters.count ?? 0) > 100) capped.push('matters');
    if ((communications.count ?? 0) > 100) capped.push('communications');
    if ((parties.count ?? 0) > 100) capped.push('matter parties');
    if ((contacts.count ?? 0) > 100) capped.push('client contacts');
    if (capped.length) {
      throw new Error(`Conflict search found more than 100 matches in ${capped.join(', ')}. No partial result has been treated as complete. Refine the search term and run the check again.`);
    }
    const partyRows = (parties.data ?? []) as Array<{ id: string; matter_id: string; name: string; role: string; notes: string | null; email: string | null; phone: string | null }>;
    const partyMatterIds = Array.from(new Set<string>(partyRows.map(row => row.matter_id)));
    const partyMatters = partyMatterIds.length
      ? await context.supabase.from('matters').select('id,client_id,reference,title').eq('firm_id', data.firmId).in('id', partyMatterIds)
      : { data: [] as Array<{ id: string; client_id: string | null; reference: string | null; title: string }>, error: null };
    fail(partyMatters.error);
    const partyMatterById = new Map((partyMatters.data ?? []).map(row => [row.id, row]));
    const linkedIds = Array.from(new Set([
      ...(matters.data ?? []).map(row => row.client_id),
      ...(communications.data ?? []).map(row => row.client_id),
      ...(partyMatters.data ?? []).map(row => row.client_id),
      ...(contacts.data ?? []).map(row => row.client_id),
    ].filter((id): id is string => !!id)));
    const linked = linkedIds.length
      ? await context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', linkedIds)
      : { data: [] as Array<{ id: string; name: string }>, error: null };
    fail(linked.error);
    const clientNames = Object.fromEntries((linked.data ?? []).map(row => [row.id, row.name]));
    return {
      term: data.term,
      searchedAt: new Date().toISOString(),
      partyContactSearchAvailable,
      clients: clients.data ?? [],
      contacts: (contacts.data ?? []).map(row => ({ ...row, client_name: clientNames[row.client_id] ?? null })),
      enquiries: enquiries.data ?? [],
      matters: (matters.data ?? []).map(row => ({ ...row, client_name: row.client_id ? clientNames[row.client_id] ?? null : null })),
      parties: partyRows.map(row => {
        const matter = partyMatterById.get(row.matter_id);
        return { id: row.id, matter_id: row.matter_id, name: row.name, role: row.role, email: row.email, phone: row.phone, notes: (row.notes ?? '').slice(0, 160), matter_title: matter?.title ?? null, matter_reference: matter?.reference ?? null, client_name: matter?.client_id ? clientNames[matter.client_id] ?? null : null };
      }),
      communications: (communications.data ?? []).map(row => ({
        id: row.id, client_id: row.client_id, matter_id: row.matter_id, channel: row.channel, subject: row.subject,
        occurred_at: row.occurred_at, client_name: row.client_id ? clientNames[row.client_id] ?? null : null,
        excerpt: (row.body ?? '').slice(0, 160),
      })),
    };
  });

export const findContactMatches = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.extend({ email: z.string().trim().max(254).optional(), phone: z.string().trim().max(50).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const email = (data.email ?? '').toLowerCase();
    const digits = (data.phone ?? '').replace(/\D/g, '').replace(/^(61|0)/, '');
    const clauses: string[] = [];
    if (email.includes('@') && !/[,()"\\*%]/.test(email)) clauses.push(`email.ilike.${email}`);
    if (digits.length >= 8) clauses.push(`phone.ilike.*${digits.slice(-8).split('').join('*')}*`);
    if (!clauses.length) return { clients: [], enquiries: [] };
    const filter = clauses.join(',');
    const [clients, enquiries] = await Promise.all([
      context.supabase.from('clients').select('id,name,email,phone,status').eq('firm_id', data.firmId).or(filter).limit(10),
      context.supabase.from('enquiries').select('id,name,email,phone,status,created_at').eq('firm_id', data.firmId).or(filter).limit(10),
    ]);
    fail(clients.error); fail(enquiries.error);
    return { clients: clients.data ?? [], enquiries: enquiries.data ?? [] };
  });

const conversionInput = firmIdSchema.extend({
  enquiryId: z.uuid(),
  client: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('create'), name: z.string().trim().min(1).max(200), email: optionalEmail, phone: z.string().trim().max(50).optional(), clientType: z.enum(['individual', 'business']) }),
    z.object({ mode: z.literal('link'), clientId: z.uuid() }),
  ]),
  matter: z.object({ title: z.string().trim().min(1).max(200), practiceArea: z.string().trim().max(120).optional() }).optional(),
});

/**
 * Converts an enquiry using one database transaction. The database row lock makes
 * concurrent retries idempotent and the durable client_id relationship is authoritative.
 */
export const convertEnquiryToClient = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => conversionInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('convert_enquiry_to_client', {
      _firm_id: data.firmId,
      _enquiry_id: data.enquiryId,
      _client_mode: data.client.mode,
      _client_id: data.client.mode === 'link' ? data.client.clientId : null,
      _client_name: data.client.mode === 'create' ? data.client.name : null,
      _client_email: data.client.mode === 'create' ? data.client.email || null : null,
      _client_phone: data.client.mode === 'create' ? data.client.phone || null : null,
      _client_type: data.client.mode === 'create' ? data.client.clientType : null,
      _matter_title: data.matter?.title ?? null,
      _matter_practice_area: data.matter?.practiceArea ?? null,
    });
    fail(result.error);
    return result.data as { clientId: string; matterId: string | null; alreadyLinked: boolean };
  });

export const suggestMatterReference = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const year = new Date().getFullYear();
    const result = await context.supabase.from('matters').select('reference').eq('firm_id', data.firmId).like('reference', `${year}-%`).limit(5000);
    fail(result.error);
    return { reference: nextMatterReference((result.data ?? []).map(row => row.reference), year) };
  });


const crmPipelineStageInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional(),
  colour: z.enum(['slate','blue','violet','amber','green','red']).default('slate'),
  stage_type: z.enum(['active','won','lost','on_hold']).default('active'),
  is_entry_stage: z.boolean().default(false),
  is_terminal: z.boolean().default(false),
  required_fields: z.array(z.enum(['contact', 'practice_area', 'conflict_clear', 'consultation', 'owner', 'intake_summary'])).max(6).default([]),
  target_days: z.number().int().min(1).max(365).nullable().optional(),
});

export const getCrmPipelines = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('crm_pipelines')
      .select('id,firm_id,name,description,applies_to_practice_areas,is_default,is_active,created_at,updated_at,crm_pipeline_stages(id,firm_id,pipeline_id,name,description,sort_order,colour,stage_type,is_entry_stage,is_terminal,required_fields,target_days,created_at,updated_at)')
      .eq('firm_id', data.firmId).order('name');
    fail(result.error);
    return (result.data ?? []).map(pipeline => ({
      ...pipeline,
      crm_pipeline_stages: [...(pipeline.crm_pipeline_stages ?? [])].sort((a,b) => a.sort_order - b.sort_order),
    }));
  });

export const saveCrmPipeline = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({
    id: z.uuid().optional(),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    applies_to_practice_areas: z.array(z.string().trim().min(1).max(120)).max(40).default([]),
    is_default: z.boolean().default(false),
    is_active: z.boolean().default(true),
    stages: z.array(crmPipelineStageInput).min(2).max(30),
    expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    // PostgreSQL validates ownership, the complete configuration and the version,
    // then saves the default, stages and ordering in a single transaction.
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: string, args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('save_crm_pipeline_configuration', {
      _firm_id: data.firmId, _pipeline_id: data.id ?? null, _name: data.name,
      _description: data.description || null, _practice_areas: normalizePracticeAreas(data.applies_to_practice_areas),
      _is_default: data.is_default, _is_active: data.is_active, _stages: data.stages,
      _expected_updated_at: data.expectedUpdatedAt ?? null,
    });
    fail(result.error);
    return { pipelineId: z.uuid().parse(result.data) };
  });


export const moveEnquiryToPipelineStage = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => firmIdSchema.extend({ enquiryId: z.uuid(), pipelineId: z.uuid(), stageId: z.uuid(), expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(), reason: z.string().trim().max(1000).optional(), reviewAt: z.iso.datetime({ offset: true }).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const [enquiry, stage] = await Promise.all([
      context.supabase.from('enquiries').select('id,status,pipeline_id,client_id,updated_at').eq('id', data.enquiryId).eq('firm_id', data.firmId).maybeSingle(),
      context.supabase.from('crm_pipeline_stages').select('id,stage_type,name').eq('id', data.stageId).eq('pipeline_id', data.pipelineId).eq('firm_id', data.firmId).maybeSingle(),
    ]);
    fail(enquiry.error); fail(stage.error);
    if (!enquiry.data) throw new Error('Enquiry not found.');
    if (!stage.data) throw new Error('The selected stage does not belong to this pipeline.');
    if (enquiry.data.pipeline_id !== data.pipelineId) throw new Error('This enquiry belongs to a different pipeline.');
    if (stage.data.stage_type === 'won' && enquiry.data.status !== 'converted') {
      throw new Error('Convert the enquiry into a client before moving it to a successful outcome stage.');
    }
    if (data.expectedUpdatedAt && data.expectedUpdatedAt !== enquiry.data.updated_at) {
      throw new Error('The enquiry changed. Refresh and try again.');
    }
    if ((enquiry.data.status === 'converted' || enquiry.data.client_id) && stage.data.stage_type !== 'won') {
      throw new Error('Converted enquiries must remain in a successful outcome stage.');
    }
    const stageName = stage.data.name.toLowerCase();
    const nextStatus = stage.data.stage_type === 'won' ? 'converted' : stage.data.stage_type === 'lost'
      ? 'declined'
      : stageName.includes('consult')
        ? 'consultation_booked'
        : stageName.includes('contact')
          ? 'contacted'
          : ['active', 'on_hold'].includes(stage.data.stage_type) && enquiry.data.status === 'declined'
            ? 'contacted'
            : enquiry.data.status;
    const update = await context.supabase.from('enquiries').update({
      pipeline_stage_id: data.stageId,
      status: nextStatus,
      closed_reason: stage.data.stage_type === 'lost' ? data.reason || null : null,
      hold_reason: stage.data.stage_type === 'on_hold' ? data.reason || null : null,
      review_at: stage.data.stage_type === 'on_hold' ? data.reviewAt || null : null,
      updated_at: new Date().toISOString(),
    }).eq('id', data.enquiryId).eq('firm_id', data.firmId).eq('updated_at', enquiry.data.updated_at)
      .select('id,pipeline_id,pipeline_stage_id,status').maybeSingle();
    fail(update.error);
    if (!update.data) throw new Error('The enquiry changed or access was lost. Refresh and try again.');
    return update.data;
  });

export const searchClientMatters = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => finderRequest.parse(input))
  .handler(async ({data, context}) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    return findMatters(context.supabase, data);
  });

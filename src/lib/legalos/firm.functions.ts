import { quarantineResult } from './quarantine';
import { documentMimeType } from './document-file-signature';
import { registerCounts, registerFilters } from './document-register';
import { taskChanges, taskEditSchema } from './task-edit';
import { getTaskCountWindow } from './task-utils';
import { scheduleZone } from './scheduling';
/* eslint-disable no-control-regex -- Filename sanitisation deliberately matches control characters. */

import { searchPattern } from './crm-utils';
import { firmSettingsValueSchema } from './firm-settings-validation';
import { loadFirmMemberDirectory } from './member-directory';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import type { AnalyticsResult } from '@/lib/legalos/analytics-utils';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { buildSearchOrFilter } from '@/lib/legalos/crm-utils';
import { wouldCreateDocumentFolderCycle } from './document-utils';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import type { Tables } from '@/integrations/supabase/types';
const firmInput = z.object({ firmId: z.uuid() });
const role = z.enum(['owner', 'solicitor', 'staff']);
const status = z.enum(['active', 'suspended', 'revoked']);
export type FirmSettingsValue = string | boolean;
export type FirmSettingsSectionData = Record<string, FirmSettingsValue>;
export type FirmSettingsData = {
  branding: FirmSettingsSectionData;
  practice: FirmSettingsSectionData;
  workflows: FirmSettingsSectionData;
  billing: FirmSettingsSectionData;
  client_experience: FirmSettingsSectionData;
  security: FirmSettingsSectionData;
  documents: FirmSettingsSectionData;
  updated_at: string | null;
};
export type FirmSettingsSaveResult = {
  section: string;
  value: FirmSettingsSectionData;
  updated_at: string;
};
export type FirmSettingsHistoryEntry = {
  id: number;
  section: string;
  actor_id: string | null;
  actor_name: string;
  previous_value: FirmSettingsSectionData;
  new_value: FirmSettingsSectionData;
  created_at: string;
};

function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }
function failDocumentFolderWrite(error: { code?: string; message: string } | null) {
  if (error?.code === '23505') throw new Error('A folder with this name already exists at this level. Choose a different name.');
  fail(error);
}
function isMissingRelation(error: { code?: string; message: string } | null, relation: string) {
  if (!error) return false;
  return error.code === 'PGRST205' || error.code === '42P01' || (error.message.toLowerCase().includes(relation) && /does not exist|schema cache|could not find/i.test(error.message));
}
export const getWorkspace = createServerFn({ method: 'GET' }).middleware([attachFirmSession, requireSupabaseAuth]).handler(async ({ context }) => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const memberships = await context.supabase.from('firm_memberships').select('*').eq('user_id', context.userId).eq('status','active').order('created_at').limit(100);
  fail(memberships.error);
  const ids = (memberships.data ?? []).map(m => m.firm_id);
  const firms = ids.length ? await context.supabase.from('firms').select('*').in('id', ids).order('name').limit(100) : { data: [], error: null };
  fail(firms.error);
  const profile = await context.supabase.from('profiles').select('full_name,email').eq('id', context.userId).maybeSingle();
  fail(profile.error);
  return { userId: context.userId, profile: profile.data, memberships: memberships.data ?? [], firms: firms.data ?? [] };
});
export const createFirm = createServerFn({ method: 'POST' }).middleware([attachFirmSession, requireSupabaseAuth]).validator((input) => z.object({ name: z.string().trim().min(1).max(200), email: z.string().trim().max(254), phone: z.string().trim().max(50) }).parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('create_firm', { _name: data.name, _contact_email: data.email, _phone: data.phone }); fail(result.error); return result.data;
});
export const saveFirm = createServerFn({ method: 'POST' }).middleware([attachFirmSession, requireSupabaseAuth]).validator((input) => firmInput.extend({ name: z.string().trim().min(1).max(200), email: z.string().trim().max(254), phone: z.string().trim().max(50), address: z.string().trim().max(1000) }).parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.from('firms').update({ name: data.name, contact_email: data.email, phone: data.phone, address: data.address }).eq('id',data.firmId).select('id').single(); fail(result.error); return result.data;
});
export const updateProfile = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.object({ fullName: z.string().trim().min(1).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('profiles')
      .update({ full_name: data.fullName })
      .eq('id', context.userId)
      .select('id')
      .single();
    fail(result.error);
    return result.data;
  });
export const getFirmDocumentDefaults = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { folderTemplate?: string; fileNamingConvention?: string; defaultDocumentCategory?: string } | null; error: { message: string } | null }>;
    const result = await rpc('get_firm_document_defaults', { _firm: data.firmId });
    fail(result.error);
    return result.data ?? { folderTemplate: '', fileNamingConvention: '', defaultDocumentCategory: '' };
  });

export const getFirmSettings = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: FirmSettingsData | null; error: { message: string } | null }>;
    const result = await rpc('get_firm_settings', { _firm: data.firmId });
    fail(result.error);
    return result.data ?? { branding: {}, practice: {}, workflows: {}, billing: {}, client_experience: {}, security: {}, documents: {}, updated_at: null };
  });

export const saveFirmSettings = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    section: z.enum(['branding','practice','workflows','billing','client_experience','security','documents']),
    value: firmSettingsValueSchema,
  }).parse(input))
  .handler(async ({ data, context }) => {
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: FirmSettingsSaveResult | null; error: { message: string } | null }>;
    const result = await rpc('save_firm_settings', {
      _firm: data.firmId,
      _section: data.section,
      _value: data.value,
    });
    fail(result.error);
    if (!result.data) throw new Error('Firm settings could not be saved.');
    return result.data;
  });

export const getFirmSettingsHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: FirmSettingsHistoryEntry[] | null; error: { message: string } | null }>;
    const result = await rpc('get_firm_settings_history', { _firm: data.firmId });
    fail(result.error);
    return result.data ?? [];
  });

export const getMembers = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(permission.error);
    if (!permission.data) throw new Error('Only active firm owners can manage members.');
    return loadFirmMemberDirectory(context.supabase, data.firmId);
  });
export const getMembershipHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(permission.error);
    if (!permission.data) throw new Error('Only active firm owners can view membership history.');
    const [events, directory] = await Promise.all([
      context.supabase.from('audit_events')
        .select('id,actor_id,action,old_data,new_data,created_at')
        .eq('firm_id', data.firmId)
        .eq('table_name', 'firm_memberships')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(30),
      loadFirmMemberDirectory(context.supabase, data.firmId),
    ]);
    fail(events.error);
    const profileById = new Map(directory.map(member => [member.user_id, member]));
    const asRecord = (value: unknown): Record<string, unknown> =>
      value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return (events.data ?? []).map(event => {
      const oldData = asRecord(event.old_data);
      const newData = asRecord(event.new_data);
      const targetId = String(newData['user_id'] ?? oldData['user_id'] ?? '');
      const target = targetId ? profileById.get(targetId) : undefined;
      const changes = [
        oldData['role'] !== newData['role'] && newData['role'] ? `Role: ${String(oldData['role'] ?? 'none')} → ${String(newData['role'])}` : '',
        oldData['status'] !== newData['status'] && newData['status'] ? `Status: ${String(oldData['status'] ?? 'none')} → ${String(newData['status'])}` : '',
      ].filter(Boolean);
      return {
        id: event.id,
        created_at: event.created_at,
        action_label: event.action === 'insert' ? 'Member added' : event.action === 'delete' ? 'Membership removed' : 'Membership updated',
        target_name: target?.full_name || target?.email || 'Former or unavailable member',
        actor_name: event.actor_id ? profileById.get(event.actor_id)?.full_name || 'Former member' : 'System',
        summary: event.action === 'insert'
          ? `Added as ${String(newData['role'] ?? 'member')}`
          : event.action === 'delete' ? 'Membership record removed' : changes.join(' · ') || 'Membership details changed',
      };
    });
  });
export const getFirmAuditHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ limit: z.number().int().min(1).max(100).default(50) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(permission.error);
    if (!permission.data) throw new Error('Only active firm owners can view firm audit history.');

    const [events, directory] = await Promise.all([
      context.supabase.from('audit_events')
        .select('id,actor_id,action,table_name,record_id,old_data,new_data,created_at')
        .eq('firm_id', data.firmId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(data.limit),
      loadFirmMemberDirectory(context.supabase, data.firmId),
    ]);
    fail(events.error);

    const profileById = new Map(directory.map(member => [member.user_id, member]));
    const asRecord = (value: unknown): Record<string, unknown> =>
      value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return (events.data ?? []).map(event => {
      const oldData = asRecord(event.old_data);
      const newData = asRecord(event.new_data);
      const changedFields = [...new Set([...Object.keys(oldData), ...Object.keys(newData)])]
        .filter(key => JSON.stringify(oldData[key]) !== JSON.stringify(newData[key]));
      return {
        id: event.id,
        created_at: event.created_at,
        actor_name: event.actor_id ? profileById.get(event.actor_id)?.full_name || 'Former or unavailable member' : 'System',
        action: event.action,
        table_name: event.table_name || 'Firm activity',
        record_id: event.record_id,
        changed_fields: changedFields.slice(0, 8),
        additional_field_count: Math.max(0, changedFields.length - 8),
      };
    });
  });

export const addMember = createServerFn({ method: 'POST' }).middleware([attachFirmSession, requireSupabaseAuth]).validator((input) => firmInput.extend({ email: z.email(), role }).parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('add_firm_member', { _firm: data.firmId, _email: data.email, _role: data.role }); fail(result.error); return result.data;
});
export const changeMember = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ id: z.uuid(), role, status }).parse(input))
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(permission.error);
    if (!permission.data) throw new Error('Only active firm owners can manage members.');

    const target = await context.supabase.from('firm_memberships')
      .select('user_id').eq('id', data.id).eq('firm_id', data.firmId).maybeSingle();
    fail(target.error);
    if (!target.data) throw new Error('This firm membership could not be found.');
    if (target.data.user_id === context.userId) throw new Error('You cannot change your own firm membership. Ask another firm owner to make this change.');

    const result = await context.supabase.from('firm_memberships')
      .update({ role: data.role, status: data.status })
      .eq('id', data.id).eq('firm_id', data.firmId).select('id').single();
    fail(result.error);
    return result.data;
  });
export const getFirmCommunicationPage = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    recordId: z.uuid().optional(),
    offset: z.number().int().min(0).max(10000000).default(0),
    limit: z.number().int().min(1).max(100).default(100),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    let records = context.supabase.from('communications')
      .select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at', { count: 'exact' })
      .eq('firm_id', data.firmId);
    if (data.recordId) records = records.eq('id', data.recordId);
    const result = await records
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    fail(result.error);

    const rows = result.data ?? [];
    const total = result.count ?? 0;
    const clientIds = [...new Set(rows.map(row => row.client_id).filter((id): id is string => !!id))];
    const matterIds = [...new Set(rows.map(row => row.matter_id).filter((id): id is string => !!id))];
    const [clients, matters] = await Promise.all([
      clientIds.length
        ? context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', clientIds)
        : Promise.resolve({ data: [], error: null }),
      matterIds.length
        ? context.supabase.from('matters').select('id,title,reference').eq('firm_id', data.firmId).in('id', matterIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    fail(clients.error);
    fail(matters.error);

    const clientById = new Map((clients.data ?? []).map(client => [client.id, client]));
    const matterById = new Map((matters.data ?? []).map(matter => [matter.id, matter]));
    return {
      records: rows.map(row => ({
        ...row,
        client_name: row.client_id ? clientById.get(row.client_id)?.name ?? null : null,
        matter_title: row.matter_id ? matterById.get(row.matter_id)?.title ?? null : null,
        matter_reference: row.matter_id ? matterById.get(row.matter_id)?.reference ?? null : null,
      })),
      total,
      nextOffset: data.offset + rows.length < total ? data.offset + data.limit : null,
    };
  });


export const getFirmRecords = createServerFn({ method: 'GET' }).middleware([attachFirmSession, requireSupabaseAuth]).validator((input) => firmInput.extend({ kind: z.enum(['clients','matters','enquiries','documents','invoices','payments','communications','tasks','audit_events']), offset: z.number().int().min(0).max(10000000).default(0), limit: z.number().int().min(1).max(100).default(100) }).parse(input)).handler(async ({ data, context }) => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId }); fail(access.error); if (!access.data) throw new Error('Your firm membership is no longer active.');
  const result = await context.supabase.from(data.kind).select('*').eq('firm_id',data.firmId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(data.offset, data.offset + data.limit - 1); fail(result.error); return result.data ?? [];
});


export const getFirmMatterDirectory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ offset: z.number().int().min(0).max(10000000).default(0), limit: z.number().int().min(1).max(100).default(100), search: z.string().max(200).optional(), status: z.enum(['new', 'in_progress', 'awaiting_client', 'in_review', 'closed']).optional(), responsible: z.union([z.uuid(), z.literal('unassigned')]).optional(), openOnly: z.boolean().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const matterTextFilter = buildSearchOrFilter(['title', 'reference', 'practice_area'], data.search ?? '');
    const clientPattern = searchPattern(data.search ?? '');
    let matterQuery = context.supabase.from('matters')
      .select('id,firm_id,client_id,reference,title,practice_area,status,responsible_user_id,opened_on,created_at,is_restricted,matched:clients!matters_client_id_firm_id_fkey()', { count: 'exact' })
      .eq('firm_id', data.firmId);
    if (matterTextFilter && clientPattern) {
      matterQuery = matterQuery.ilike('matched.name', clientPattern).or(`${matterTextFilter},matched.not.is.null`);
    }
    if (data.status) matterQuery = matterQuery.eq('status', data.status);
    if (data.openOnly && !data.status) matterQuery = matterQuery.neq('status', 'closed');
    if (data.responsible === 'unassigned') matterQuery = matterQuery.is('responsible_user_id', null);
    else if (data.responsible) matterQuery = matterQuery.eq('responsible_user_id', data.responsible);
    const [mattersResult, membershipsResult, openCount, awaitingClientCount, inReviewCount] = await Promise.all([
      matterQuery
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(data.offset, data.offset + data.limit - 1),
      loadFirmMemberDirectory(context.supabase, data.firmId),
      context.supabase.from('matters').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).neq('status', 'closed'),
      context.supabase.from('matters').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('status', 'awaiting_client'),
      context.supabase.from('matters').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('status', 'in_review'),
    ]);
    fail(mattersResult.error);
    fail(openCount.error);
    fail(awaitingClientCount.error);
    fail(inReviewCount.error);

    const matterRows = mattersResult.data ?? [];
    const clientIds = [...new Set(matterRows.map(matter => matter.client_id).filter((id): id is string => !!id))];
    const [clientsResult] = await Promise.all([
      clientIds.length
        ? context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', clientIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    fail(clientsResult.error);
    const members = membershipsResult;
    return {
      matters: matterRows,
      total: mattersResult.count ?? 0,
      counts: { open: openCount.count ?? 0, awaitingClient: awaitingClientCount.count ?? 0, inReview: inReviewCount.count ?? 0 },
      clients: clientsResult.data ?? [],
      members,
    };
  });


export const searchFirmWorkspace = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ query: z.string().trim().min(2).max(100) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const escaped = data.query.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
    const pattern = `%${escaped}%`;
    const [clientsByName, clientsByEmail, clientsByPhone, enquiriesByName, enquiriesByEmail, enquiriesByPhone, mattersByTitle, mattersByReference, tasksByTitle, activityBySubject, activityByBody] = await Promise.all([
      context.supabase.from('clients').select('id,name,email,created_at').eq('firm_id', data.firmId).ilike('name', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('clients').select('id,name,email,created_at').eq('firm_id', data.firmId).ilike('email', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('clients').select('id,name,email,created_at').eq('firm_id', data.firmId).ilike('phone', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('enquiries').select('id,name,email,practice_area,status,created_at').eq('firm_id', data.firmId).ilike('name', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('enquiries').select('id,name,email,practice_area,status,created_at').eq('firm_id', data.firmId).ilike('email', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('enquiries').select('id,name,email,practice_area,status,created_at').eq('firm_id', data.firmId).ilike('phone', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('matters').select('id,title,reference,practice_area,status,created_at').eq('firm_id', data.firmId).ilike('title', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('matters').select('id,title,reference,practice_area,status,created_at').eq('firm_id', data.firmId).ilike('reference', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('tasks').select('id,title,matter_id,completed,due_at,created_at').eq('firm_id', data.firmId).ilike('title', pattern).order('created_at', { ascending: false }).limit(4),
      context.supabase.from('communications').select('id,subject,body,channel,occurred_at,matter_id').eq('firm_id', data.firmId).ilike('subject', pattern).order('occurred_at', { ascending: false }).limit(4),
      context.supabase.from('communications').select('id,subject,body,channel,occurred_at,matter_id').eq('firm_id', data.firmId).ilike('body', pattern).order('occurred_at', { ascending: false }).limit(4),
    ]);
    for (const result of [clientsByName, clientsByEmail, clientsByPhone, enquiriesByName, enquiriesByEmail, enquiriesByPhone, mattersByTitle, mattersByReference, tasksByTitle, activityBySubject, activityByBody]) fail(result.error);

    const documentSearchRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { records: Tables<'documents'>[]; total: number; nextCursor?: { createdAt: string; id: string } | null } | null; error: { message: string } | null }>;
    const documentsBySearch = await documentSearchRpc('search_firm_documents', {
      _firm_id: data.firmId,
      _search: data.query,
      _limit: 4,
    });
    fail(documentsBySearch.error);
    const matchingDocuments = documentsBySearch.data?.records ?? [];

    const uniqueById = <T extends { id: string }>(items: T[]) => [...new Map(items.map(item => [item.id, item] as const)).values()];
    return [
      ...uniqueById([...(clientsByName.data ?? []), ...(clientsByEmail.data ?? []), ...(clientsByPhone.data ?? [])]).map(item => ({ id: item.id, kind: 'Client' as const, title: item.name, detail: item.email || 'Client record', destination: 'clients' as const })),
      ...uniqueById([...(enquiriesByName.data ?? []), ...(enquiriesByEmail.data ?? []), ...(enquiriesByPhone.data ?? [])]).map(item => ({ id: item.id, kind: 'Enquiry' as const, title: item.name, detail: item.practice_area || item.status.replaceAll('_', ' '), destination: 'clients' as const })),
      ...uniqueById([...(mattersByTitle.data ?? []), ...(mattersByReference.data ?? [])]).map(item => ({ id: item.id, kind: 'Matter' as const, title: item.title, detail: [item.reference, item.practice_area, item.status.replaceAll('_', ' ')].filter(Boolean).join(' · '), destination: 'matters' as const })),
      ...uniqueById(matchingDocuments).map(item => ({ id: item.id, kind: 'Document' as const, title: item.name, detail: [item.category || 'Uncategorised document', item.description, (item.tags ?? []).join(', ')].filter(Boolean).join(' · '), destination: 'documents' as const })),
      ...(tasksByTitle.data ?? []).map(item => ({ id: item.id, kind: 'Task' as const, title: item.title, detail: item.completed ? 'Completed task' : item.due_at ? `Open task · Due ${item.due_at.slice(0, 10)}` : 'Open task', destination: 'tasks' as const })),
      ...uniqueById([...(activityBySubject.data ?? []), ...(activityByBody.data ?? [])]).map(item => ({ id: item.id, kind: 'Activity' as const, title: item.subject || item.channel.replaceAll('_', ' '), detail: [`Client activity · ${item.occurred_at.slice(0, 10)}`, item.body?.slice(0, 90)].filter(Boolean).join(' · '), destination: 'communications' as const })),
    ].slice(0, 24);
  });


export const getFirmTaskWorkspace = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ offset: z.number().int().min(0).max(10000000).default(0), limit: z.number().int().min(1).max(100).default(100), now: z.iso.datetime(), todayStart: z.iso.datetime(), tomorrowStart: z.iso.datetime(), next7End: z.iso.datetime() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const [tasks, matters, memberDirectory, openCount, overdueCount, dueTodayCount, dueSoonCount, completedCount] = await Promise.all([
      context.supabase.from('tasks')
        .select('id,firm_id,matter_id,enquiry_id,title,due_at,assignee_id,completed,completed_at,created_at,updated_at', { count: 'exact' })
        .eq('firm_id', data.firmId).order('completed').order('due_at', { ascending: true, nullsFirst: false }).order('id', { ascending: false }).range(data.offset, data.offset + data.limit - 1),
      context.supabase.from('matters')
        .select('id,title,reference,client_id')
        .eq('firm_id', data.firmId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(500),
      loadFirmMemberDirectory(context.supabase, data.firmId),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).lt('due_at', data.now),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).gte('due_at', data.todayStart).lt('due_at', data.tomorrowStart),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).gte('due_at', data.now).lte('due_at', data.next7End),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', true),
    ]);
    fail(tasks.error);
    fail(matters.error);
    for (const result of [openCount, overdueCount, dueTodayCount, dueSoonCount, completedCount]) fail(result.error);
    const taskRows = (tasks.data ?? []) as unknown as Array<{
      id: string; firm_id: string; matter_id: string | null; enquiry_id: string | null;
      title: string; due_at: string | null; assignee_id: string | null; completed: boolean;
      completed_at: string | null; created_at: string; updated_at: string;
    }>;
    const { evidenceLinks } = await import('./ai/evidence-tasks.server');
    const links = await evidenceLinks(context.supabase, data.firmId, taskRows.map(task => task.id));
    const enquiryIds = [...new Set(taskRows.map(task => task.enquiry_id).filter((id): id is string => !!id))];
    const enquiries = enquiryIds.length
      ? await context.supabase.from('enquiries').select('id,name').eq('firm_id', data.firmId).in('id', enquiryIds)
      : { data: [], error: null };
    fail(enquiries.error);
    const enquiryById = new Map((enquiries.data ?? []).map(enquiry => [enquiry.id, enquiry.name]));
    return { tasks: taskRows.map(task => ({ ...task, evidence: links[task.id] ?? null, enquiry_name: task.enquiry_id ? enquiryById.get(task.enquiry_id) ?? null : null })), totalTasks: tasks.count ?? 0, matters: matters.data ?? [], members: memberDirectory, counts: { open: openCount.count ?? 0, overdue: overdueCount.count ?? 0, dueToday: dueTodayCount.count ?? 0, dueSoon: dueSoonCount.count ?? 0, completed: completedCount.count ?? 0 } };
  });


export const createFirmTask = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    title: z.string().trim().min(1).max(200),
    matterId: z.union([z.uuid(), z.literal('')]).optional(),
    enquiryId: z.union([z.uuid(), z.literal('')]).optional(),
    dueAt: z.union([z.iso.datetime(), z.literal('')]).optional(),
    assigneeId: z.union([z.uuid(), z.literal('')]).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    if (data.matterId) {
      const matter = await context.supabase.from('matters').select('id')
        .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Matter not found in this firm.');
    }
    if (data.enquiryId) {
      const enquiry = await context.supabase.from('enquiries').select('id')
        .eq('id', data.enquiryId).eq('firm_id', data.firmId).maybeSingle();
      fail(enquiry.error);
      if (!enquiry.data) throw new Error('Enquiry not found in this firm.');
    }
    const assigneeId = data.assigneeId || context.userId;
    const membership = await context.supabase.from('firm_memberships').select('user_id')
      .eq('firm_id', data.firmId).eq('user_id', assigneeId).eq('status', 'active').maybeSingle();
    fail(membership.error);
    if (!membership.data) throw new Error('Choose an active member of this firm as the assignee.');
    const result = await context.supabase.from('tasks').insert({
      firm_id: data.firmId,
      matter_id: data.matterId || null,
      enquiry_id: data.enquiryId || null,
      title: data.title,
      due_at: data.dueAt || null,
      assignee_id: assigneeId,
      created_by: context.userId,
    }).select('id,firm_id,matter_id,enquiry_id,title,due_at,assignee_id,completed,created_at').single();
    fail(result.error);
    return result.data;
  });


/** Creates a matter checklist in one database transaction; no partial checklist is left behind. */
export const createFirmTasksBatch = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    matterId: z.uuid(),
    assigneeId: z.union([z.uuid(), z.literal('')]).optional(),
    tasks: z.array(z.object({
      title: z.string().trim().min(1).max(200),
      dueAt: z.iso.datetime(),
    })).min(1).max(50),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const matter = await context.supabase.from('matters').select('id')
      .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
    fail(matter.error);
    if (!matter.data) throw new Error('Matter not found or access is restricted.');
    const assigneeId = data.assigneeId || context.userId;
    const membership = await context.supabase.from('firm_memberships').select('user_id')
      .eq('firm_id', data.firmId).eq('user_id', assigneeId).eq('status', 'active').maybeSingle();
    fail(membership.error);
    if (!membership.data) throw new Error('Choose an active member of this firm as the assignee.');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { id: string }[] | null; error: { message: string } | null }>;
    const result = await rpc('create_firm_tasks_batch', {
      _firm_id: data.firmId,
      _matter_id: data.matterId,
      _assignee_id: assigneeId,
      _tasks: data.tasks.map(task => ({ title: task.title, due_at: task.dueAt })),
    });
    fail(result.error);
    if (!result.data || result.data.length !== data.tasks.length) {
      throw new Error('The checklist could not be created completely. No partial checklist was saved.');
    }
    return { created: result.data.length };
  });

export const getFirmDashboard = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ zone: z.string().max(100).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const [clients, matters, enquiries, newEnquiries, openTasks, overdueTasks, recentTasks, recentEnquiries, canViewBilling, pastCourtEvents] = await Promise.all([
      context.supabase.from('clients').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId),
      context.supabase.from('matters').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId),
      context.supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).not('status', 'in', '("converted","declined")'),
      context.supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('status', 'new'),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).lt('due_at', new Date().toISOString()),
      context.supabase.from('tasks').select('id,title,due_at,completed,matter_id,assignee_id').eq('firm_id', data.firmId).eq('completed', false).order('due_at', { ascending: true, nullsFirst: false }).limit(6),
      context.supabase.from('enquiries').select('id,name,email,phone,practice_area,status,created_at').eq('firm_id', data.firmId).not('status', 'in', '("converted","declined")').order('created_at', { ascending: false }).limit(5),
      context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner', 'solicitor'] }),
      context.supabase.from('matter_events').select('id,matter_id,title,starts_at,court', { count: 'exact' })
        .eq('firm_id', data.firmId).eq('status', 'scheduled').lt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true }).order('id', { ascending: true }).limit(5),
    ]);
    for (const result of [clients, matters, enquiries, newEnquiries, openTasks, overdueTasks, recentTasks, recentEnquiries, canViewBilling]) fail(result.error);
    const courtDatesAvailable = !isMissingRelation(pastCourtEvents.error, 'matter_events');
    if (pastCourtEvents.error && courtDatesAvailable) fail(pastCourtEvents.error);
    const pastCourtRows = courtDatesAvailable ? (pastCourtEvents.data ?? []) : [];
    const pastCourtMatterIds = [...new Set(pastCourtRows.map(event => event.matter_id))];
    const pastCourtMatters = pastCourtMatterIds.length
      ? await context.supabase.from('matters').select('id,title,reference').eq('firm_id', data.firmId).in('id', pastCourtMatterIds)
      : { data: [], error: null };
    fail(pastCourtMatters.error);
    const pastCourtMatterById = new Map((pastCourtMatters.data ?? []).map(matter => [matter.id, matter]));
    const dashboardPastCourtDates = pastCourtRows.map(event => ({ ...event, matter_title: pastCourtMatterById.get(event.matter_id)?.title ?? null, matter_reference: pastCourtMatterById.get(event.matter_id)?.reference ?? null }));

    const recentTaskRows = recentTasks.data ?? [];
    const recentMatterIds = [...new Set(recentTaskRows.map(task => task.matter_id).filter((id): id is string => !!id))];
    const recentAssigneeIds = [...new Set(recentTaskRows.map(task => task.assignee_id).filter((id): id is string => !!id))];
    const [taskMatters, taskProfiles] = await Promise.all([
      recentMatterIds.length
        ? context.supabase.from('matters').select('id,title,reference').eq('firm_id', data.firmId).in('id', recentMatterIds)
        : Promise.resolve({ data: [], error: null }),
      recentAssigneeIds.length
        ? loadFirmMemberDirectory(context.supabase, data.firmId)
        : Promise.resolve([]),
    ]);
    fail(taskMatters.error);
    const matterById = new Map((taskMatters.data ?? []).map(matter => [matter.id, matter]));
    const profileById = new Map(taskProfiles.map(profile => [profile.user_id, profile]));
    const dashboardTasks = recentTaskRows.map(task => ({
      ...task,
      matter_title: task.matter_id ? matterById.get(task.matter_id)?.title ?? null : null,
      matter_reference: task.matter_id ? matterById.get(task.matter_id)?.reference ?? null : null,
      assignee_name: task.assignee_id ? profileById.get(task.assignee_id)?.full_name || profileById.get(task.assignee_id)?.email || null : null,
    }));

    let outstandingInvoices = 0;
    let overdueInvoices = 0;
    let billingCurrencyAware = true;
    let billingByCurrency: Array<{
      currency: string;
      outstandingInvoices: number;
      overdueInvoices: number;
      outstandingCents: number;
      overdueCents: number;
    }> = [];
    if (canViewBilling.data) {
      // Keep each invoice currency separate. Never add unlike currencies into
      // a single headline amount on the dashboard.
      const billingRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
        functionName: string,
        args: Record<string, unknown>,
      ) => Promise<{
        data: {
          currency?: string;
          outstanding_invoices: number | string;
          overdue_invoices: number | string;
          outstanding_cents: number | string;
          overdue_cents: number | string;
        }[] | null;
        error: { message: string; code?: string } | null;
      }>;
      const summary = await billingRpc('get_firm_billing_summary_by_currency', { _firm_id: data.firmId });
      if (summary.error) {
        const missingCurrencySummary = summary.error.code === 'PGRST202'
          || /get_firm_billing_summary_by_currency.*(not found|schema cache)|could not find the function/i.test(summary.error.message);
        if (!missingCurrencySummary) throw new Error(summary.error.message);
        const legacy = await billingRpc('get_firm_billing_summary', { _firm_id: data.firmId });
        fail(legacy.error);
        const legacyRow = legacy.data?.[0];
        outstandingInvoices = Number(legacyRow?.outstanding_invoices ?? 0);
        overdueInvoices = Number(legacyRow?.overdue_invoices ?? 0);
        billingCurrencyAware = false;
      } else {
        billingByCurrency = (summary.data ?? []).map(row => ({
          currency: (row.currency ?? 'AUD').toUpperCase(),
          outstandingInvoices: Number(row.outstanding_invoices ?? 0),
          overdueInvoices: Number(row.overdue_invoices ?? 0),
          outstandingCents: Number(row.outstanding_cents ?? 0),
          overdueCents: Number(row.overdue_cents ?? 0),
        }));
        outstandingInvoices = billingByCurrency.reduce((sum, row) => sum + row.outstandingInvoices, 0);
        overdueInvoices = billingByCurrency.reduce((sum, row) => sum + row.overdueInvoices, 0);
      }
    }

    const taskWindow = getTaskCountWindow(new Date(), scheduleZone(data.zone));
    const staleCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const [dueTodayResult, dueSoonResult, staleEnquiries, awaitingClient] = await Promise.all([
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).gte('due_at', taskWindow.now).lt('due_at', taskWindow.tomorrowStart),
      context.supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('completed', false).gte('due_at', taskWindow.tomorrowStart).lt('due_at', taskWindow.next7End),
      context.supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).in('status', ['new', 'contacted']).lt('created_at', staleCutoff),
      context.supabase.from('matters').select('id', { count: 'exact', head: true }).eq('firm_id', data.firmId).eq('status', 'awaiting_client'),
    ]);
    for (const result of [dueTodayResult, dueSoonResult, staleEnquiries, awaitingClient]) fail(result.error);

    // Filter incomplete tasks inside the left join. Only return the six oldest unassigned actions.
    const noTaskResult = await context.supabase.from('matters')
      .select('id,title,reference,client_id,status,opened_on,pending:tasks!tasks_matter_id_firm_id_fkey()', { count: 'exact' })
      .eq('firm_id', data.firmId).neq('status', 'closed')
      .eq('pending.completed', false).is('pending', null)
      .order('opened_on').order('id').limit(6);
    fail(noTaskResult.error);
    const noNextAction = noTaskResult.data ?? [];
    const noActionClientIds = [...new Set(noNextAction.slice(0, 6).map(matter => matter.client_id).filter((id): id is string => !!id))];
    const noActionClients = noActionClientIds.length
      ? await context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', noActionClientIds)
      : { data: [] as Array<{ id: string; name: string }>, error: null };
    fail(noActionClients.error);
    const clientNameById = new Map((noActionClients.data ?? []).map(client => [client.id, client.name]));
    const mattersWithoutNextAction = noNextAction.slice(0, 6).map(matter => ({
      id: matter.id, title: matter.title, reference: matter.reference, status: matter.status, opened_on: matter.opened_on,
      client_name: matter.client_id ? clientNameById.get(matter.client_id) ?? null : null,
    }));

    return {
      counts: {
        clients: clients.count ?? 0,
        matters: matters.count ?? 0,
        enquiries: enquiries.count ?? 0,
        newEnquiries: newEnquiries.count ?? 0,
        openTasks: openTasks.count ?? 0,
        overdueTasks: overdueTasks.count ?? 0,
        unresolvedCourtDates: courtDatesAvailable ? pastCourtEvents.count ?? 0 : 0,
        outstandingInvoices,
        overdueInvoices,
        dueToday: dueTodayResult.count ?? 0,
        dueNext7Days: dueSoonResult.count ?? 0,
        staleEnquiries: staleEnquiries.count ?? 0,
        awaitingClientMatters: awaitingClient.count ?? 0,
        mattersWithoutNextAction: noTaskResult.count ?? 0,
        canViewBilling: !!canViewBilling.data,
      },
      mattersWithoutNextAction,
      billingSummary: canViewBilling.data ? { currencyAware: billingCurrencyAware, currencies: billingByCurrency } : null,
      courtDatesAvailable,
      pastCourtDates: dashboardPastCourtDates,
      tasks: dashboardTasks,
      enquiries: recentEnquiries.data ?? [],
    };
  });


export const updateFirmTask = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => taskEditSchema.parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    if (data.action === 'edit' && data.matterId) {
      const matter = await context.supabase.from('matters').select('id')
        .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Matter not found in this firm.');
    }
    if (data.assigneeId) {
      const membership = await context.supabase.from('firm_memberships').select('user_id')
        .eq('firm_id', data.firmId).eq('user_id', data.assigneeId).eq('status', 'active').maybeSingle();
      fail(membership.error);
      if (!membership.data) throw new Error('Choose an active member of this firm as the assignee.');
    }
    let write = context.supabase.from('tasks').update(taskChanges(data))
      .eq('id', data.taskId).eq('firm_id', data.firmId)
      .eq('updated_at', data.expectedUpdatedAt);
    if (data.action === 'assign') write = write.eq('completed', false);
    const result = await write.select('id,firm_id,matter_id,title,due_at,assignee_id,completed,created_at,updated_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The task changed or is no longer available. Reopen it to review the latest details.');
    return result.data;
  });


export const createFirmDocumentUpload = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    name: z.string().trim().min(1).max(255),
    category: z.string().trim().max(100),
    status: z.enum(['draft','received','reviewed','final','archived']),
    clientId: z.union([z.uuid(), z.literal('')]),
    matterId: z.union([z.uuid(), z.literal('')]),
    folderId: z.union([z.uuid(), z.literal('')]),
    fileSize: z.number().int().positive().max(52428800),
    description: z.string().trim().max(2000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const mimeType = documentMimeType(data.name);
    if (!mimeType) throw new Error('This file type is not permitted for secure document storage.');
    const safeName = data.name.normalize('NFKC').replace(/[\\/]/g, '_').replace(/[\u0000-\u001f]/g, '_').replace(/\.{2,}/g, '.').trim();

    // Keep this narrow result type until the repository's Supabase type-generation
    // workflow can regenerate the schema from the connected database.
    type InitialDocumentUpload = {
      id: string;
      name: string;
      storage_path: string;
      file_size: number;
      mime_type: string;
      version_id: string;
    };
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: InitialDocumentUpload | null; error: { message: string } | null }>;
    const result = await rpc('create_document_with_initial_version', {
      _firm_id: data.firmId,
      _name: data.name,
      _category: data.category || null,
      _status: data.status,
      _client_id: data.clientId || null,
      _matter_id: data.matterId || null,
      _folder_id: data.folderId || null,
      _file_size: data.fileSize,
      _description: data.description?.trim() || null,
      _tags: data.tags ?? [],
      _mime_type: mimeType,
      _filename: safeName,
    });
    fail(result.error);
    if (!result.data?.id || !result.data.storage_path || !result.data.version_id) {
      throw new Error('The secure upload record could not be prepared.');
    }
    return result.data;
  });


export const createFirmDocumentDownloadUrl = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ documentId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const document = await context.supabase.from('documents')
      .select('id,name,current_version_id,status')
      .eq('id', data.documentId).eq('firm_id', data.firmId).maybeSingle();
    fail(document.error);
    if (!document.data?.current_version_id) throw new Error('This document has no available file version.');
    const version = await context.supabase.from('document_versions')
      .select('document_id,storage_path,original_filename,status,file_size,content_sha256')
      .eq('id', document.data.current_version_id)
      .eq('document_id', data.documentId).eq('firm_id', data.firmId).maybeSingle();
    fail(version.error);
    if (!version.data || version.data.status !== 'available') throw new Error('The current document version is not available.');
    const signed = await context.supabase.storage.from('legal-documents')
      .createSignedUrl(version.data.storage_path, 60, { download: version.data.original_filename });
    fail(signed.error);
    if (!signed.data?.signedUrl) throw new Error('A secure download link could not be created.');
    const logged = await context.supabase.rpc('record_document_download_link', {
      _firm_id: data.firmId, _document_id: data.documentId, _version_id: document.data.current_version_id,
    });
    fail(logged.error);
    return { signedUrl: signed.data.signedUrl, name: version.data.original_filename, fileSize: version.data.file_size, contentSha256: version.data.content_sha256 };
  });


export const markFirmDocumentUploadFailed = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ documentId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('documents')
      .update({ status: 'upload_failed' })
      .eq('id', data.documentId).eq('firm_id', data.firmId).eq('created_by', context.userId)
      .select('id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('The failed upload record could not be updated.');
    return result.data;
  });


export const updateFirmDocument = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    documentId: z.uuid(),
    name: z.string().trim().min(1).max(255),
    category: z.string().trim().max(100),
    status: z.string().trim().min(1).max(40),
    matterId: z.union([z.uuid(), z.literal('')]),
    clientId: z.union([z.uuid(), z.literal('')]).optional(),
    folderId: z.union([z.uuid(), z.literal('')]).optional(),
    description: z.string().trim().max(2000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    let resolvedClientId = data.clientId === undefined ? '' : data.clientId;
    if (data.matterId) {
      const matter = await context.supabase.from('matters').select('id,client_id')
        .eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error);
      if (!matter.data) throw new Error('Choose a matter belonging to this firm.');
      if (!resolvedClientId) resolvedClientId = matter.data.client_id ?? '';
      if (resolvedClientId && matter.data.client_id !== resolvedClientId) throw new Error('The selected matter must belong to the selected client.');
    }
    if (resolvedClientId) {
      const client = await context.supabase.from('clients').select('id')
        .eq('id', resolvedClientId).eq('firm_id', data.firmId).maybeSingle();
      fail(client.error);
      if (!client.data) throw new Error('Choose a client belonging to this firm.');
    }

    const resolvedFolderId = data.folderId;
    if (resolvedFolderId) {
      const folder = await context.supabase.from('document_folders').select('id,scope,client_id,matter_id')
        .eq('id', resolvedFolderId).eq('firm_id', data.firmId).maybeSingle();
      fail(folder.error);
      if (!folder.data) throw new Error('Choose a folder belonging to this firm.');
      if (folder.data.scope === 'firm' && (resolvedClientId || data.matterId)) throw new Error('Firm folders are only for general firm documents.');
      if (folder.data.scope === 'client' && folder.data.client_id !== resolvedClientId) throw new Error('Choose a folder belonging to the selected client.');
      if (folder.data.scope === 'matter' && folder.data.matter_id !== data.matterId) throw new Error('Choose a folder belonging to the selected matter.');
    }

    const result = await context.supabase.from('documents').update({
      name: data.name,
      category: data.category || null,
      status: data.status,
      ...(data.description !== undefined ? { description: data.description || null } : {}),
      ...(data.tags !== undefined ? { tags: data.tags } : {}),
      client_id: resolvedClientId || null,
      matter_id: data.matterId || null,
      ...(data.folderId !== undefined ? { folder_id: resolvedFolderId || null } : {}),
    }).eq('id', data.documentId).eq('firm_id', data.firmId)
      .select('id,name,category,description,tags,status,client_id,matter_id,folder_id,created_at').single();
    fail(result.error);
    return result.data;
  });





const personalPreferencesSchema = z.object({
  theme: z.enum(['system','light','dark']),
  accent: z.enum(['terracotta','slate','forest','ocean','custom']),
  paletteMode: z.enum(['colour','monochrome']).default('colour'),
  accentIntensity: z.number().int().min(0).max(100).default(55),
  customThemes: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) })).default([]),
  customThemeId: z.string().uuid().nullable().default(null),
  density: z.enum(['comfortable','compact']),
  timezone: z.string().trim().min(1).max(80),
  weekStart: z.enum(['monday','sunday']),
  calendarView: z.enum(['day','week','month','agenda']),
  dateFormat: z.enum(['dd/mm/yyyy','yyyy-mm-dd','mm/dd/yyyy']),
  notifications: z.object({
    tasks: z.boolean(),
    court: z.boolean(),
    enquiries: z.boolean(),
    billing: z.boolean(),
    documents: z.boolean(),
  }),
  reducedMotion: z.boolean(),
  highContrast: z.boolean(),
});

export const getUserPreferences = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.from('user_preferences')
      .select('preferences').eq('user_id', context.userId).maybeSingle();
    fail(result.error);
    return result.data ? personalPreferencesSchema.parse(result.data.preferences) : null;
  });

export const saveUserPreferences = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => personalPreferencesSchema.parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('user_preferences').upsert({
      user_id: context.userId,
      preferences: data,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' }).select('updated_at').single();
    fail(result.error);
    if (!result.data) throw new Error('Your personal preferences could not be saved.');
    return { updatedAt: result.data.updated_at };
  });

const documentLibraryPreferencesSchema = z.object({
  columns: z.object({
    client: z.boolean(),
    matter: z.boolean(),
    folder: z.boolean(),
    category: z.boolean(),
    status: z.boolean(),
    fileSize: z.boolean(),
    dateAdded: z.boolean(),
  }),
  viewMode: z.enum(['list','grid']),
  density: z.enum(['comfortable','compact']),
  expandedFolderIds: z.array(z.uuid()).max(5000),
});

export const getFirmDocumentLibraryPreferences = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('firm_member_preferences')
      .select('value').eq('firm_id', data.firmId).eq('user_id', context.userId)
      .eq('section', 'document_library').maybeSingle();
    fail(result.error);
    return result.data ? documentLibraryPreferencesSchema.parse(result.data.value) : null;
  });

export const saveFirmDocumentLibraryPreferences = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    value: documentLibraryPreferencesSchema,
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('firm_member_preferences').upsert({
      firm_id: data.firmId,
      user_id: context.userId,
      section: 'document_library',
      value: data.value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'firm_id,user_id,section' }).select('updated_at').single();
    fail(result.error);
    if (!result.data) throw new Error('Your document library preferences could not be saved.');
    return { updatedAt: result.data.updated_at };
  });

const documentSavedViewFiltersSchema = z.object({
  search: z.string().max(100),
  folder: z.string().max(100),
  folderId: z.string().uuid().or(z.literal('')),
  clientFilter: z.string().max(100),
  matterFilter: z.string().max(100),
  statusFilter: z.string().max(40),
  categoryFilter: z.string().max(100),
  sortBy: z.string().max(40),
  quickView: z.enum(['all','review','final','archived','uncategorised','no-matter','needs-filing','unfiled','missing-client','orphaned-matter','no-file']),
  recentOnly: z.boolean(),
  dateRange: z.enum(['all','7','30','90']),
  filingScope: z.enum(['all','unlinked','client','matter']),
});

export const getFirmDocumentSavedViews = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('document_saved_views')
      .select('id,name,filters,updated_at')
      .eq('firm_id', data.firmId)
      .order('updated_at', { ascending: false })
      .order('name', { ascending: true }).limit(50);
    fail(result.error);
    return (result.data ?? []).map(view => ({
      id: view.id,
      name: view.name,
      filters: view.filters as unknown as z.infer<typeof documentSavedViewFiltersSchema>,
      updatedAt: view.updated_at,
    }));
  });

export const saveFirmDocumentSavedView = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    filters: documentSavedViewFiltersSchema,
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const ownedView = await context.supabase.from('document_saved_views')
      .select('id').eq('id', data.id).eq('firm_id', data.firmId)
      .eq('user_id', context.userId).maybeSingle();
    fail(ownedView.error);
    if (!ownedView.data) {
      const count = await context.supabase.from('document_saved_views')
        .select('id', { count: 'exact', head: true })
        .eq('firm_id', data.firmId).eq('user_id', context.userId);
      fail(count.error);
      if ((count.count ?? 0) >= 50) throw new Error('You can save up to 50 document views. Delete an existing view before creating another.');
    }
    const result = await context.supabase.from('document_saved_views').upsert({
      id: data.id,
      firm_id: data.firmId,
      user_id: context.userId,
      name: data.name,
      filters: data.filters,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' }).select('id,name,filters,updated_at').single();
    if (result.error?.code === '23505') throw new Error('A saved view with this name already exists. Choose another name.');
    fail(result.error);
    if (!result.data) throw new Error('The saved document view could not be returned after saving.');
    return {
      id: result.data.id,
      name: result.data.name,
      filters: result.data.filters as unknown as z.infer<typeof documentSavedViewFiltersSchema>,
      updatedAt: result.data.updated_at,
    };
  });


export const importFirmDocumentSavedViews = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    views: z.array(z.object({
      name: z.string().trim().min(1).max(80),
      filters: documentSavedViewFiltersSchema,
    })).min(1).max(50),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const names = data.views.map(view => view.name.toLocaleLowerCase());
    if (new Set(names).size !== names.length) throw new Error('Imported saved views must have unique names.');
    const existing = await context.supabase.from('document_saved_views')
      .select('id', { count: 'exact', head: true })
      .eq('firm_id', data.firmId).eq('user_id', context.userId);
    fail(existing.error);
    if ((existing.count ?? 0) > 0) return 0;
    const rows = data.views.map(view => ({
      firm_id: data.firmId,
      user_id: context.userId,
      name: view.name,
      filters: view.filters,
    }));
    const result = await context.supabase.from('document_saved_views').insert(rows).select('id');
    if (result.error?.code === '23505') throw new Error('Some imported saved view names already exist.');
    fail(result.error);
    return result.data?.length ?? 0;
  });

export const deleteFirmDocumentSavedView = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ viewId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('document_saved_views')
      .delete().eq('id', data.viewId).eq('firm_id', data.firmId).eq('user_id', context.userId)
      .select('id').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('This saved view could not be found.');
    return result.data.id;
  });

/** Re-authorize a global-search selection without walking earlier library pages. */
export const getFirmDocumentById = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ documentId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.from('documents')
      .select('id,name,category,description,tags,status,client_id,matter_id,folder_id,storage_path,file_size,mime_type,current_version_id,created_at')
      .eq('firm_id', data.firmId).eq('id', data.documentId).maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('This document is no longer available to you.');
    return result.data;
  });

export const getFirmDocumentPage = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    before: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid(), legacy: z.boolean().optional() }).optional(),
    limit: z.number().int().min(1).max(100).default(100),
    search: z.string().trim().max(100).optional(),
    filters: registerFilters.optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    if (data.filters && !data.before?.legacy) {
      const result = await context.supabase.rpc('document_register_page', {
        _firm_id: data.firmId,
        _search: data.search?.trim() ?? '',
        ...(data.before ? { _before_created_at: data.before.createdAt, _before_id: data.before.id } : {}),
        _limit: data.limit,
        _filters: data.filters,
      });
      // Restrict compatibility fallback to older installations missing this RPC.
      if (data.before || result.error?.code !== 'PGRST202') {
        fail(result.error);
        const payload = z.object({
          total: z.number().int().nonnegative(),
          records: z.array(z.object({ id: z.uuid(), matter_exists: z.boolean() }).passthrough()),
          nextCursor: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() }).nullable(),
          libraryCounts: data.before ? registerCounts.nullable() : registerCounts,
        }).parse(result.data);
        return {
          records: payload.records as unknown as Tables<'documents'>[],
          total: payload.total,
          nextCursor: payload.nextCursor,
          libraryCounts: payload.libraryCounts,
          matterIntegrityMetadataAvailable: true,
        };
      }
    }
    const searchRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { records: Array<Record<string, unknown>>; total: number; nextCursor: { createdAt: string; id: string } | null; matterIntegrityMetadataAvailable?: boolean } | null; error: { message: string } | null }>;
    const result = await searchRpc('search_firm_documents', {
      _firm_id: data.firmId,
      _search: data.search?.trim() ?? '',
      _before_created_at: data.before?.createdAt ?? null,
      _before_id: data.before?.id ?? null,
      _limit: data.limit,
    });
    fail(result.error);
    const payload = result.data ?? { records: [], total: 0, nextCursor: null };
    if (payload.nextCursor) Object.assign(payload.nextCursor, { legacy: true });
    return {
      records: (payload.records ?? []) as unknown as Tables<'documents'>[],
      total: Number(payload.total ?? 0),
      nextCursor: payload.nextCursor ?? null,
      libraryCounts: null,
      matterIntegrityMetadataAvailable: payload.matterIntegrityMetadataAvailable === true,
    };
  });

export const getFirmDocumentFolders = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const folders: Array<{
      id: string; firm_id: string; parent_id: string | null; name: string; scope: string;
      client_id: string | null; matter_id: string | null; created_at: string; updated_at: string;
    }> = [];
    const pageSize = 1000;
    const maximumFolders = 20000;
    for (let offset = 0; offset <= maximumFolders; offset += pageSize) {
      const result = await context.supabase.from('document_folders')
        .select('id,firm_id,parent_id,name,scope,client_id,matter_id,created_at,updated_at')
        .eq('firm_id', data.firmId)
        .order('name', { ascending: true }).order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      fail(result.error);
      const page = result.data ?? [];
      folders.push(...page);
      if (page.length < pageSize) return folders;
      if (offset >= maximumFolders) {
        throw new Error('This firm has more than 20,000 document folders. Narrow the filing structure before continuing.');
      }
    }
    return folders;
  });

export const createFirmDocumentFolder = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    name: z.string().trim().min(1).max(120),
    scope: z.enum(['firm','client','matter']),
    clientId: z.union([z.uuid(), z.literal('')]).optional(),
    matterId: z.union([z.uuid(), z.literal('')]).optional(),
    parentId: z.union([z.uuid(), z.literal('')]).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    let clientId = data.clientId || '';
    if (data.scope === 'client' && !clientId) throw new Error('Choose a client for this folder.');
    if (data.scope === 'matter' && !data.matterId) throw new Error('Choose a matter for this folder.');
    if (data.scope === 'firm') { clientId = ''; }
    if (data.scope === 'client') {
      const client = await context.supabase.from('clients').select('id').eq('id', clientId).eq('firm_id', data.firmId).maybeSingle();
      fail(client.error); if (!client.data) throw new Error('Choose a client belonging to this firm.');
    }
    if (data.scope === 'matter') {
      const matter = await context.supabase.from('matters').select('id,client_id').eq('id', data.matterId!).eq('firm_id', data.firmId).maybeSingle();
      fail(matter.error); if (!matter.data) throw new Error('Choose a matter belonging to this firm.');
      if (clientId && clientId !== matter.data.client_id) throw new Error('The matter does not belong to the selected client.');
      clientId = matter.data.client_id ?? '';
    }
    if (data.parentId) {
      const parent = await context.supabase.from('document_folders').select('id,scope,client_id,matter_id')
        .eq('id', data.parentId).eq('firm_id', data.firmId).maybeSingle();
      fail(parent.error);
      if (!parent.data) throw new Error('Choose a parent folder belonging to this firm.');
      if (parent.data.scope !== data.scope || parent.data.client_id !== (clientId || null) || parent.data.matter_id !== (data.scope === 'matter' ? data.matterId || null : null)) {
        throw new Error('A new folder must use the same filing destination as its parent. Choose a matching parent folder or create it at the root of this destination.');
      }
      const folderTree = await context.supabase.from('document_folders')
        .select('id,parent_id').eq('firm_id', data.firmId);
      fail(folderTree.error);
      if (wouldCreateDocumentFolderCycle(folderTree.data ?? [], '__new_document_folder__', data.parentId)) {
        throw new Error('This parent belongs to a circular folder structure. Repair the folder hierarchy before creating a subfolder here.');
      }
    }
    const result = await context.supabase.from('document_folders').insert({
      firm_id: data.firmId, name: data.name, scope: data.scope,
      client_id: clientId || null, matter_id: data.scope === 'matter' ? data.matterId || null : null,
      parent_id: data.parentId || null,
    }).select('id,firm_id,parent_id,name,scope,client_id,matter_id,created_at,updated_at').single();
    failDocumentFolderWrite(result.error); return result.data;
  });


export const moveFirmDocumentFolder = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    folderId: z.uuid(),
    parentId: z.union([z.uuid(), z.literal('')]),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const folder = await context.supabase.from('document_folders')
      .select('id,scope,client_id,matter_id').eq('id', data.folderId).eq('firm_id', data.firmId).maybeSingle();
    fail(folder.error);
    if (!folder.data) throw new Error('Folder not found in this firm.');

    if (data.parentId) {
      if (data.parentId === data.folderId) throw new Error('A folder cannot be moved inside itself.');
      const parent = await context.supabase.from('document_folders')
        .select('id,scope,client_id,matter_id').eq('id', data.parentId).eq('firm_id', data.firmId).maybeSingle();
      fail(parent.error);
      if (!parent.data) throw new Error('Choose a parent folder belonging to this firm.');
      if (parent.data.scope !== folder.data.scope || parent.data.client_id !== folder.data.client_id || parent.data.matter_id !== folder.data.matter_id) {
        throw new Error('A folder can only be moved under another folder in the same filing destination.');
      }
    }

    if (data.parentId) {
      const folderTree = await context.supabase.from('document_folders')
        .select('id,parent_id').eq('firm_id', data.firmId);
      fail(folderTree.error);
      if (wouldCreateDocumentFolderCycle(folderTree.data ?? [], data.folderId, data.parentId)) {
        throw new Error('This move would create a circular folder structure. Choose a folder outside this folder and its descendants.');
      }
    }

    const result = await context.supabase.from('document_folders')
      .update({ parent_id: data.parentId || null })
      .eq('id', data.folderId).eq('firm_id', data.firmId)
      .select('id,firm_id,parent_id,name,scope,client_id,matter_id,created_at,updated_at').single();
    failDocumentFolderWrite(result.error);
    return result.data;
  });


export const deleteFirmDocumentFolder = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ folderId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const folder = await context.supabase.from('document_folders')
      .select('id').eq('id', data.folderId).eq('firm_id', data.firmId).maybeSingle();
    fail(folder.error);
    if (!folder.data) throw new Error('Folder not found in this firm.');

    const [documents, children] = await Promise.all([
      context.supabase.from('documents').select('id', { count: 'exact', head: true })
        .eq('firm_id', data.firmId).eq('folder_id', data.folderId),
      context.supabase.from('document_folders').select('id', { count: 'exact', head: true })
        .eq('firm_id', data.firmId).eq('parent_id', data.folderId),
    ]);
    fail(documents.error);
    fail(children.error);
    if ((documents.count ?? 0) > 0) throw new Error('Move the documents out of this folder before deleting it.');
    if ((children.count ?? 0) > 0) throw new Error('Move or delete the subfolders before deleting this folder.');

    const result = await context.supabase.from('document_folders').delete()
      .eq('id', data.folderId).eq('firm_id', data.firmId).select('id').single();
    fail(result.error);
    return result.data;
  });


export const renameFirmDocumentFolder = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ folderId: z.uuid(), name: z.string().trim().min(1).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.from('document_folders').update({ name: data.name })
      .eq('id', data.folderId).eq('firm_id', data.firmId)
      .select('id,firm_id,parent_id,name,scope,client_id,matter_id,created_at,updated_at').single();
    failDocumentFolderWrite(result.error); return result.data;
  });


export const getFirmDocumentVersions = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    documentId: z.uuid(),
    beforeVersionNumber: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(100).default(50),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    let query = context.supabase.from('document_versions')
      .select('id,document_id,version_number,original_filename,mime_type,file_size,storage_path,uploaded_by,uploaded_at,version_note,status,storage_cleaned_at,content_sha256', data.beforeVersionNumber === undefined ? { count: 'exact' } : {})
      .eq('firm_id', data.firmId).eq('document_id', data.documentId)
      .order('version_number', { ascending: false });
    if (data.beforeVersionNumber !== undefined) query = query.lt('version_number', data.beforeVersionNumber);
    const result = await query.limit(data.limit + 1);
    fail(result.error);
    const hasMore = (result.data?.length ?? 0) > data.limit;
    const pageRecords = (result.data ?? []).slice(0, data.limit);
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const profileById = new Map(directory.map(profile => [profile.user_id, profile]));
    const document = await context.supabase.from('documents')
      .select('current_version_id').eq('id', data.documentId).eq('firm_id', data.firmId).maybeSingle();
    fail(document.error);
    const records = pageRecords.map(version => ({
      ...version,
      storage_path: version.status === 'uploading' && version.uploaded_by === context.userId
        ? version.storage_path : null,
      is_current: version.id === document.data?.current_version_id,
      can_cleanup: version.status === 'failed' && version.uploaded_by === context.userId,
      can_resume: version.status === 'uploading' && version.uploaded_by === context.userId,
      uploader_name: profileById.get(version.uploaded_by)?.full_name
        || profileById.get(version.uploaded_by)?.email || 'Firm member',
    }));
    return {
      records,
      total: data.beforeVersionNumber === undefined ? result.count ?? 0 : 0,
      nextCursor: hasMore ? pageRecords[pageRecords.length - 1]?.version_number ?? null : null,
    };
  });

export const createFirmDocumentVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    documentId: z.uuid(),
    fileName: z.string().trim().min(1).max(255),
    fileSize: z.number().int().positive().max(52428800),
    versionNote: z.string().trim().max(1000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const mimeType = documentMimeType(data.fileName);
    if (!mimeType) throw new Error('This file type is not permitted for secure document storage.');
    const result = await context.supabase.rpc('create_document_version', {
      _firm_id: data.firmId,
      _document_id: data.documentId,
      _filename: data.fileName,
      _mime_type: mimeType,
      _file_size: data.fileSize,
      ...(data.versionNote !== undefined ? { _version_note: data.versionNote } : {}),
    });
    fail(result.error);
    return result.data;
  });

export const recordFirmDocumentVersionChecksum = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    versionId: z.uuid(),
    contentSha256: z.string().regex(/^[0-9a-f]{64}$/),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('record_document_version_checksum', {
      _firm_id: data.firmId,
      _version_id: data.versionId,
      _content_sha256: data.contentSha256,
    });
    fail(result.error);
    return true;
  });

export const findFirmDocumentDuplicates = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    contentSha256: z.string().regex(/^[0-9a-f]{64}$/),
    excludeDocumentId: z.uuid().optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const duplicateRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<{
      document_id: string;
      document_name: string;
      matter_id: string | null;
      client_id: string | null;
      created_at: string;
    }> | null; error: { message: string } | null }>;
    const result = await duplicateRpc('find_accessible_document_duplicates', {
      _firm_id: data.firmId,
      _content_sha256: data.contentSha256,
      _exclude_document_id: data.excludeDocumentId ?? null,
    });
    fail(result.error);
    return result.data ?? [];
  });

export const finalizeFirmDocumentVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ versionId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('finalize_document_version', {
      _firm_id: data.firmId, _version_id: data.versionId,
    });
    const quarantine = quarantineResult(result.error);
    if (!quarantine) {
      fail(result.error);
      if (result.data?.status !== 'available' || result.data.id !== data.versionId)
        throw new Error('Document release could not be confirmed.');
    }
    return { quarantine };
  });

export const failFirmDocumentVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ versionId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('fail_document_version', {
      _firm_id: data.firmId, _version_id: data.versionId,
    });
    fail(result.error);
    return true;
  });

export const getFirmDocumentActivity = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    documentId: z.uuid(),
    before: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() }).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    let query = context.supabase.from('document_activity')
      .select('id,document_id,version_id,actor_id,action,details,created_at', data.before ? {} : { count: 'exact' })
      .eq('firm_id', data.firmId).eq('document_id', data.documentId)
      .order('created_at', { ascending: false }).order('id', { ascending: false });
    if (data.before) {
      query = query.or(`created_at.lt.${data.before.createdAt},and(created_at.eq.${data.before.createdAt},id.lt.${data.before.id})`);
    }
    const result = await query.limit(data.limit + 1);
    fail(result.error);
    const hasMore = (result.data?.length ?? 0) > data.limit;
    const pageRecords = (result.data ?? []).slice(0, data.limit);
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const profileById = new Map(directory.map(profile => [profile.user_id, profile]));
    const records = pageRecords.map(event => {
      const details = (event.details ?? {}) as Record<string, unknown>;
      const labels: Record<string, string> = {
        upload_started: 'Upload started',
        version_uploaded: 'Version uploaded',
        upload_failed: 'Upload failed',
        document_details_updated: 'Filing details changed',
        download_link_created: 'Secure download link created',
        preview_link_created: 'Secure preview opened',
        failed_file_removed: 'Failed file removed',
      };
      const fields = Array.isArray(details['changed_fields'])
        ? details['changed_fields'].filter((field): field is string => typeof field === 'string').join(', ')
        : '';
      const summary = event.action === 'document_details_updated'
        ? (fields ? `Changed: ${fields}` : 'Filing details updated')
        : typeof details['filename'] === 'string' ? details['filename']
        : typeof details['meaning'] === 'string' ? details['meaning'] : '';
      return {
        ...event,
        action_label: labels[event.action] ?? 'Document activity',
        summary,
        actor_name: event.actor_id
          ? profileById.get(event.actor_id)?.full_name || profileById.get(event.actor_id)?.email || 'Firm member'
          : 'Former member',
      };
    });
    const last = pageRecords[pageRecords.length - 1];
    return {
      records,
      total: data.before ? 0 : result.count ?? 0,
      nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
    };
  });

export const createFirmDocumentVersionPreviewUrl = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ versionId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const version = await context.supabase.from('document_versions')
      .select('document_id,storage_path,original_filename,mime_type,status,file_size,content_sha256')
      .eq('id', data.versionId).eq('firm_id', data.firmId).maybeSingle();
    fail(version.error);
    const supportedTypes = ['application/pdf','image/jpeg','image/png','image/webp','image/gif'];
    if (!version.data || version.data.status !== 'available' || !supportedTypes.includes(version.data.mime_type ?? '')) {
      throw new Error('This file type is not supported for secure preview.');
    }
    const signed = await context.supabase.storage.from('legal-documents')
      .createSignedUrl(version.data.storage_path, 60);
    fail(signed.error);
    if (!signed.data?.signedUrl) throw new Error('A secure preview link could not be created.');
    const logged = await context.supabase.rpc('record_document_preview_link', {
      _firm_id: data.firmId, _document_id: version.data.document_id, _version_id: data.versionId,
    });
    fail(logged.error);
    return { signedUrl: signed.data.signedUrl, name: version.data.original_filename, mimeType: version.data.mime_type, fileSize: version.data.file_size, contentSha256: version.data.content_sha256 };
  });

export const createFirmDocumentVersionDownloadUrl = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ versionId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const version = await context.supabase.from('document_versions')
      .select('document_id,storage_path,original_filename,status,file_size,content_sha256')
      .eq('id', data.versionId).eq('firm_id', data.firmId).maybeSingle();
    fail(version.error);
    if (!version.data || version.data.status !== 'available') throw new Error('This version is not available for download.');
    const signed = await context.supabase.storage.from('legal-documents')
      .createSignedUrl(version.data.storage_path, 60, { download: version.data.original_filename });
    fail(signed.error);
    if (!signed.data?.signedUrl) throw new Error('A secure download link could not be created.');
    const logged = await context.supabase.rpc('record_document_download_link', {
      _firm_id: data.firmId, _document_id: version.data.document_id, _version_id: data.versionId,
    });
    fail(logged.error);
    return { signedUrl: signed.data.signedUrl, name: version.data.original_filename, fileSize: version.data.file_size, contentSha256: version.data.content_sha256 };
  });


export const cleanupFailedFirmDocumentVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ versionId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const version = await context.supabase.from('document_versions')
      .select('storage_path,status,uploaded_by,storage_cleaned_at')
      .eq('id', data.versionId).eq('firm_id', data.firmId).maybeSingle();
    fail(version.error);
    if (!version.data || version.data.status !== 'failed' || version.data.uploaded_by !== context.userId) {
      throw new Error('Only your own failed upload can be cleaned up.');
    }
    if (!version.data.storage_cleaned_at) {
      const removed = await context.supabase.storage.from('legal-documents').remove([version.data.storage_path]);
      fail(removed.error);
    }
    // This RPC is introduced by a repository migration; keep the cast narrow
    // until generated Supabase types are refreshed from the deployed schema.
    const cleanupRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: boolean | null; error: { message: string } | null }>;
    const completed = await cleanupRpc('complete_failed_document_version_cleanup', {
      _firm_id: data.firmId, _version_id: data.versionId,
    });
    fail(completed.error);
    if (!completed.data) throw new Error('The failed version could not be removed.');
    return true;
  });


export const getMatterAccess = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const owner = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(owner.error);
    if (!owner.data) throw new Error('Only active firm owners can manage matter access.');
    const matter = await context.supabase.from('matters')
      .select('id,is_restricted').eq('id', data.matterId).eq('firm_id', data.firmId).maybeSingle();
    fail(matter.error);
    if (!matter.data) throw new Error('Matter not found in this firm.');
    const grants = await context.supabase.from('matter_access_grants')
      .select('user_id').eq('matter_id', data.matterId).eq('firm_id', data.firmId);
    fail(grants.error);
    return { isRestricted: matter.data.is_restricted, userIds: (grants.data ?? []).map(row => row.user_id) };
  });

export const setMatterAccess = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    matterId: z.uuid(),
    restricted: z.boolean(),
    userIds: z.array(z.uuid()).max(200).default([]),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('set_matter_access', {
      _firm_id: data.firmId,
      _matter_id: data.matterId,
      _restricted: data.restricted,
      _user_ids: data.userIds,
    });
    fail(result.error);
    return true;
  });


export const getMatterAccessActivity = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const owner = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner'] });
    fail(owner.error);
    if (!owner.data) throw new Error('Only active firm owners can view matter access history.');
    const result = await context.supabase.from('matter_access_activity')
      .select('id,actor_id,action,details,created_at')
      .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
      .order('created_at', { ascending: false }).limit(30);
    fail(result.error);
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const profileById = new Map(directory.map(profile => [profile.user_id, profile]));
    return (result.data ?? []).map(event => {
      const details = (event.details ?? {}) as Record<string, unknown>;
      const ids = Array.isArray(details['authorised_user_ids']) ? details['authorised_user_ids'] : [];
      const actionLabel = event.action === 'matter_restricted' ? 'Matter restricted'
        : event.action === 'matter_unrestricted' ? 'Matter made unrestricted'
        : 'Authorised members changed';
      return {
        ...event,
        action_label: actionLabel,
        summary: details['restricted'] === true
          ? (ids.length ? `${ids.length} authorised member(s), plus firm owners` : 'Firm owners only')
          : 'All active firm members',
        actor_name: event.actor_id
          ? profileById.get(event.actor_id)?.full_name || profileById.get(event.actor_id)?.email || 'Firm member'
          : 'Former member',
      };
    });
  });


export const getFirmAnalytics = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => z.object({
    firmId: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
    const result = await rpc('get_firm_analytics', {
      _firm_id: data.firmId,
      _from: data.from,
      _to: data.to,
    });
    fail(result.error);
    return result.data as AnalyticsResult;
  });

export const getDocumentActivity = createServerFn({method:'GET'})
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>firmInput.parse(input))
  .handler(async ({data,context})=>{
    setResponseHeader('Cache-Control','private, no-store');
    const access = await context.supabase.rpc('is_firm_member',{_firm:data.firmId});
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const since = new Date(Date.now()-86_400_000).toISOString();
    const result = await context.supabase.from('documents').select('id',{head:true,count:'exact'})
      .eq('firm_id',data.firmId).gte('created_at',since);
    fail(result.error);
    return result.count ?? 0;
  });

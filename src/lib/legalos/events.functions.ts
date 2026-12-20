import { loadFirmMemberDirectory } from '@/lib/legalos/member-directory';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { BAIL_STATUSES, DISCLOSURE_STATUSES, EVENT_KINDS, EVENT_STATUSES, LEGAL_AID_STATUSES, isValidEventInterval } from '@/lib/legalos/event-utils';

const firmInput = z.object({ firmId: z.uuid() });
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).transform(value => value || null);
const isoDate = z.string().refine(value => Number.isFinite(new Date(value).getTime()), 'Enter a valid date and time.').transform(value => new Date(value).toISOString());
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }

const eventColumns = 'id,matter_id,kind,title,starts_at,ends_at,court,location,notes,outcome,status,created_at';

/** Court dates for the whole firm in a window (defaults to a month back to three months ahead). */
export const getFirmEvents = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    from: isoDate.optional(), to: isoDate.optional(), status: z.enum(EVENT_STATUSES).optional(),
    offset: z.number().int().min(0).max(10000000).default(0),
    limit: z.number().int().min(1).max(100).default(100),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const now = Date.now();
    const from = data.from ?? new Date(now - 31 * 24 * 3600 * 1000).toISOString();
    const to = data.to ?? new Date(now + 92 * 24 * 3600 * 1000).toISOString();
    const baseQuery = context.supabase.from('matter_events').select(eventColumns, { count: 'exact' })
      .eq('firm_id', data.firmId).gte('starts_at', from).lt('starts_at', to);
    const filteredQuery = data.status ? baseQuery.eq('status', data.status) : baseQuery;
    const events = await filteredQuery
      .order('starts_at', { ascending: true }).order('id', { ascending: true })
      .range(data.offset, data.offset + data.limit - 1);
    fail(events.error);
    const rows = events.data ?? [];
    const matterIds = [...new Set(rows.map(row => row.matter_id))];
    const matters = matterIds.length
      ? await context.supabase.from('matters').select('id,title,reference,client_id,responsible_user_id').eq('firm_id', data.firmId).in('id', matterIds)
      : { data: [], error: null };
    fail(matters.error);
    const clientIds = [...new Set((matters.data ?? []).map(matter => matter.client_id).filter((id): id is string => !!id))];
    const clients = clientIds.length
      ? await context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', clientIds)
      : { data: [], error: null };
    fail(clients.error);
    const clientById = new Map((clients.data ?? []).map(client => [client.id, client.name]));
    const directory = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const profileById = new Map(directory.map(profile => [profile.user_id, profile.full_name || profile.email || 'Firm member']));
    const matterById = new Map((matters.data ?? []).map(matter => [matter.id, matter]));
    return {
      events: rows.map(row => {
        const matter = matterById.get(row.matter_id);
        return { ...row, matter_title: matter?.title ?? null, matter_reference: matter?.reference ?? null, client_name: matter?.client_id ? clientById.get(matter.client_id) ?? null : null, responsible_user_id: matter?.responsible_user_id ?? null, responsible_name: matter?.responsible_user_id ? profileById.get(matter.responsible_user_id) ?? null : null };
      }),
      total: events.count ?? 0,
      offset: data.offset,
      limit: data.limit,
    };
  });

/** Active matters that have no future court date or deadline, so nothing is left without a next date. */
export const getMattersWithoutFutureDate = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');
    const result = await context.supabase.rpc('get_matters_without_future_date', { _firm_id: data.firmId });
    fail(result.error);
    return result.data ?? [];
  });

/** Dates and defence details for one matter. */
export const getMatterDates = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ matterId: z.uuid(), offset: z.number().int().min(0).max(10000000).default(0), limit: z.number().int().min(1).max(100).default(100) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const [events, matter] = await Promise.all([
      context.supabase.from('matter_events').select(eventColumns, { count: 'exact' })
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('starts_at', { ascending: false }).order('id', { ascending: false })
        .range(data.offset, data.offset + data.limit - 1),
      context.supabase.from('matters').select('id,court,charges,bail_status,legal_aid_status,legal_aid_reference,disclosure_status').eq('firm_id', data.firmId).eq('id', data.matterId).maybeSingle(),
    ]);
    fail(events.error);
    fail(matter.error);
    if (!matter.data) throw new Error('Matter not found.');
    return { events: events.data ?? [], matter: matter.data, total: events.count ?? 0, offset: data.offset, limit: data.limit };
  });

const eventFields = z.object({
  kind: z.enum(EVENT_KINDS),
  title: text(200).min(1, 'Enter a title.'),
  startsAt: isoDate,
  endsAt: isoDate.nullable().optional(),
  court: optionalText(200).optional(),
  location: optionalText(200).optional(),
  notes: optionalText(4000).optional(),
});

export const createMatterEvent = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ matterId: z.uuid() }).extend(eventFields.shape).parse(input))
  .handler(async ({ data, context }) => {
    if (!isValidEventInterval(data.startsAt, data.endsAt ?? null)) {
      throw new Error('The end time must be later than the start time.');
    }
    const result = await context.supabase.from('matter_events').insert({
      firm_id: data.firmId, matter_id: data.matterId, kind: data.kind, title: data.title,
      starts_at: data.startsAt, ends_at: data.endsAt ?? null, court: data.court ?? null, location: data.location ?? null, notes: data.notes ?? null,
    }).select('id').single();
    fail(result.error);
    return result.data;
  });

/** Atomically preserves an old date as adjourned and creates its replacement. */
export const adjournMatterEvent = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    id: z.uuid(),
    kind: z.enum(EVENT_KINDS),
    title: text(200).min(1),
    startsAt: isoDate,
    endsAt: isoDate.nullable().optional(),
    court: optionalText(200).optional(),
    location: optionalText(200).optional(),
    notes: optionalText(4000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    if (!isValidEventInterval(data.startsAt, data.endsAt ?? null)) {
      throw new Error('The end time must be later than the start time.');
    }
    const result = await context.supabase.rpc('adjourn_matter_event', {
      _firm_id: data.firmId,
      _event_id: data.id,
      _kind: data.kind,
      _title: data.title,
      _starts_at: data.startsAt,
      ...(data.endsAt != null ? { _ends_at: data.endsAt } : {}),
      ...(data.court !== undefined && data.court !== null ? { _court: data.court } : {}),
      ...(data.location !== undefined && data.location !== null ? { _location: data.location } : {}),
      ...(data.notes !== undefined && data.notes !== null ? { _notes: data.notes } : {}),
    });
    fail(result.error);
    return { id: result.data as string };
  });

export const updateMatterEvent = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    id: z.uuid(),
    status: z.enum(EVENT_STATUSES).optional(),
    outcome: optionalText(4000).optional(),
    kind: z.enum(EVENT_KINDS).optional(),
    startsAt: isoDate.optional(),
    endsAt: isoDate.nullable().optional(),
    notes: optionalText(4000).optional(),
    title: text(200).min(1).optional(),
    court: optionalText(200).optional(),
    location: optionalText(200).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.status === 'completed' && !data.outcome?.trim()) {
      throw new Error('Enter the court outcome before marking this date completed.');
    }
    if (data.startsAt !== undefined || data.endsAt !== undefined) {
      const current = await context.supabase.from('matter_events').select('starts_at,ends_at')
        .eq('id', data.id).eq('firm_id', data.firmId).maybeSingle();
      fail(current.error);
      if (!current.data) throw new Error('Court date not found.');
      const startsAt = data.startsAt ?? current.data.starts_at;
      const endsAt = data.endsAt !== undefined ? data.endsAt : current.data.ends_at;
      if (!isValidEventInterval(startsAt, endsAt)) {
        throw new Error('The end time must be later than the start time.');
      }
    }
    const patch: Database['public']['Tables']['matter_events']['Update'] = {};
    if (data.status !== undefined) patch.status = data.status;
    if (data.outcome !== undefined) patch.outcome = data.outcome;
    if (data.startsAt !== undefined) patch.starts_at = data.startsAt;
    if (data.endsAt !== undefined) patch.ends_at = data.endsAt;
    if (data.kind !== undefined) patch.kind = data.kind;
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.title !== undefined) patch.title = data.title;
    if (data.court !== undefined) patch.court = data.court;
    if (data.location !== undefined) patch.location = data.location;
    if (!Object.keys(patch).length) throw new Error('Nothing to update.');
    const result = await context.supabase.from('matter_events').update(patch).eq('id', data.id).eq('firm_id', data.firmId).select('id').single();
    fail(result.error);
    return result.data;
  });

export const deleteMatterEvent = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ id: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('matter_events').delete().eq('id', data.id).eq('firm_id', data.firmId).select('id');
    fail(result.error);
    if (!result.data?.length) throw new Error('Only owners and solicitors can delete a date.');
    return { id: data.id };
  });

export const updateMatterDefenceDetails = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    matterId: z.uuid(),
    court: optionalText(200),
    charges: optionalText(2000),
    bailStatus: z.enum(BAIL_STATUSES),
    legalAidStatus: z.enum(LEGAL_AID_STATUSES),
    legalAidReference: optionalText(100),
    disclosureStatus: z.enum(DISCLOSURE_STATUSES),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('matters').update({
      court: data.court, charges: data.charges, bail_status: data.bailStatus, legal_aid_status: data.legalAidStatus,
      legal_aid_reference: data.legalAidReference, disclosure_status: data.disclosureStatus,
    }).eq('id', data.matterId).eq('firm_id', data.firmId).select('id').single();
    fail(result.error);
    return result.data;
  });

/** Whether the signed-in member already has an active private calendar link (the link itself is never retrievable). */
export const getCalendarFeedStatus = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.from('calendar_feed_tokens').select('created_at')
      .eq('firm_id', data.firmId).eq('user_id', context.userId).is('revoked_at', null).order('created_at', { ascending: false }).limit(1);
    fail(result.error);
    return { active: !!result.data?.length, createdAt: result.data?.[0]?.created_at ?? null };
  });

/** Creates a new private link and revokes any previous one. The secret is returned once. */
export const createCalendarFeedLink = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.rpc('create_calendar_feed_token', { _firm: data.firmId });
    fail(result.error);
    return { token: result.data as string };
  });

export const revokeCalendarFeedLink = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('revoke_calendar_feed_token', { _firm: data.firmId });
    fail(result.error);
    return { revoked: true };
  });


/**
 * Unresolved past court dates are not bounded by the normal calendar window.
 * They remain visible until a member records an outcome or changes their status.
 */
export const getOverdueFirmEvents = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({
    before: isoDate.optional(),
    offset: z.number().int().min(0).max(10000000).default(0),
    limit: z.number().int().min(1).max(100).default(100),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('is_firm_member', { _firm: data.firmId });
    fail(access.error);
    if (!access.data) throw new Error('Your firm membership is no longer active.');

    const result = await context.supabase.from('matter_events')
      .select(eventColumns, { count: 'exact' })
      .eq('firm_id', data.firmId)
      .eq('status', 'scheduled')
      .lt('starts_at', data.before ?? new Date().toISOString())
      .order('starts_at', { ascending: true })
      .order('id', { ascending: true })
      .range(data.offset, data.offset + data.limit - 1);
    fail(result.error);

    const rows = result.data ?? [];
    const matterIds = [...new Set(rows.map(row => row.matter_id))];
    const matters = matterIds.length
      ? await context.supabase.from('matters').select('id,title,reference,client_id').eq('firm_id', data.firmId).in('id', matterIds)
      : { data: [], error: null };
    fail(matters.error);
    const clientIds = [...new Set((matters.data ?? []).map(matter => matter.client_id).filter((id): id is string => !!id))];
    const clients = clientIds.length
      ? await context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', clientIds)
      : { data: [], error: null };
    fail(clients.error);

    const clientById = new Map((clients.data ?? []).map(client => [client.id, client.name]));
    const matterById = new Map((matters.data ?? []).map(matter => [matter.id, matter]));
    return {
      events: rows.map(row => {
        const matter = matterById.get(row.matter_id);
        return {
          ...row,
          matter_title: matter?.title ?? null,
          matter_reference: matter?.reference ?? null,
          client_name: matter?.client_id ? clientById.get(matter.client_id) ?? null : null,
        };
      }),
      total: result.count ?? 0,
      offset: data.offset,
      limit: data.limit,
    };
  });

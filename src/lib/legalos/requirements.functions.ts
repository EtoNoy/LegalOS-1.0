/* eslint-disable @typescript-eslint/no-explicit-any -- Requirement tables await regeneration of Supabase database types. */

import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { setResponseHeader } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { evaluatePersistedRequirementTiming } from '@/lib/legalos/temporal-awareness';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import {
  createMatterRequirementInputSchema,
  detachMatterRequirementSourceInputSchema,
  getMatterRequirementsInputSchema,
  getFirmAwarenessInputSchema,
  linkMatterRequirementSourceInputSchema,
  updateMatterRequirementInputSchema,
} from '@/lib/legalos/requirements-utils';

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function assertMatterAccess(db: any, firmId: string, matterId: string) {
  const [member, access] = await Promise.all([
    db.rpc('is_firm_member', { _firm: firmId }),
    db.rpc('can_access_matter', { _matter_id: matterId }),
  ]);
  fail(member.error);
  fail(access.error);
  if (!member.data || !access.data) {
    throw new Error('Matter not found or you do not have permission to access it.');
  }
}

const dbFields: Record<string, string> = {
  matterEventId: 'matter_event_id',
  title: 'title',
  description: 'description',
  origin: 'origin',
  templateKey: 'template_key',
  templateVersion: 'template_version',
  applicabilityState: 'applicability_state',
  activationState: 'activation_state',
  progressState: 'progress_state',
  waitingOn: 'waiting_on',
  expectedAt: 'expected_at',
  dueAt: 'due_at',
  followUpAt: 'follow_up_at',
  reviewAt: 'review_at',
  timingSources: 'timing_sources',
  timeZone: 'time_zone',
  assignedTo: 'assigned_to',
  resolutionNote: 'resolution_note',
};

function toDatabaseFields(value: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key in dbFields)
      .map(([key, entry]) => [dbFields[key], entry]),
  );
}

export const getMatterRequirements = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => getMatterRequirementsInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const [requirements, sources, history] = await Promise.all([
      db.from('matter_requirements').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 199),
      db.from('matter_requirement_sources').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 499),
      db.from('matter_requirement_history').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 499),
    ]);
    fail(requirements.error);
    fail(sources.error);
    fail(history.error);
    return {
      requirements: requirements.data ?? [],
      sources: sources.data ?? [],
      history: history.data ?? [],
    };
  });

export const createMatterRequirement = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => createMatterRequirementInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const payload = toDatabaseFields(data as unknown as Record<string, unknown>);
    payload.firm_id = data.firmId;
    payload.matter_id = data.matterId;
    const result = await db.from('matter_requirements').insert(payload)
      .select('id,matter_id,title,origin,applicability_state,activation_state,progress_state,created_at')
      .single();
    fail(result.error);
    return result.data;
  });

export const updateMatterRequirement = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => updateMatterRequirementInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const patch = toDatabaseFields(data as unknown as Record<string, unknown>);
    delete patch.firm_id;
    delete patch.matter_id;
    if (!Object.keys(patch).length) throw new Error('Nothing to update.');
    const result = await db.from('matter_requirements').update(patch)
      .eq('id', data.id).eq('firm_id', data.firmId).eq('matter_id', data.matterId)
      .select('id,matter_id,title,applicability_state,activation_state,progress_state,resolved_at,updated_at')
      .maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Requirement not found or you do not have permission to update it.');
    return result.data;
  });

export const linkMatterRequirementSource = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => linkMatterRequirementSourceInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const result = await db.from('matter_requirement_sources').insert({
      firm_id: data.firmId,
      matter_id: data.matterId,
      requirement_id: data.requirementId,
      source_type: data.sourceType,
      source_record_id: data.sourceRecordId,
      source_label: data.sourceLabel,
    }).select('id,requirement_id,source_type,source_record_id,source_label,created_at').single();
    fail(result.error);
    return result.data;
  });

export const detachMatterRequirementSource = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => detachMatterRequirementSourceInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const result = await db.from('matter_requirement_sources')
      .update({ detached_at: new Date().toISOString() })
      .eq('id', data.sourceLinkId).eq('firm_id', data.firmId).eq('matter_id', data.matterId)
      .is('detached_at', null).select('id,detached_at,detached_by').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Source link not found or it has already been detached.');
    return result.data;
  });

export const getFirmAwareness = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => getFirmAwarenessInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const db = context.supabase as any;
    const membership = await db.rpc('is_firm_member', { _firm: data.firmId });
    fail(membership.error);
    if (!membership.data) throw new Error('You do not have access to this firm.');

    const checkedAt = new Date();
    const result = await db.from('matter_requirements')
      .select('id,firm_id,matter_id,title,progress_state,applicability_state,activation_state,waiting_on,expected_at,due_at,follow_up_at,review_at,timing_sources,time_zone,assigned_to')
      .eq('firm_id', data.firmId)
      .eq('applicability_state', 'applicable')
      .eq('activation_state', 'active')
      .in('progress_state', ['not_started','in_progress','waiting'])
      .order('due_at', { ascending: true, nullsFirst: false })
      .order('follow_up_at', { ascending: true, nullsFirst: false })
      .order('review_at', { ascending: true, nullsFirst: false })
      .range(0, 499);
    fail(result.error);

    const rows = result.data ?? [];
    const evaluated = rows.map((row: any) => ({
      row,
      timing: evaluatePersistedRequirementTiming(row, {
        now: checkedAt,
        upcomingWithinMs: 7 * 24 * 60 * 60 * 1000,
      }),
    })).filter((item: any) => item.timing.attentionRequired || item.timing.state === 'upcoming');

    const matterIds = [...new Set(evaluated.map((item: any) => item.row.matter_id))];
    const requirementIds = evaluated.map((item: any) => item.row.id);
    const [matterResult, sourceResult] = await Promise.all([
      matterIds.length
        ? db.from('matters').select('id,title,reference').eq('firm_id', data.firmId).in('id', matterIds)
        : Promise.resolve({ data: [], error: null }),
      requirementIds.length
        ? db.from('matter_requirement_sources').select('requirement_id,source_type,source_label')
          .eq('firm_id', data.firmId).in('requirement_id', requirementIds).is('detached_at', null)
        : Promise.resolve({ data: [], error: null }),
    ]);
    fail(matterResult.error);
    fail(sourceResult.error);
    const matters = new Map((matterResult.data ?? []).map((matter: any) => [matter.id, matter]));
    const sourceMap = new Map<string, string[]>();
    for (const source of sourceResult.data ?? []) {
      const labels = sourceMap.get(source.requirement_id) ?? [];
      labels.push(source.source_label);
      sourceMap.set(source.requirement_id, labels);
    }

    const priority: Record<string, number> = {
      overdue: 0, follow_up: 1, review_due: 2, timing_needs_review: 3, upcoming: 4,
    };
    const items = evaluated.map((item: any) => {
      const matter = matters.get(item.row.matter_id);
      const nextFields = [
        { key: 'expected_at', label: 'Expected response' },
        { key: 'due_at', label: 'Due' },
        { key: 'follow_up_at', label: 'Follow-up' },
        { key: 'review_at', label: 'Review' },
      ];
      const nextRelevantLabel = item.timing.nextRelevantAt
        ? nextFields.find(field => item.row[field.key] && Date.parse(item.row[field.key]) === Date.parse(item.timing.nextRelevantAt))?.label ?? 'Next'
        : null;
      return {
        id: item.row.id,
        matterId: item.row.matter_id,
        matterTitle: matter?.title ?? 'Matter',
        matterReference: matter?.reference ?? null,
        title: item.row.title,
        progressState: item.row.progress_state,
        waitingOn: item.timing.waitingOn,
        state: item.timing.state,
        attentionRequired: item.timing.attentionRequired,
        nextRelevantAt: item.timing.nextRelevantAt,
        nextRelevantLabel,
        expectedAt: item.row.expected_at,
        dueAt: item.row.due_at,
        followUpAt: item.row.follow_up_at,
        reviewAt: item.row.review_at,
        timeZone: item.row.time_zone ?? data.zone,
        sourceLabels: sourceMap.get(item.row.id) ?? [],
      };
    }).sort((a: any, b: any) =>
      (priority[a.state] ?? 99) - (priority[b.state] ?? 99)
      || (a.nextRelevantAt ? Date.parse(a.nextRelevantAt) : Number.MAX_SAFE_INTEGER)
        - (b.nextRelevantAt ? Date.parse(b.nextRelevantAt) : Number.MAX_SAFE_INTEGER),
    );

    const attentionCount = items.filter((item: any) => item.attentionRequired).length;
    const upcomingCount = items.filter((item: any) => item.state === 'upcoming').length;
    return {
      checkedAt: checkedAt.toISOString(),
      attentionCount,
      upcomingCount,
      truncated: rows.length === 500,
      items: items.slice(0, 20),
    };
  });

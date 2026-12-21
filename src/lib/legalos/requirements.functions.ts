/* eslint-disable @typescript-eslint/no-explicit-any -- Requirement tables await regeneration of Supabase database types. */

import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { setResponseHeader } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import {
  createMatterRequirementInputSchema,
  detachMatterRequirementSourceInputSchema,
  getMatterRequirementsInputSchema,
  getFirmAwarenessInputSchema,
  buildFirmAwarenessSnapshot,
  linkMatterRequirementSourceInputSchema,
  updateMatterRequirementInputSchema,
  getFirmRequirementTemplatesInputSchema,
  createFirmRequirementTemplateInputSchema,
  createFirmRequirementTemplateVersionInputSchema,
  updateFirmRequirementTemplateDraftInputSchema,
  publishFirmRequirementTemplateVersionInputSchema,
  applyFirmRequirementTemplateVersionInputSchema,
  reviewMatterRequirementTemplateItemInputSchema,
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
    const [requirements, sources, history, applications] = await Promise.all([
      db.from('matter_requirements').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 199),
      db.from('matter_requirement_sources').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 499),
      db.from('matter_requirement_history').select('*')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, 499),
      db.from('firm_requirement_template_applications').select('template_id,template_version,applied_at,result_summary')
        .eq('firm_id', data.firmId).eq('matter_id', data.matterId)
        .order('applied_at', { ascending: false }).range(0, 199),
    ]);
    fail(requirements.error);
    fail(sources.error);
    fail(history.error);
    fail(applications.error);
    return {
      requirements: requirements.data ?? [],
      sources: sources.data ?? [],
      history: history.data ?? [],
      applications: applications.data ?? [],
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
    const matterIds = [...new Set(rows.map((row: any) => row.matter_id))];
    const [matterResult, sourceResult] = await Promise.all([
      matterIds.length
        ? db.from('matters').select('id,title,reference').eq('firm_id', data.firmId).in('id', matterIds)
        : Promise.resolve({ data: [], error: null }),
      rows.length
        ? db.from('matter_requirement_sources').select('requirement_id,source_type,source_label')
          .eq('firm_id', data.firmId).in('requirement_id', rows.map((row: any) => row.id)).is('detached_at', null)
        : Promise.resolve({ data: [], error: null }),
    ]);
    fail(matterResult.error);
    fail(sourceResult.error);

    const matters = new Map<string, { title?: string; reference?: string | null }>();
    for (const matter of matterResult.data ?? []) matters.set(matter.id, matter);
    const sourceMap = new Map<string, string[]>();
    for (const source of sourceResult.data ?? []) {
      const labels = sourceMap.get(source.requirement_id) ?? [];
      labels.push(source.source_label);
      sourceMap.set(source.requirement_id, labels);
    }

    return buildFirmAwarenessSnapshot(rows, matters, sourceMap, checkedAt, data.zone, rows.length === 500);
  });


export const getFirmRequirementTemplates = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => getFirmRequirementTemplatesInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const db = context.supabase as any;
    const membership = await db.rpc('is_firm_member', { _firm: data.firmId });
    fail(membership.error);
    if (!membership.data) throw new Error('You do not have access to this firm.');
    const [templates, versions] = await Promise.all([
      db.from('firm_requirement_templates').select('*')
        .eq('firm_id', data.firmId).eq('status', 'active')
        .order('name', { ascending: true }).range(0, 199),
      db.from('firm_requirement_template_versions').select('*')
        .eq('firm_id', data.firmId)
        .order('version', { ascending: false }).range(0, 499),
    ]);
    fail(templates.error);
    fail(versions.error);
    return { templates: templates.data ?? [], versions: versions.data ?? [] };
  });

export const createFirmRequirementTemplate = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => createFirmRequirementTemplateInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const result = await db.rpc('create_firm_requirement_template', {
      _firm_id: data.firmId, _template_key: data.templateKey, _name: data.name,
      _description: data.description ?? null, _jurisdiction: data.jurisdiction,
      _court: data.court ?? null, _matter_type: data.matterType ?? null,
      _appearance_type: data.appearanceType, _procedural_stage: data.proceduralStage ?? null,
      _items: data.items,
    });
    fail(result.error);
    return result.data as string;
  });

export const createFirmRequirementTemplateVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => createFirmRequirementTemplateVersionInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const result = await db.rpc('create_firm_requirement_template_version', {
      _firm_id: data.firmId, _template_id: data.templateId, _items: data.items,
    });
    fail(result.error);
    return result.data as number;
  });

export const updateFirmRequirementTemplateDraft = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => updateFirmRequirementTemplateDraftInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const result = await db.rpc('update_firm_requirement_template_draft', {
      _firm_id: data.firmId, _template_id: data.templateId, _version: data.version, _items: data.items,
    });
    fail(result.error);
    return result.data as number;
  });

export const publishFirmRequirementTemplateVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => publishFirmRequirementTemplateVersionInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const result = await db.rpc('publish_firm_requirement_template_version', {
      _firm_id: data.firmId, _template_id: data.templateId, _version: data.version,
    });
    fail(result.error);
    return result.data as number;
  });

export const applyFirmRequirementTemplateVersion = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => applyFirmRequirementTemplateVersionInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const result = await db.rpc('apply_firm_requirement_template_version', {
      _firm_id: data.firmId, _matter_id: data.matterId, _matter_event_id: data.matterEventId,
      _template_id: data.templateId, _version: data.version,
    });
    fail(result.error);
    return result.data as {
      template_name: string; template_key: string; template_version: number;
      inserted_count: number; already_present_count: number;
      changed_existing: Array<{
        requirement_id: string; template_key: string; previous_version: number; new_version: number;
        previous_title: string; proposed_title: string; previous_description: string | null;
        proposed_description: string | null; progress_state: string; applicability_state: string;
        template_reviewed_version: number | null; activation_state: string;
      }>;
      removed_existing: Array<{
        requirement_id: string; template_key: string; title: string; template_version: number;
        template_reviewed_version: number | null; progress_state: string;
      }>;
      requirement_ids: string[];
    };
  });


export const reviewMatterRequirementTemplateItem = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator(input => reviewMatterRequirementTemplateItemInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertMatterAccess(db, data.firmId, data.matterId);
    const result = await db.rpc('review_matter_requirement_template_item', {
      _firm_id: data.firmId, _matter_id: data.matterId, _requirement_id: data.requirementId,
      _version: data.version, _decision: data.decision,
    });
    fail(result.error);
    return result.data as {
      requirement_id: string; title: string; applicability_state: string;
      template_reviewed_version: number; template_review_decision: string;
      template_reviewed_at: string; template_reviewed_by: string;
    };
  });

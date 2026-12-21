import { z } from 'zod';
import { evaluatePersistedRequirementTiming, type PersistedRequirementTimingInput, type RequirementTimingState } from '@/lib/legalos/temporal-awareness';

export const REQUIREMENT_ORIGINS = [
  'court_order', 'procedural_template', 'firm_template', 'lawyer', 'ai_suggestion', 'record_derived',
] as const;
export const REQUIREMENT_APPLICABILITY = ['unassessed', 'applicable', 'not_applicable'] as const;
export const REQUIREMENT_ACTIVATION = ['not_triggered', 'active'] as const;
export const REQUIREMENT_PROGRESS = ['not_started', 'in_progress', 'waiting', 'completed', 'dismissed'] as const;
export const REQUIREMENT_TIMING_SOURCES = [
  'court_order', 'procedural_rule', 'firm_workflow', 'lawyer_set', 'expected_response', 'ai_estimate',
] as const;
export const REQUIREMENT_SOURCE_TYPES = [
  'matter', 'client', 'matter_event', 'task', 'document', 'communication', 'disclosure_item', 'evidence_item',
] as const;

const clean = (max: number) => z.string().trim().max(max).transform(value => value || null);
const instant = z.string()
  .refine(value => /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)),
    'Enter a valid date and time with an explicit time zone.')
  .transform(value => new Date(value).toISOString());
const optionalInstant = instant.nullable().optional();
const timingSource = z.enum(REQUIREMENT_TIMING_SOURCES);

export const requirementTimingSourcesSchema = z.object({
  expected_at: timingSource.optional(),
  due_at: timingSource.optional(),
  follow_up_at: timingSource.optional(),
  review_at: timingSource.optional(),
}).strict();

const commonTimingFields = {
  expectedAt: optionalInstant,
  dueAt: optionalInstant,
  followUpAt: optionalInstant,
  reviewAt: optionalInstant,
  timingSources: requirementTimingSourcesSchema.optional(),
  timeZone: z.string().trim().min(1).max(100).nullable().optional(),
  waitingOn: clean(200).nullable().optional(),
  assignedTo: z.uuid().nullable().optional(),
};

export const createMatterRequirementInputSchema = z.object({
  firmId: z.uuid(),
  matterId: z.uuid(),
  matterEventId: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(200),
  description: clean(2000).nullable().optional(),
  origin: z.literal('lawyer').default('lawyer'),
  applicabilityState: z.enum(REQUIREMENT_APPLICABILITY).default('unassessed'),
  activationState: z.enum(REQUIREMENT_ACTIVATION).default('not_triggered'),
  progressState: z.enum(REQUIREMENT_PROGRESS).default('not_started'),
  resolutionNote: clean(4000).nullable().optional(),
  ...commonTimingFields,
}).strict().superRefine((value, context) => {
  if (value.progressState === 'dismissed' && !value.resolutionNote) {
    context.addIssue({ code: 'custom', path: ['resolutionNote'], message: 'Add a reason when dismissing a requirement.' });
  }
});

export const updateMatterRequirementInputSchema = z.object({
  firmId: z.uuid(),
  matterId: z.uuid(),
  id: z.uuid(),
  title: z.string().trim().min(1).max(200).optional(),
  description: clean(2000).nullable().optional(),
  applicabilityState: z.enum(REQUIREMENT_APPLICABILITY).optional(),
  activationState: z.enum(REQUIREMENT_ACTIVATION).optional(),
  progressState: z.enum(REQUIREMENT_PROGRESS).optional(),
  resolutionNote: clean(4000).nullable().optional(),
  ...commonTimingFields,
}).strict();

export const linkMatterRequirementSourceInputSchema = z.object({
  firmId: z.uuid(),
  matterId: z.uuid(),
  requirementId: z.uuid(),
  sourceType: z.enum(REQUIREMENT_SOURCE_TYPES),
  sourceRecordId: z.uuid(),
  sourceLabel: z.string().trim().min(1).max(200),
}).strict();

export const detachMatterRequirementSourceInputSchema = z.object({
  firmId: z.uuid(),
  matterId: z.uuid(),
  sourceLinkId: z.uuid(),
}).strict();

export const getMatterRequirementsInputSchema = z.object({
  firmId: z.uuid(),
  matterId: z.uuid(),
}).strict();

export type CreateMatterRequirementInput = z.output<typeof createMatterRequirementInputSchema>;
export type UpdateMatterRequirementInput = z.output<typeof updateMatterRequirementInputSchema>;

export type LinkMatterRequirementSourceInput = z.output<typeof linkMatterRequirementSourceInputSchema>;
export type DetachMatterRequirementSourceInput = z.output<typeof detachMatterRequirementSourceInputSchema>;

export const getFirmAwarenessInputSchema = z.object({
  firmId: z.uuid(),
  zone: z.string().trim().min(1).max(100),
}).strict();
export type GetFirmAwarenessInput = z.output<typeof getFirmAwarenessInputSchema>;


export type FirmAwarenessRow = PersistedRequirementTimingInput & {
  id: string;
  matter_id: string;
  title: string;
};
export type FirmAwarenessMatter = { title?: string; reference?: string | null };
export type FirmAwarenessItem = {
  id: string;
  matterId: string;
  matterTitle: string;
  matterReference: string | null;
  title: string;
  progressState: string;
  waitingOn: string | null;
  state: RequirementTimingState;
  attentionRequired: boolean;
  nextRelevantAt: string | null;
  nextRelevantLabel: string | null;
  expectedAt: string | null;
  dueAt: string | null;
  followUpAt: string | null;
  reviewAt: string | null;
  timeZone: string;
  sourceLabels: string[];
};

export function buildFirmAwarenessSnapshot(
  rows: FirmAwarenessRow[],
  matters: Map<string, FirmAwarenessMatter>,
  sources: Map<string, string[]>,
  now: Date,
  fallbackZone: string,
  truncated = false,
) {
  const evaluated = rows.map(row => ({
    row,
    timing: evaluatePersistedRequirementTiming(row, {
      now,
      upcomingWithinMs: 7 * 24 * 60 * 60 * 1000,
    }),
  })).filter(item => item.timing.attentionRequired || item.timing.state === 'upcoming');

  const priority: Record<string, number> = {
    overdue: 0, follow_up: 1, review_due: 2, timing_needs_review: 3, upcoming: 4,
  };
  const items: FirmAwarenessItem[] = evaluated.map(item => {
    const matter = matters.get(item.row.matter_id);
    const nextFields = [
      { key: 'expected_at', label: 'Expected response' },
      { key: 'due_at', label: 'Due' },
      { key: 'follow_up_at', label: 'Follow-up' },
      { key: 'review_at', label: 'Review' },
    ] as const;
    const nextRelevantLabel = item.timing.nextRelevantAt
      ? nextFields.find(field => item.row[field.key] && Date.parse(item.row[field.key]!) === Date.parse(item.timing.nextRelevantAt!))?.label ?? 'Next'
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
      expectedAt: item.row.expected_at ?? null,
      dueAt: item.row.due_at ?? null,
      followUpAt: item.row.follow_up_at ?? null,
      reviewAt: item.row.review_at ?? null,
      timeZone: item.row.time_zone ?? fallbackZone,
      sourceLabels: sources.get(item.row.id) ?? [],
    };
  }).sort((a, b) =>
    (priority[a.state] ?? 99) - (priority[b.state] ?? 99)
    || (a.nextRelevantAt ? Date.parse(a.nextRelevantAt) : Number.MAX_SAFE_INTEGER)
      - (b.nextRelevantAt ? Date.parse(b.nextRelevantAt) : Number.MAX_SAFE_INTEGER),
  );

  return {
    checkedAt: now.toISOString(),
    attentionCount: items.filter(item => item.attentionRequired).length,
    upcomingCount: items.filter(item => item.state === 'upcoming').length,
    truncated,
    items: items.slice(0, 20),
  };
}

 
export const requirementTemplateAppearanceTypeSchema = z.enum(['mention','hearing','sentence','bail','trial','conference','filing_deadline','disclosure_due','other']);
export type RequirementTemplateAppearanceType = z.infer<typeof requirementTemplateAppearanceTypeSchema>;
export function normalizeRequirementTemplateAppearanceType(value: string): RequirementTemplateAppearanceType | null {
  const normalized = value.trim().toLowerCase().replace(/[ -]+/g, '_');
  const canonical = normalized === 'bail_application' ? 'bail' : normalized;
  const parsed = requirementTemplateAppearanceTypeSchema.safeParse(canonical);
  return parsed.success ? parsed.data : null;
}

export const requirementTemplateItemSchema = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[a-z0-9]+([.-][a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(200),
  description: clean(2000).optional(),
  category: z.string().trim().max(80).optional(),
}).strict();
export const requirementTemplateItemsSchema = z.array(requirementTemplateItemSchema).min(1).max(50).superRefine((items, context) => {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.key)) {
      context.addIssue({ code: 'custom', path: [index, 'key'], message: 'Each stable item key must be unique within a template version.' });
    }
    seen.add(item.key);
  });
});

export const getFirmRequirementTemplatesInputSchema = z.object({ firmId: z.uuid() }).strict();
export const createFirmRequirementTemplateInputSchema = z.object({
  firmId: z.uuid(),
  templateKey: z.string().trim().min(1).max(50).regex(/^[a-z0-9]+([.-][a-z0-9]+)*$/),
  name: z.string().trim().min(1).max(160),
  description: clean(2000).optional(),
  jurisdiction: z.string().trim().min(1).max(100).default('Australia'),
  court: z.string().trim().max(160).optional(),
  matterType: z.string().trim().max(100).optional(),
  appearanceType: requirementTemplateAppearanceTypeSchema,
  proceduralStage: z.string().trim().max(100).optional(),
  items: requirementTemplateItemsSchema,
}).strict();
export const createFirmRequirementTemplateVersionInputSchema = z.object({
  firmId: z.uuid(), templateId: z.uuid(), items: requirementTemplateItemsSchema,
}).strict();
export const updateFirmRequirementTemplateDraftInputSchema = z.object({
  firmId: z.uuid(), templateId: z.uuid(), version: z.number().int().positive(), items: requirementTemplateItemsSchema,
}).strict();
export const publishFirmRequirementTemplateVersionInputSchema = z.object({
  firmId: z.uuid(), templateId: z.uuid(), version: z.number().int().positive(),
}).strict();
export const applyFirmRequirementTemplateVersionInputSchema = z.object({
  firmId: z.uuid(), matterId: z.uuid(), matterEventId: z.uuid(),
  templateId: z.uuid(), version: z.number().int().positive(),
}).strict();

export type RequirementTemplateItem = z.output<typeof requirementTemplateItemSchema>;
export type CreateFirmRequirementTemplateInput = z.output<typeof createFirmRequirementTemplateInputSchema>;
export type CreateFirmRequirementTemplateVersionInput = z.output<typeof createFirmRequirementTemplateVersionInputSchema>;
export type UpdateFirmRequirementTemplateDraftInput = z.output<typeof updateFirmRequirementTemplateDraftInputSchema>;
export type PublishFirmRequirementTemplateVersionInput = z.output<typeof publishFirmRequirementTemplateVersionInputSchema>;
export type ApplyFirmRequirementTemplateVersionInput = z.output<typeof applyFirmRequirementTemplateVersionInputSchema>;

export const reviewMatterRequirementTemplateItemInputSchema = z.object({
  firmId: z.uuid(), matterId: z.uuid(), requirementId: z.uuid(),
  version: z.number().int().positive(),
  decision: z.enum(['kept_current','updated_to_template','retained_removed','marked_not_applicable']),
}).strict();
export type ReviewMatterRequirementTemplateItemInput = z.output<typeof reviewMatterRequirementTemplateItemInputSchema>;


export type TemplateReconciliationRequirement = {
  id: string;
  template_id: string | null;
  template_version: number | null;
  template_reviewed_version: number | null;
  template_review_decision: string | null;
  title: string;
};
export type TemplateReconciliationApplication = {
  template_id: string;
  template_version: number;
  applied_at: string;
  result_summary: {
    changed_existing?: Array<{
      requirement_id: string; previous_title: string; proposed_title: string;
      proposed_description: string | null;
    }>;
    removed_existing?: Array<{ requirement_id: string; title: string }>;
  };
};
export type TemplateReconciliationQueueItem = {
  kind: 'changed' | 'removed';
  requirementId: string;
  templateId: string;
  templateVersion: number;
  title: string;
  previousTitle?: string;
  proposedTitle?: string;
  proposedDescription?: string | null;
};

export function buildTemplateReconciliationQueue(
  requirements: TemplateReconciliationRequirement[],
  applications: TemplateReconciliationApplication[],
): TemplateReconciliationQueueItem[] {
  const byId = new Map(requirements.map(requirement => [requirement.id, requirement]));
  const latestByTemplate = new Map<string, TemplateReconciliationApplication>();
  for (const application of applications) {
    const previous = latestByTemplate.get(application.template_id);
    if (!previous || application.template_version > previous.template_version
      || (application.template_version === previous.template_version
        && Date.parse(application.applied_at) > Date.parse(previous.applied_at))) {
      latestByTemplate.set(application.template_id, application);
    }
  }

  const queue: TemplateReconciliationQueueItem[] = [];
  for (const application of latestByTemplate.values()) {
    for (const changed of application.result_summary.changed_existing ?? []) {
      const requirement = byId.get(changed.requirement_id);
      if (!requirement || requirement.template_id !== application.template_id) continue;
      if ((requirement.template_reviewed_version ?? requirement.template_version ?? 0) >= application.template_version) continue;
      queue.push({
        kind: 'changed', requirementId: requirement.id, templateId: application.template_id,
        templateVersion: application.template_version, title: requirement.title,
        previousTitle: changed.previous_title, proposedTitle: changed.proposed_title,
        proposedDescription: changed.proposed_description,
      });
    }
    for (const removed of application.result_summary.removed_existing ?? []) {
      const requirement = byId.get(removed.requirement_id);
      if (!requirement || requirement.template_id !== application.template_id) continue;
      if ((requirement.template_reviewed_version ?? requirement.template_version ?? 0) >= application.template_version) continue;
      if (requirement.template_review_decision === 'retained_removed'
        || requirement.template_review_decision === 'marked_not_applicable') continue;
      queue.push({
        kind: 'removed', requirementId: requirement.id, templateId: application.template_id,
        templateVersion: application.template_version, title: requirement.title,
      });
    }
  }
  return queue.sort((a, b) => a.title.localeCompare(b.title));
}

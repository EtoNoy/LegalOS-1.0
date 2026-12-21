import { z } from 'zod';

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
  origin: z.enum(REQUIREMENT_ORIGINS).default('lawyer'),
  templateKey: z.string().trim().min(1).max(120).nullable().optional(),
  templateVersion: z.number().int().positive().nullable().optional(),
  applicabilityState: z.enum(REQUIREMENT_APPLICABILITY).default('unassessed'),
  activationState: z.enum(REQUIREMENT_ACTIVATION).default('not_triggered'),
  progressState: z.enum(REQUIREMENT_PROGRESS).default('not_started'),
  resolutionNote: clean(4000).nullable().optional(),
  ...commonTimingFields,
}).strict().superRefine((value, context) => {
  if ((value.templateKey == null) !== (value.templateVersion == null)) {
    context.addIssue({ code: 'custom', path: ['templateKey'], message: 'Template key and version must be supplied together.' });
  }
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

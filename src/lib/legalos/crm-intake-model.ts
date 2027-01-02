import { z } from 'zod';
export const crmSavedViewFilters = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('clients'), status: z.enum(['all','active','inactive']), clientType: z.enum(['all','individual','business']), sort: z.enum(['recent','oldest','name_asc','name_desc']) }).strict(),
  z.object({
    kind: z.literal('enquiries'), pipelineId: z.uuid(), stageId: z.union([z.literal('all'),z.uuid()]),
    status: z.enum(['all','new','contacted','consultation_booked','converted','declined']),
    practiceArea: z.string().trim().max(120), urgency: z.enum(['all','low','normal','high','urgent']),
    conflict: z.enum(['all','not_started','in_progress','clear','potential_conflict','conflict']),
    owner: z.union([z.enum(['all','mine','unassigned']),z.uuid()]),
    source: z.enum(['all','website','phone','email','referral','repeat_client','walk_in','other']),
    qualification: z.enum(['all','unassessed','needs_information','qualified','not_suitable']), reviewDue: z.boolean(),
    view: z.enum(['all','open','follow_up','stale','consultations','closed']),
    sort: z.enum(['recent','oldest','name_asc','name_desc','consultation']), layout: z.enum(['board','list']),
  }).strict(),
]);
export type CrmSavedViewFilters = z.infer<typeof crmSavedViewFilters>;
export const crmInsightsPayload = z.object({
  days: z.number().int(), received: z.number().int().nonnegative(), converted: z.number().int().nonnegative(),
  declined: z.number().int().nonnegative(), open: z.number().int().nonnegative(), qualificationNeeded: z.number().int().nonnegative(),
  sources: z.array(z.object({source:z.string(),received:z.number(),converted:z.number(),declined:z.number()})),
  stages: z.array(z.object({id:z.uuid(),name:z.string(),stage_type:z.string(),sort_order:z.number(),target_days:z.number().nullable(),
    total:z.number(),open:z.number(),known_age:z.number(),over_target:z.number(),review_due:z.number(),unassigned:z.number(),median_hours:z.number().nullable()})),
});
export function crmConversionRate(converted: number, received: number) {
  return received > 0 ? Math.round(converted / received * 100) : null;
}

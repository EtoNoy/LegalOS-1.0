import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from './auth-attachment';
import { crmInsightsPayload, crmSavedViewFilters } from './crm-intake-model';
const firm = z.object({ firmId: z.uuid() });

export const getCrmSavedViews = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input => firm.extend({kind:z.enum(['clients','enquiries'])}).parse(input))
  .handler(async ({data,context}) => {
    setResponseHeader('Cache-Control','private, no-store');
    const result = await context.supabase.from('crm_saved_views').select('id,name,kind,filters')
      .eq('firm_id',data.firmId).eq('user_id',context.userId).eq('kind',data.kind).order('name').limit(100);
    if (result.error) throw new Error(result.error.message);
    return (result.data ?? []).flatMap(row => {
      const parsed = crmSavedViewFilters.safeParse(row.filters);
      return parsed.success && parsed.data.kind === row.kind ? [{id:row.id,name:row.name,filters:parsed.data}] : [];
    });
  });
export const createCrmSavedView = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input => firm.extend({name:z.string().trim().min(1).max(80),filters:crmSavedViewFilters}).parse(input))
  .handler(async ({data,context}) => {
    if (data.filters.kind === 'enquiries') {
      const pipeline = await context.supabase.from('crm_pipelines').select('id').eq('firm_id',data.firmId)
        .eq('id',data.filters.pipelineId).eq('is_active',true).maybeSingle();
      if (pipeline.error || !pipeline.data) throw new Error('Choose an active pipeline before saving this view.');
      if (data.filters.stageId !== 'all') {
        const stage = await context.supabase.from('crm_pipeline_stages').select('id').eq('firm_id',data.firmId)
          .eq('pipeline_id',data.filters.pipelineId).eq('id',data.filters.stageId).maybeSingle();
        if (stage.error || !stage.data) throw new Error('Choose a valid stage before saving this view.');
      }
    }
    const result = await context.supabase.from('crm_saved_views').insert({firm_id:data.firmId,user_id:context.userId,
      name:data.name,kind:data.filters.kind,filters:data.filters}).select('id').single();
    if (result.error?.code === '23505') throw new Error('A saved view with that name already exists.');
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
export const deleteCrmSavedView = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input => firm.extend({id:z.uuid()}).parse(input))
  .handler(async ({data,context}) => {
    const result = await context.supabase.from('crm_saved_views').delete()
      .eq('firm_id',data.firmId).eq('user_id',context.userId).eq('id',data.id).select('id').maybeSingle();
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error('Saved view not found.');
    return result.data;
  });
export const getCrmPipelineInsights = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input => firm.extend({pipelineId:z.uuid(),days:z.number().int().min(7).max(365).default(30)}).parse(input))
  .handler(async ({data,context}) => {
    setResponseHeader('Cache-Control','private, no-store');
    const result = await context.supabase.rpc('crm_pipeline_insights',{_firm_id:data.firmId,_pipeline_id:data.pipelineId,_days:data.days});
    if (result.error) throw new Error(result.error.message);
    return crmInsightsPayload.parse(result.data);
  });

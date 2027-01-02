import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from './auth-attachment';
import { loadFirmMemberDirectory } from './member-directory';
const firm=z.object({firmId:z.uuid()});
const pipeline=firm.extend({pipelineId:z.uuid()});
export const getCrmStageRules=createServerFn({method:'GET'}).middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>pipeline.parse(input))
  .handler(async({data,context})=>{
    setResponseHeader('Cache-Control','private, no-store');
    const result=await context.supabase.from('crm_stage_follow_up_rules').select('stage_id,title,delay_hours,enabled,updated_at').eq('firm_id',data.firmId).eq('pipeline_id',data.pipelineId);
    if(result.error)throw new Error(result.error.message);return result.data??[];
  });
export const saveCrmStageRule=createServerFn({method:'POST'}).middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>pipeline.extend({stageId:z.uuid(),title:z.string().trim().min(1).max(200),delayHours:z.number().int().min(1).max(720),enabled:z.boolean(),expectedUpdatedAt:z.iso.datetime({offset:true}).optional()}).parse(input))
  .handler(async({data,context})=>{
    const stage=await context.supabase.from('crm_pipeline_stages').select('id,stage_type').eq('firm_id',data.firmId).eq('pipeline_id',data.pipelineId).eq('id',data.stageId).maybeSingle();
    if(stage.error||!stage.data) throw new Error('Stage is unavailable in this pipeline.');
    if(data.enabled&&!['active','on_hold'].includes(stage.data.stage_type))throw new Error('Only active or on-hold stages can create follow-up tasks.');
    const fields={title:data.title,delay_hours:data.delayHours,enabled:data.enabled};
    const result=data.expectedUpdatedAt
      ? await context.supabase.from('crm_stage_follow_up_rules').update(fields).eq('firm_id',data.firmId).eq('pipeline_id',data.pipelineId).eq('stage_id',data.stageId).eq('updated_at',data.expectedUpdatedAt).select('stage_id').maybeSingle()
      : await context.supabase.from('crm_stage_follow_up_rules').insert({...fields,firm_id:data.firmId,pipeline_id:data.pipelineId,stage_id:data.stageId}).select('stage_id').single();
    if(result.error?.code==='23505'||(!result.error&&!result.data))throw new Error('This rule changed. Reload it before saving.');
    if(result.error)throw new Error(result.error.message);return result.data;
  });
export const getCrmStageHistory=createServerFn({method:'GET'}).middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>firm.extend({enquiryId:z.uuid(),offset:z.number().int().min(0).max(10000000).default(0)}).parse(input))
  .handler(async({data,context})=>{
    setResponseHeader('Cache-Control','private, no-store');
    const enquiry=await context.supabase.from('enquiries').select('id').eq('firm_id',data.firmId).eq('id',data.enquiryId).maybeSingle();
    if(enquiry.error||!enquiry.data)throw new Error('Enquiry not found in this firm.');
    const result=await context.supabase.from('crm_enquiry_stage_history').select('id,from_stage_name,to_stage_name,entered_at,previous_entered_at,actor_id,follow_up_task_id',{count:'exact'}).eq('firm_id',data.firmId).eq('enquiry_id',data.enquiryId).order('entered_at',{ascending:false}).order('id').range(data.offset,data.offset+49);
    if(result.error)throw new Error(result.error.message);
    const directory=await loadFirmMemberDirectory(context.supabase,data.firmId);
    const names=new Map(directory.map(member=>[member.user_id,member.full_name||member.email||'Firm member']));
    return {records:(result.data??[]).map(row=>({...row,actor_name:row.actor_id?names.get(row.actor_id)??'Firm member':'System / intake'})),total:result.count??0,offset:data.offset};
  });

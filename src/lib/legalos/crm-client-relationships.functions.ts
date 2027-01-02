import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from './auth-attachment';
const firm = z.object({ firmId:z.uuid() });
const client = firm.extend({clientId:z.uuid()});

export const getCrmRelatedContacts = createServerFn({method:'GET'})
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>client.extend({archived:z.boolean().default(false),offset:z.number().int().min(0).max(10000000).default(0)}).parse(input))
  .handler(async ({data,context})=>{
    setResponseHeader('Cache-Control','private, no-store');
    const parent = await context.supabase.from('clients').select('id').eq('firm_id',data.firmId).eq('id',data.clientId).maybeSingle();
    if(parent.error || !parent.data) throw new Error('Client unavailable in this firm.');
    let query = context.supabase.from('crm_client_contacts').select('id,name,relationship,email,phone,notes,is_primary,archived_at,updated_at',{count:'exact'}).eq('firm_id',data.firmId).eq('client_id',data.clientId);
    query = data.archived ? query.not('archived_at','is',null) : query.is('archived_at',null);
    const result=await query.order('is_primary',{ascending:false}).order('name').order('id').range(data.offset,data.offset+49);
    if(result.error) throw new Error(result.error.message);
    return {records:result.data??[],total:result.count??0,offset:data.offset};
  });

export const saveCrmRelatedContact = createServerFn({method:'POST'})
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>client.extend({
    id:z.uuid().optional(), expectedUpdatedAt:z.iso.datetime({offset:true}).optional(),
    name:z.string().trim().min(1).max(200),relationship:z.string().trim().min(1).max(120),
    email:z.union([z.email(),z.literal('')]).default(''),phone:z.string().trim().max(50).default(''),
    notes:z.string().trim().max(2000).default(''),isPrimary:z.boolean(),archived:z.boolean(),
  }).parse(input))
  .handler(async ({data,context})=>{
    // The generated type does not describe PostgreSQL argument nullability.
    const rpc=context.supabase.rpc.bind(context.supabase) as unknown as (name:string,args:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string}|null}>;
    const result=await rpc('save_crm_client_contact',{
      _firm_id:data.firmId,_client_id:data.clientId,_id:data.id??null,_name:data.name,_relationship:data.relationship,
      _email:data.email||null,_phone:data.phone||null,_notes:data.notes||null,_is_primary:data.isPrimary,_archived:data.archived,
      _expected_updated_at:data.expectedUpdatedAt??null,
    });
    if(result.error) throw new Error(result.error.message);
    return {id:z.uuid().parse(result.data)};
  });

const duplicates=z.object({total:z.number().int().nonnegative(),offset:z.number().int(),groups:z.array(z.object({
  kind:z.enum(['email','phone']),key:z.string(),total:z.number().int(),clients:z.array(z.object({
    id:z.uuid(),name:z.string(),status:z.string(),client_type:z.string(),email:z.string().nullable(),phone:z.string().nullable(),created_at:z.string(),
  })),
}))});
export const getCrmDuplicateReview = createServerFn({method:'GET'})
  .middleware([attachFirmSession,requireSupabaseAuth])
  .validator(input=>firm.extend({offset:z.number().int().min(0).max(10000000).default(0)}).parse(input))
  .handler(async ({data,context})=>{
    setResponseHeader('Cache-Control','private, no-store');
    const result=await context.supabase.rpc('crm_client_duplicate_groups',{_firm_id:data.firmId,_offset:data.offset,_limit:20});
    if(result.error) throw new Error(result.error.message);
    return duplicates.parse(result.data);
  });

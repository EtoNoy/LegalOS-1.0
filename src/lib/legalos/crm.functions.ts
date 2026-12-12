import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';

const firmIdSchema = z.object({ firmId: z.uuid() });
const optionalEmail = z.union([z.literal(''), z.email()]).optional();
const clientFields = {
  name: z.string().trim().min(1, 'Client name is required').max(200),
  email: optionalEmail,
  phone: z.string().trim().max(50).optional(),
  client_type: z.enum(['individual', 'business']),
  status: z.enum(['active', 'inactive']),
};
const enquiryFields = {
  name: z.string().trim().min(1, 'Enquirer name is required').max(200),
  email: optionalEmail,
  phone: z.string().trim().max(50).optional(),
  practice_area: z.string().trim().max(120).optional(),
  message: z.string().trim().max(5000).optional(),
  status: z.enum(['new', 'contacted', 'consultation_booked', 'converted', 'declined']),
};

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function requireActiveFirm(context: { supabase: SupabaseClient<Database> }, firmId: string) {
  const access = await context.supabase.rpc('is_firm_member', { _firm: firmId });
  fail(access.error);
  if (!access.data) throw new Error('Your firm membership is no longer active.');
}

export const getCrmWorkspace = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const [clients, enquiries] = await Promise.all([
      context.supabase.from('clients').select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').eq('firm_id', data.firmId).order('created_at', { ascending: false }).limit(200),
      context.supabase.from('enquiries').select('id,firm_id,name,email,phone,practice_area,message,status,created_at,updated_at').eq('firm_id', data.firmId).order('created_at', { ascending: false }).limit(200),
    ]);
    fail(clients.error);
    fail(enquiries.error);
    return { clients: clients.data ?? [], enquiries: enquiries.data ?? [] };
  });

export const createCrmClient = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.extend(clientFields).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('clients').insert({
      firm_id: data.firmId,
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      client_type: data.client_type,
      status: data.status,
      created_by: context.userId,
    }).select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').single();
    fail(result.error);
    return result.data;
  });

export const updateCrmClient = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.extend({ id: z.uuid(), ...clientFields }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('clients').update({
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      client_type: data.client_type,
      status: data.status,
    }).eq('id', data.id).eq('firm_id', data.firmId)
      .select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Client not found or you do not have permission to update it.');
    return result.data;
  });

export const createCrmEnquiry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.extend(enquiryFields).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('enquiries').insert({
      firm_id: data.firmId,
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      practice_area: data.practice_area || null,
      message: data.message || null,
      status: data.status,
    }).select('id,firm_id,name,email,phone,practice_area,message,status,created_at,updated_at').single();
    fail(result.error);
    return result.data;
  });

export const updateCrmEnquiry = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.extend({ id: z.uuid(), ...enquiryFields }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('enquiries').update({
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      practice_area: data.practice_area || null,
      message: data.message || null,
      status: data.status,
    }).eq('id', data.id).eq('firm_id', data.firmId)
      .select('id,firm_id,name,email,phone,practice_area,message,status,created_at,updated_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Enquiry not found or you do not have permission to update it.');
    return result.data;
  });


const clientProfileInput = firmIdSchema.extend({ clientId: z.uuid() });

export const getClientProfile = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => clientProfileInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    await requireActiveFirm(context, data.firmId);
    const clientResult = await context.supabase.from('clients')
      .select('id,firm_id,name,email,phone,client_type,status,created_at,updated_at')
      .eq('id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(clientResult.error);
    if (!clientResult.data) throw new Error('Client not found or you do not have permission to view it.');
    const [mattersResult, communicationsResult] = await Promise.all([
      context.supabase.from('matters')
        .select('id,firm_id,client_id,reference,title,practice_area,status,responsible_user_id,opened_on,created_at')
        .eq('firm_id', data.firmId).eq('client_id', data.clientId)
        .order('created_at', { ascending: false }).limit(100),
      context.supabase.from('communications')
        .select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at')
        .eq('firm_id', data.firmId).eq('client_id', data.clientId)
        .order('occurred_at', { ascending: false }).limit(200),
    ]);
    fail(mattersResult.error);
    fail(communicationsResult.error);
    const matters = mattersResult.data ?? [];
    const matterIds = matters.map((matter) => matter.id);
    let tasks: Array<{id:string;firm_id:string;matter_id:string|null;title:string;due_at:string|null;completed:boolean;created_at:string}> = [];
    if (matterIds.length) {
      const taskResult = await context.supabase.from('tasks')
        .select('id,firm_id,matter_id,title,due_at,completed,created_at')
        .eq('firm_id', data.firmId).in('matter_id', matterIds)
        .order('due_at', { ascending: true }).limit(200);
      fail(taskResult.error);
      tasks = taskResult.data ?? [];
    }
    return { client: clientResult.data, matters, communications: communicationsResult.data ?? [], tasks };
  });

const activityInput = firmIdSchema.extend({
  clientId: z.uuid(),
  matterId: z.union([z.uuid(), z.literal('')]).optional(),
  channel: z.enum(['internal_note', 'email', 'phone', 'meeting', 'other']),
  direction: z.enum(['inbound', 'outbound']).optional(),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1, 'Add some details before saving.').max(10000),
  occurredAt: z.iso.datetime().optional(),
});

export const addClientActivity = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => activityInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('communications').insert({
      firm_id: data.firmId,
      client_id: data.clientId,
      matter_id: data.matterId || null,
      channel: data.channel,
      direction: data.channel === 'internal_note' ? 'internal' : (data.direction ?? 'outbound'),
      subject: data.subject || null,
      body: data.body,
      occurred_at: data.occurredAt || new Date().toISOString(),
    }).select('id,firm_id,client_id,matter_id,channel,direction,subject,body,occurred_at,created_at').single();
    fail(result.error);
    return result.data;
  });

const followUpInput = firmIdSchema.extend({
  clientId: z.uuid(),
  matterId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  dueAt: z.iso.datetime(),
});

export const addClientFollowUp = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => followUpInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const matter = await context.supabase.from('matters').select('id')
      .eq('id', data.matterId).eq('client_id', data.clientId).eq('firm_id', data.firmId).maybeSingle();
    fail(matter.error);
    if (!matter.data) throw new Error('Choose a matter belonging to this client.');
    const result = await context.supabase.from('tasks').insert({
      firm_id: data.firmId, matter_id: data.matterId, title: data.title,
      due_at: data.dueAt, assignee_id: context.userId,
    }).select('id,firm_id,matter_id,title,due_at,completed,created_at').single();
    fail(result.error);
    return result.data;
  });

export const setClientFollowUpCompleted = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => firmIdSchema.extend({ taskId: z.uuid(), completed: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireActiveFirm(context, data.firmId);
    const result = await context.supabase.from('tasks').update({ completed: data.completed })
      .eq('id', data.taskId).eq('firm_id', data.firmId)
      .select('id,firm_id,matter_id,title,due_at,completed,created_at').maybeSingle();
    fail(result.error);
    if (!result.data) throw new Error('Follow-up not found or you do not have permission to update it.');
    return result.data;
  });

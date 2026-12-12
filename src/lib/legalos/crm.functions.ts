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

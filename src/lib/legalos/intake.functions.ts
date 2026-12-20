import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';

const firmInput = z.object({ firmId: z.uuid() });
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }

/** Open enquiries marked high or urgent, newest first, so they cannot sit unseen behind routine ones. */
export const getUrgentEnquiries = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.from('enquiries').select('id,name,email,phone,message,urgency,lead_source,created_at,status', { count: 'exact' })
      .eq('firm_id', data.firmId).in('urgency', ['high', 'urgent']).not('status', 'in', '("converted","declined")')
      .order('created_at', { ascending: false }).limit(5);
    fail(result.error);
    return { enquiries: result.data ?? [], total: result.count ?? 0 };
  });

export const getPublicIntakeSettings = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const result = await context.supabase.from('firms').select('public_intake_enabled').eq('id', data.firmId).maybeSingle();
    fail(result.error);
    return { enabled: !!result.data?.public_intake_enabled };
  });

/** Owners only: RLS on firms enforces this, and zero updated rows is reported as a permission problem. */
export const setPublicIntakeEnabled = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => firmInput.extend({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from('firms').update({ public_intake_enabled: data.enabled }).eq('id', data.firmId).select('id');
    fail(result.error);
    if (!result.data?.length) throw new Error('Only a firm owner can change the website enquiry form.');
    return { enabled: data.enabled };
  });

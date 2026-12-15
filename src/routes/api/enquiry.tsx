import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });

const body = z.object({
  firmId: z.uuid(),
  name: z.string().max(300),
  email: z.string().max(300).optional().default(''),
  phone: z.string().max(100).optional().default(''),
  message: z.string().max(6000).optional().default(''),
  urgent: z.boolean().optional().default(false),
  website: z.string().max(300).optional().default(''),
});

// Public endpoint for the firm's website form. It only calls the submit_public_enquiry function (publishable key,
// no service-role key). The database enforces opt-in, validation, the honeypot and rate limits.
export const Route = createFileRoute('/api/enquiry')({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }: { request: Request }) => {
        let parsed: z.infer<typeof body>;
        try { parsed = body.parse(await request.json()); } catch { return json({ ok: false, error: 'Please check your details and try again.' }, 400); }
        const url = process.env['SUPABASE_URL'];
        const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
        if (!url || !key) return json({ ok: false, error: 'The enquiry form is not available right now. Please phone the office.' }, 503);
        const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storage: undefined } });
        const result = await supabase.rpc('submit_public_enquiry', {
          _firm: parsed.firmId, _name: parsed.name, _email: parsed.email, _phone: parsed.phone, _message: parsed.message, _urgent: parsed.urgent, _website: parsed.website,
        });
        if (result.error) return json({ ok: false, error: result.error.message.length < 200 ? result.error.message : 'Something went wrong. Please phone the office.' }, 400);
        return json({ ok: true });
      },
    },
  },
});

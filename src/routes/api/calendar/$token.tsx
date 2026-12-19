import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';
import { buildIcs } from '@/lib/legalos/ics-utils';

const privacy = { 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' };

// Public, token-protected calendar feed. Reads go through the calendar_feed_events SECURITY DEFINER function,
// so this route uses the publishable key and never a service-role key.
export const Route = createFileRoute('/api/calendar/$token')({
  server: {
    handlers: {
      GET: async ({ params }: { params: { token: string } }) => {
        const token = params.token.replace(/\.ics$/i, '');
        if (!/^[a-f0-9]{64}$/.test(token)) return new Response('Not found', { status: 404, headers: privacy });
        const url = process.env['SUPABASE_URL'];
        const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
        if (!url || !key) return new Response('Calendar feed is not configured.', { status: 503, headers: privacy });
        const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storage: undefined } });
        try {
          const result = await supabase.rpc('calendar_feed_events', { _token: token });
          if (result.error) throw result.error;
          // Empty and inaccessible feeds share a response to avoid revealing token validity.
          return new Response(buildIcs(result.data ?? [], 'LegalOS court dates'), { status: 200, headers: { ...privacy, 'content-type': 'text/calendar; charset=utf-8' } });
        } catch {
          return new Response('Calendar feed unavailable.', { status: 502, headers: privacy });
        }
      },
    },
  },
});

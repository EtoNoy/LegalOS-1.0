import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';
import { buildIcs } from '@/lib/legalos/ics-utils';

const headers = { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' };

// Public, token-protected calendar feed. Reads go through the calendar_feed_events SECURITY DEFINER function,
// so this route uses the publishable key and never a service-role key.
export const Route = createFileRoute('/api/calendar/$token')({
  server: {
    handlers: {
      GET: async ({ params }: { params: { token: string } }) => {
        const token = params.token.replace(/\.ics$/i, '');
        if (!/^[a-f0-9]{64}$/.test(token)) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
        const url = process.env['SUPABASE_URL'];
        const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
        if (!url || !key) return new Response('Calendar feed is not configured.', { status: 503, headers: { 'cache-control': 'no-store' } });
        const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storage: undefined } });
        const result = await supabase.rpc('calendar_feed_events', { _token: token });
        if (result.error) return new Response('Calendar feed unavailable.', { status: 502, headers: { 'cache-control': 'no-store' } });
        // An unknown, revoked or suspended token yields no rows; treat it the same as a missing feed only when nothing can be shown.
        return new Response(buildIcs(result.data ?? [], 'Frontline court dates'), { status: 200, headers });
      },
    },
  },
});

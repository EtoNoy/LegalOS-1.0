import { afterEach, expect, it, vi } from 'vitest';
import { Route } from '../routes/api/calendar/$token';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc }) }));

const { GET } = (Route as unknown as {
  server: { handlers: { GET: (request: { params: { token: string } }) => Promise<Response> } }
}).server.handlers;
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

it('keeps private feed responses and failures out of HTTP caches', async () => {
  const token = 'a'.repeat(64);
  const get = (value: string) => GET({ params: { token: value } });
  vi.stubEnv('SUPABASE_URL', '');
  const invalid = await get('invalid');
  const missing = await get(token);
  expect(rpc).not.toHaveBeenCalled();
  vi.stubEnv('SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'test');
  rpc.mockRejectedValueOnce(new Error('private error')).mockResolvedValueOnce({ data: [], error: null });
  const unavailable = await get(token);
  const empty = await get(token + '.ics');
  expect(rpc).toHaveBeenLastCalledWith('calendar_feed_events', { _token: token });
  const responses = [invalid, missing, unavailable, empty];
  expect(responses.map(r => r.status)).toEqual([404, 503, 502, 200]);
  for (const response of responses) {
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await response.text()).not.toMatch(/private error|a{64}/);
  }
});

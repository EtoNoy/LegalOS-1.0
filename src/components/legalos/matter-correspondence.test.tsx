import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { MatterCorrespondence } from './matter-correspondence';

const load = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/legalos/crm.functions', () => ({ getClientActivityPage: load }));
afterEach(() => { cleanup(); load.mockReset(); });

const scope = { firmId: 'firm', clientId: 'client', matterId: 'matter' };
const record = (id: number) => ({
  id: String(id), channel: 'email', subject: 'Letter ' + id, direction: 'inbound',
  body: 'Private advice ' + id, occurred_at: '2026-10-04T01:30:00Z',
});
function setup() {
  const client = new QueryClient();
  const view = (matterId: string) => <QueryClientProvider client={client}>
    <MatterCorrespondence key={matterId} {...scope} matterId={matterId}/>
  </QueryClientProvider>;
  const { rerender } = render(view(scope.matterId));
  return () => rerender(view('another'));
}

it('pages within one matter and drops previous results when changing files', async () => {
  load.mockResolvedValueOnce({ records: Array.from({ length: 20 }, (_, i) => record(i)), total: 21 })
    .mockResolvedValueOnce({ records: [record(20)], total: 21 })
    .mockResolvedValueOnce({ records: [], total: 0 });
  const switchFile = setup();
  await screen.findByText('1–20 of 21');
  expect(load).toHaveBeenCalledWith({ data: { ...scope, offset: 0, limit: 20 } });
  fireEvent.click(screen.getByText('Older'));
  await screen.findByText('Letter 20');
  expect(load).toHaveBeenLastCalledWith({ data: { ...scope, offset: 20, limit: 20 } });
  expect(screen.getByText('Older')).toHaveProperty('disabled', true);
  switchFile();
  expect(screen.queryByText('Private advice 20')).toBeNull();
  await screen.findByText(/No correspondence linked/);
  expect(load).toHaveBeenLastCalledWith({ data: { ...scope, matterId: 'another', offset: 0, limit: 20 } });
});

it('distinguishes denied reads from empty history and supports a fresh retry', async () => {
  load.mockRejectedValueOnce(new Error('Denied')).mockResolvedValueOnce({ records: [record(1)], total: 1 });
  setup();
  await screen.findByRole('alert');
  expect(screen.queryByText(/No correspondence linked/)).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  await screen.findByText('Letter 1');
});

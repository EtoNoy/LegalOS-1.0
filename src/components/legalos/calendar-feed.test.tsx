import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { CalendarFeedButton } from './calendar-feed';

const state = vi.hoisted(() => ({
  firm: 'first', user: 'person', load: vi.fn(), create: vi.fn(), revoke: vi.fn(),
}));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('./firm-context', () => ({ useFirm: () => ({ firm: { id: state.firm }, userId: state.user }) }));
vi.mock('@/lib/legalos/events.functions', () => ({
  getCalendarFeedStatus: state.load, createCalendarFeedLink: state.create, revokeCalendarFeedLink: state.revoke,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  state.firm = 'first';
  state.user = 'person';
});

function setup() {
  const client = new QueryClient();
  const view = () => <QueryClientProvider client={client}><CalendarFeedButton/></QueryClientProvider>;
  const rendered = render(view());
  fireEvent.click(screen.getByText('Phone reminders'));
  return { client, update: () => rendered.rerender(view()) };
}

it.each(['firm', 'user'] as const)('clears the private link on a %s change without caching it', async key => {
  const token = 'f'.repeat(64);
  state.load.mockResolvedValueOnce({ active: false }).mockResolvedValue({ active: true });
  state.create.mockResolvedValue({ token });
  const { client, update } = setup();
  fireEvent.click(await screen.findByText('Create my link'));
  await screen.findByText('Copy link');
  expect(screen.getAllByDisplayValue(new RegExp(token))).toHaveLength(2);
  for (const mutation of client.getMutationCache().getAll()) expect(mutation.state.data).toBeUndefined();
  state[key] = 'second';
  update();
  expect(screen.queryAllByDisplayValue(new RegExp(token))).toHaveLength(0);
  expect(screen.queryByText('Copy link')).toBeNull();
});

it('requires a successful status read and disables rotation during revocation', async () => {
  state.load.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({ active: true });
  state.revoke.mockReturnValue(new Promise(() => {}));
  setup();
  await screen.findByRole('alert');
  expect(screen.queryByText('Create my link')).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  fireEvent.click(await screen.findByText('Turn off the link'));
  await waitFor(() => expect(screen.getByText('Make a new link')).toHaveProperty('disabled', true));
  expect(state.create).not.toHaveBeenCalled();
});

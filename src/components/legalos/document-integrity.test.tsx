import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DocumentIntegrity } from './document-integrity';

const check = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/legalos/document-integrity.functions', () => ({ checkDocumentVersion: check }));
const ids = { firmId: 'f', documentId: 'd', versionId: 'v' };
afterEach(() => { cleanup(); check.mockReset(); });

it('requires an explicit check and replaces stale results on retry', async () => {
  const result = { checkedAt: '2026-01-01T00:00:00Z', size: 3, digest: 'a'.repeat(64) };
  check.mockResolvedValueOnce({ ...result, outcome: 'match' })
    .mockResolvedValueOnce({ ...result, outcome: 'different' })
    .mockRejectedValueOnce(new Error('private path'));
  render(<DocumentIntegrity {...ids}/>);
  expect(check).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Check stored file'));
  await screen.findByText(/Stored bytes match/);
  expect(check.mock.calls[0]?.[0].data).toEqual(ids);
  fireEvent.click(screen.getByText('Check again'));
  await screen.findByText(/Do not open/);
  expect(screen.queryByText(/Stored bytes match/)).toBeNull();
  fireEvent.click(screen.getByText('Check again'));
  await screen.findByText(/Check unavailable/);
  expect(screen.queryByText(result.digest)).toBeNull();
  expect(screen.queryByText('private path')).toBeNull();
});

it('cancels an in-flight check on leaving the version list', () => {
  check.mockImplementation(() => new Promise(() => {}));
  const view = render(<DocumentIntegrity {...ids}/>);
  fireEvent.click(screen.getByText('Check stored file'));
  const signal = check.mock.calls[0]?.[0].signal;
  expect(signal.aborted).toBe(false);
  view.unmount();
  expect(signal.aborted).toBe(true);
});

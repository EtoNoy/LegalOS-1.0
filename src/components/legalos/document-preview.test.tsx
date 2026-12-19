import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DocumentPreview } from './document-preview';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('releases each local preview when replacing or closing a version and expires the latest one', () => {
  vi.useFakeTimers();
  const revoke = vi.fn();
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second'),
    revokeObjectURL: revoke,
  });
  const onExpire = vi.fn();
  const view = (type: string) => <DocumentPreview name="Record" file={new Blob(['test'], { type })} onExpire={onExpire}/>;
  const { rerender, unmount } = render(view('image/png'));
  expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:first');
  act(() => { vi.advanceTimersByTime(20000); });
  rerender(view('application/pdf'));
  expect(revoke).toHaveBeenCalledWith('blob:first');
  expect(screen.getByTitle('Record')).toHaveAttribute('src', 'blob:second');
  act(() => { vi.advanceTimersByTime(59999); });
  expect(onExpire).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(1); });
  expect(onExpire).toHaveBeenCalledOnce();
  unmount();
  expect(revoke).toHaveBeenCalledWith('blob:second');
});

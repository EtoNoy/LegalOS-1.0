import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { QuickAdd } from './quick-add';

const account = vi.hoisted(() => ({ firm: { id: 'synthetic' }, role: 'owner' }));
vi.mock('./firm-context', () => ({ useFirm: () => account }));
vi.mock('@tanstack/react-start', async importOriginal => ({
  ...await importOriginal<typeof import('@tanstack/react-start')>(),
  useServerFn: () => async () => ({ matters: [], clients: [] }),
}));

afterEach(cleanup);

function open(role: string) {
  account.role = role;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><header><QuickAdd/></header></QueryClientProvider>);
  const trigger = screen.getByRole('button', { name: 'Quick add' });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Quick add' });
  expect(trigger.closest('header')).not.toContainElement(dialog);
  return { trigger, dialog, controls: within(dialog) };
}

it('escapes the header, keeps the picker in sync and restores focus on Escape', async () => {
  const { trigger, dialog, controls } = open('owner');
  const picker = controls.getByRole('combobox', { name: 'Add' });
  fireEvent.change(picker, { target: { value: 'invoice' } });
  expect(controls.getByRole('button', { name: 'Invoice' })).toHaveAttribute('aria-pressed', 'true');
  expect(controls.getByRole('button', { name: 'Create draft invoice' })).toBeVisible();
  fireEvent.click(controls.getByRole('button', { name: 'Task' }));
  expect(picker).toHaveValue('task');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps restricted actions out of both staff selectors', () => {
  const { controls } = open('staff');
  for (const name of ['Matter', 'Invoice']) {
    expect(controls.queryByRole('option', { name })).toBeNull();
    expect(controls.queryByRole('button', { name })).toBeNull();
  }
  fireEvent.click(controls.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('opens assistant proposals in the editable task form without assigning a matter or deadline', () => {
  const dismiss = vi.fn();
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><QuickAdd taskDraft="Review affidavit" dismissDraft={dismiss}/></QueryClientProvider>);
  expect(screen.getByRole('combobox',{name:'Add'})).toHaveValue('task');
  const title = screen.getByDisplayValue('Review affidavit');
  fireEvent.change(title,{target:{value:'Review signed affidavit'}});
  expect(title).toHaveValue('Review signed affidavit');
  expect(screen.getByRole('combobox',{name:'Matter (optional)'})).toHaveValue('');
  expect(document.querySelector('input[type="datetime-local"]')).toHaveValue('');
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

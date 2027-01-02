import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ClientProfile } from './client-profile';

const mocks = vi.hoisted(() => ({
  profile: vi.fn(), documents: vi.fn(), enquiries: vi.fn(), activities: vi.fn(), openRecord: vi.fn(), contacts: vi.fn(), saveContact: vi.fn(), followups: vi.fn(), addFollowUp: vi.fn(),
}));
vi.mock('./firm-context', () => ({ useFirm: () => ({ firm: { id: 'firm' }, userId: 'user' }) }));
vi.mock('./global-search-context', () => ({ useGlobalSearchRequest: () => ({ openRecord: mocks.openRecord }) }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/legalos/crm.functions', () => ({
  getClientProfile: mocks.profile, getClientActivityPage: mocks.activities, getCrmClientDocumentRegister: mocks.documents,
  getCrmClientEnquiryHistory: mocks.enquiries, addClientActivity: vi.fn(), addClientFollowUp: mocks.addFollowUp, getCrmClientFollowUpPage: mocks.followups, setClientFollowUpCompleted: vi.fn(),
}));
vi.mock('@/lib/legalos/crm-client-relationships.functions', () => ({
  getCrmRelatedContacts: mocks.contacts, saveCrmRelatedContact: mocks.saveContact, getCrmDuplicateReview: vi.fn(),
}));
vi.mock('./client-fees', () => ({ ClientFees: () => null }));
vi.mock('./client-matter-finder', () => ({ RelatedMatter: () => null }));
vi.mock('@/components/legalos/client-matter-workspace', () => ({ ClientMatterWorkspace: () => null }));
vi.mock('@/components/legalos/primitives', () => ({
  PageHeading: ({ title, children }: { title: string; children: ReactNode }) => <div><h1>{title}</h1>{children}</div>,
  Status: ({ value }: { value: string }) => <span>{value}</span>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const date = '2026-12-31T00:00:00Z';
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.profile.mockResolvedValue({
    client: { id: 'client', name: 'Synthetic Client', client_type: 'individual', status: 'active', email: null, phone: null, created_at: date },
    matters: [], matterCount: 0, communications: [], communicationCount: 8, tasks: [], taskCount: 0,
    members: [], documents: [], documentCount: 0,
  });
  mocks.enquiries.mockResolvedValue({ records: [{ id: 'enquiry', name: 'Original synthetic enquiry', practice_area: 'Family law', lead_source: 'referral', conflict_check_status: 'clear', status: 'converted', created_at: date, assigned_to: null }], total: 1, offset: 0 });
  mocks.documents.mockResolvedValue({ records: [{ id: 'doc', name: 'Direct synthetic client document', matter_id: null, category: 'Correspondence', status: 'final', created_at: date }], total: 1, nextCursor: null });
  mocks.activities.mockResolvedValue({ records: [], total: 0, offset: 0, limit: 100 });
  mocks.contacts.mockResolvedValue({ records: [{ id: 'related-contact', name: 'Synthetic Director', relationship: 'Director', email: 'director@example.invalid', phone: null, notes: null, is_primary: true, archived_at: null, updated_at: date }], total: 1, offset: 0 });
  mocks.saveContact.mockResolvedValue({ id: 'related-contact' });
  mocks.followups.mockResolvedValue({ records: [], total: 0, open: 0, overdue: 0, offset: 0 });
  mocks.addFollowUp.mockResolvedValue({id:'general-client-task'});
  render(<QueryClientProvider client={client}><ClientProfile clientId="client" backLabel="Back to enquiries" onBack={vi.fn()} onEdit={vi.fn()}/></QueryClientProvider>);
}
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('opens the original enquiry from the client overview and respects the return context', async () => {
  mount();
  expect(await screen.findByRole('button', { name: 'Back to enquiries' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Original synthetic enquiry' }));
  expect(mocks.openRecord).toHaveBeenCalledWith({ id: 'enquiry', title: 'Original synthetic enquiry', destination: 'clients', kind: 'Enquiry' });
});

it('displays direct client documents even when there are no matters and opens Document Centre', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Documents' }));
  const document = await screen.findByRole('button', { name: 'Direct synthetic client document' });
  expect(screen.getByText('Filed directly to client')).toBeTruthy();
  expect(screen.queryByText(/File storage is not connected/)).toBeNull();
  expect(mocks.documents).toHaveBeenCalledWith({ data: { firmId: 'firm', clientId: 'client', search: '', before: undefined } });
  fireEvent.click(document);
  expect(mocks.openRecord).toHaveBeenCalledWith({ id: 'doc', title: 'Direct synthetic client document', kind: 'Document', destination: 'documents' });
});

it('sends search and channel changes to the full activity register, not just its loaded page', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Activity (8)' }));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Filter activity type' }), { target: { value: 'phone' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Search client activity' }), { target: { value: "O'Connor" } });
  await waitFor(() => expect(mocks.activities).toHaveBeenCalledWith({ data: { firmId: 'firm', clientId: 'client', offset: 0, limit: 100, search: "O'Connor", channel: 'phone' } }));
});

it('loads client contacts only from the chosen client and submits a version-checked edit', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Contacts' }));
  expect(await screen.findByText('Synthetic Director')).toBeTruthy();
  expect(mocks.contacts).toHaveBeenCalledWith({ data: { firmId: 'firm', clientId: 'client', archived: false, offset: 0 } });
  fireEvent.click(screen.getByRole('button', { name: 'Edit Synthetic Director' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Updated Director' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save contact' }));
  await waitFor(() => expect(mocks.saveContact).toHaveBeenCalledWith({ data: expect.objectContaining({
    firmId: 'firm', clientId: 'client', id: 'related-contact', expectedUpdatedAt: date, name: 'Updated Director', isPrimary: true,
  }) }));
});

it('permits a general follow-up even when this client has no matters', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Schedule follow-up' }));
  expect(screen.getByText(/This is a general client task/)).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', {name:'Follow-up task'}), {target:{value:'Synthetic callback'}});
  fireEvent.change(screen.getByLabelText(/Due date and time/), {target:{value:'2027-01-05T10:00'}});
  const buttons=screen.getAllByRole('button',{name:'Schedule follow-up'});
  fireEvent.click(buttons[buttons.length-1]!);
  await waitFor(()=>expect(mocks.addFollowUp).toHaveBeenCalledWith({data:expect.objectContaining({firmId:'firm',clientId:'client',matterId:'',title:'Synthetic callback'})}));
});

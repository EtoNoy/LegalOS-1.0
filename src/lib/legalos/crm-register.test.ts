import { describe, expect, it, vi } from 'vitest';
import { getCrmClientRegister, getCrmEnquiryRegister, getCrmPipelineQuickCounts, getMatterCreationClients, getCrmClientDocumentRegister, getCrmClientEnquiryHistory, assignCrmEnquiry, markCrmEnquiryContacted, getClientActivityPage, addClientFollowUp } from './crm.functions';
import { crmRegisterSearchFilter, getCrmFollowUpLabel } from './crm-utils';

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    middleware() { return this; },
    validator(parse: (data: unknown) => unknown) {
      return { handler: (handler: (args: unknown) => unknown) => (args: { data: unknown }) => handler({ ...args, data: parse(args.data) }) };
    },
  }),
}));
vi.mock('@tanstack/react-start/server', () => ({ setResponseHeader: vi.fn() }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/lib/legalos/auth-attachment', () => ({ attachFirmSession: {} }));

const firmId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const pipelineId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const stageId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const userId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function fixture(member = true) {
  const query = {
    update: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: { id: userId }, error: null }), maybeSingle: vi.fn().mockResolvedValue({ data: { id: userId }, error: null }),
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
    filter: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: [{ id: 'synthetic' }], count: 205, error: null }),
    then: (resolve: (value: unknown) => void) => resolve({ data: null, count: 42, error: null }),
  };
  const from = vi.fn(() => query);
  const rpc = vi.fn().mockResolvedValue({ data: member, error: null });
  const context = { userId, supabase: { from, rpc } };
  return { query, from, rpc, context };
}

describe('CRM registers', () => {
  it('filters and sorts the full client register before requesting a bounded page', async () => {
    const f = fixture();
    const result = await getCrmClientRegister({ data: { firmId, offset: 100, limit: 100, search: "O'Connor", status: 'active', clientType: 'business', sort: 'name_asc' }, context: f.context } as never);
    expect(f.rpc).toHaveBeenCalledWith('is_firm_member', { _firm: firmId });
    expect(f.from).toHaveBeenCalledWith('clients');
    expect(f.query.eq.mock.calls).toEqual([['firm_id', firmId], ['status', 'active'], ['client_type', 'business']]);
    expect(f.query.or).toHaveBeenCalledWith(crmRegisterSearchFilter(['name', 'email', 'phone'], "O'Connor"));
    expect(f.query.order).toHaveBeenCalledWith('name', { ascending: true });
    expect(f.query.order).toHaveBeenCalledWith('id');
    expect(f.query.range).toHaveBeenCalledWith(100, 199);
    expect(result).toMatchObject({ total: 205, offset: 100 });
  });

  it('filters overdue enquiries using incomplete same-firm tasks rather than receipt age', async () => {
    const f = fixture();
    await getCrmEnquiryRegister({ data: { firmId, pipelineId, stageId, view: 'follow_up', owner: 'mine', urgency: 'urgent', source: 'referral', conflict: 'clear', offset: 100, limit: 100 }, context: f.context } as never);
    expect(f.query.select.mock.calls[0]?.[0]).toContain('tasks!tasks_enquiry_id_firm_id_fkey!inner');
    expect(f.query.eq.mock.calls).toEqual(expect.arrayContaining([
      ['firm_id', firmId], ['pipeline_id', pipelineId], ['pipeline_stage_id', stageId],
      ['assigned_to', userId], ['next_follow_up.completed', false], ['urgency', 'urgent'], ['lead_source', 'referral'], ['conflict_check_status', 'clear'],
    ]));
    expect(f.query.not).toHaveBeenCalledWith('status', 'in', '(converted,declined)');
    expect(f.query.lte).toHaveBeenCalledWith('next_follow_up.due_at', expect.any(String));
    expect(f.query.lte).not.toHaveBeenCalledWith('created_at', expect.any(String));
    expect(f.query.limit).toHaveBeenCalledWith(1, { referencedTable: 'next_follow_up' });
    expect(f.query.range).toHaveBeenCalledWith(100, 199);
  });

  it('keeps enquiries without tasks in the ordinary register and filters future consultations explicitly', async () => {
    const f = fixture();
    await getCrmEnquiryRegister({ data: { firmId, pipelineId, view: 'consultations', owner: 'unassigned', practiceArea: 'Wills & Estates', sort: 'consultation' }, context: f.context } as never);
    expect(f.query.select.mock.calls[0]?.[0]).not.toContain('!inner');
    expect(f.query.is).toHaveBeenCalledWith('assigned_to', null);
    expect(f.query.filter).toHaveBeenCalledWith('practice_area', 'imatch', '***=Wills & Estates');
    expect(f.query.gte).toHaveBeenCalledWith('consultation_at', expect.any(String));
    expect(f.query.order).toHaveBeenCalledWith('consultation_at', { ascending: true, nullsFirst: false });
  });

  it('denies inactive membership before reading clients or enquiries', async () => {
    const f = fixture(false);
    await expect(getCrmClientRegister({ data: { firmId }, context: f.context } as never)).rejects.toThrow('no longer active');
    await expect(getCrmEnquiryRegister({ data: { firmId, pipelineId }, context: f.context } as never)).rejects.toThrow('no longer active');
    expect(f.from).not.toHaveBeenCalled();
  });

  it('validates invalid IDs, filters and page sizes', async () => {
    const f = fixture();
    expect(() => getCrmEnquiryRegister({ data: { firmId, pipelineId: 'invalid' }, context: f.context } as never)).toThrow();
    expect(() => getCrmClientRegister({ data: { firmId, limit: 101 }, context: f.context } as never)).toThrow();
    expect(() => getCrmClientRegister({ data: { firmId, status: 'invalid' }, context: f.context } as never)).toThrow();
    expect(f.from).not.toHaveBeenCalled();
  });

  it('searches the entire client register when linking an enquiry, in stable pages', async () => {
    const f = fixture();
    await getMatterCreationClients({ data: { firmId, offset: 100, search: "O'Connor" }, context: f.context } as never);
    expect(f.query.eq).toHaveBeenCalledWith('firm_id', firmId);
    expect(f.query.or).toHaveBeenCalledWith(crmRegisterSearchFilter(['name', 'email', 'phone'], "O'Connor"));
    expect(f.query.range).toHaveBeenCalledWith(100, 149);
  });
});

describe('CRM display and literal search', () => {
  it('preserves punctuation and quotes each literal search value', () => {
    const term = 'O\'Connor, (50%) "test"';
    expect(crmRegisterSearchFilter(['name', 'email'], term)).toBe(['name', 'email'].map(column => column + '.imatch.' + JSON.stringify('***=' + term)).join(','));
    expect(crmRegisterSearchFilter(['name'], ' ')).toBeNull();
    expect(crmRegisterSearchFilter(['name'], 'A')).toBe('name.imatch."***=A"');
  });
  it('distinguishes actual due, future and undated tasks', () => {
    const now = Date.parse('2026-12-31T00:00:00Z');
    expect(getCrmFollowUpLabel(undefined, now, 'Australia/Sydney')).toEqual({ due: false, label: 'No open follow-up' });
    expect(getCrmFollowUpLabel({ due_at: null }, now, 'Australia/Sydney')).toEqual({ due: false, label: 'Follow-up without due date' });
    expect(getCrmFollowUpLabel({ due_at: '2026-12-31T00:00:00Z' }, now, 'Australia/Sydney')).toMatchObject({ due: true });
    expect(getCrmFollowUpLabel({ due_at: '2027-01-01T00:00:00Z' }, now, 'Australia/Sydney')).toMatchObject({ due: false });
    expect(getCrmFollowUpLabel({ due_at: 'invalid' }, now, 'Australia/Sydney')).toEqual({ due: false, label: 'Follow-up date unavailable' });
  });
});

describe('Client-linked documents and targeted enquiry actions', () => {
  const clientId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const documentId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const updatedAt = '2026-12-31T00:00:00+00:00';
  const directDocument = { id: documentId, name: 'Synthetic letter', category: null, status: 'final', created_at: updatedAt, client_id: clientId, matter_id: null, matter_client_id: null, matter_exists: false };

  it('uses the existing secure client-filtered document register and keeps direct client files', async () => {
    const f = fixture();
    f.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: { total: 1, records: [directDocument], nextCursor: null }, error: null });
    const result = await getCrmClientDocumentRegister({ data: { firmId, clientId, search: 'letter' }, context: f.context } as never);
    expect(f.query.eq).toHaveBeenCalledWith('firm_id', firmId);
    expect(f.query.eq).toHaveBeenCalledWith('id', clientId);
    expect(f.rpc).toHaveBeenLastCalledWith('document_register_page', expect.objectContaining({
      _firm_id: firmId, _limit: 50, _search: 'letter',
      _filters: expect.objectContaining({ clientId, filingScope: 'all', categoryGroup: 'All documents' }),
    }));
    expect(result.records).toEqual([directDocument]);
  });

  it('fails closed rather than showing a document returned for another client', async () => {
    const f = fixture();
    f.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: { total: 1, records: [{ ...directDocument, client_id: userId }], nextCursor: null }, error: null });
    await expect(getCrmClientDocumentRegister({ data: { firmId, clientId }, context: f.context } as never)).rejects.toThrow('outside the selected client');
  });

  it('updates only assignment and compares the row version rather than overwriting intake details', async () => {
    const f = fixture();
    await assignCrmEnquiry({ data: { firmId, enquiryId: clientId, assignedTo: userId, expectedUpdatedAt: updatedAt }, context: f.context } as never);
    expect(f.query.update).toHaveBeenCalledExactlyOnceWith({ assigned_to: userId });
    expect(f.query.eq).toHaveBeenCalledWith('updated_at', updatedAt);
    expect(f.query.eq).toHaveBeenCalledWith('status', 'active');
  });

  it('marks only a still-new unlinked enquiry contacted and rejects a stale row', async () => {
    const f = fixture();
    f.query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(markCrmEnquiryContacted({ data: { firmId, enquiryId: clientId, expectedUpdatedAt: updatedAt }, context: f.context } as never)).rejects.toThrow('changed or is no longer new');
    expect(f.query.update).toHaveBeenCalledExactlyOnceWith({ status: 'contacted' });
    expect(f.query.eq).toHaveBeenCalledWith('status', 'new');
    expect(f.query.is).toHaveBeenCalledWith('client_id', null);
    expect(f.query.eq).toHaveBeenCalledWith('updated_at', updatedAt);
  });
});

describe('Client activity and follow-up workflow', () => {
  const clientId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  it('applies activity channel and literal search on the server before requesting the next page', async () => {
    const f = fixture();
    const result = await getClientActivityPage({ data: { firmId, clientId, channel: 'phone', search: "O'Connor", offset: 100 }, context: f.context } as never);
    expect(f.query.eq).toHaveBeenCalledWith('client_id', clientId);
    expect(f.query.eq).toHaveBeenCalledWith('channel', 'phone');
    expect(f.query.or).toHaveBeenCalledWith(crmRegisterSearchFilter(['subject', 'body', 'channel', 'direction'], "O'Connor"));
    expect(f.query.range).toHaveBeenCalledWith(100, 199);
    expect(result.total).toBe(205);
  });

  it('assigns a follow-up only to an active member of the selected firm', async () => {
    const f = fixture();
    await addClientFollowUp({ data: { firmId, clientId, matterId: stageId, title: 'Synthetic callback', dueAt: '2027-01-02T00:00:00Z', assigneeId: userId }, context: f.context } as never);
    expect(f.query.eq).toHaveBeenCalledWith('firm_id', firmId);
    expect(f.query.eq).toHaveBeenCalledWith('user_id', userId);
    expect(f.query.eq).toHaveBeenCalledWith('status', 'active');
    expect(f.query.insert).toHaveBeenCalledWith(expect.objectContaining({ firm_id: firmId, matter_id: stageId, assignee_id: userId }));
    const gone = fixture();
    gone.query.maybeSingle.mockResolvedValueOnce({ data: { id: stageId }, error: null }).mockResolvedValueOnce({ data: null, error: null });
    await expect(addClientFollowUp({ data: { firmId, clientId, matterId: stageId, title: 'Synthetic callback', dueAt: '2027-01-02T00:00:00Z', assigneeId: userId }, context: gone.context } as never)).rejects.toThrow('active firm member');
    expect(gone.query.insert).not.toHaveBeenCalled();
  });
});

it('requests exact pipeline-wide quick-view counts using firm membership and real due tasks', async () => {
  const f = fixture();
  const result = await getCrmPipelineQuickCounts({ data: { firmId, pipelineId }, context: f.context } as never);
  expect(f.query.select).toHaveBeenCalledWith('id,due_tasks:tasks!tasks_enquiry_id_firm_id_fkey!inner(id)', { count: 'exact', head: true });
  expect(f.query.eq).toHaveBeenCalledWith('firm_id', firmId);
  expect(f.query.eq).toHaveBeenCalledWith('pipeline_id', pipelineId);
  expect(f.query.eq).toHaveBeenCalledWith('due_tasks.completed', false);
  expect(f.query.lte).toHaveBeenCalledWith('due_tasks.due_at', expect.any(String));
  expect(result).toEqual({ all: 42, open: 42, follow_up: 42, stale: 42, consultations: 42, closed: 42 });
});

it('recovers original enquiries using the exact client relationship and firm scope', async () => {
  const f = fixture();
  const clientId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const result = await getCrmClientEnquiryHistory({ data: { firmId, clientId, offset: 10 }, context: f.context } as never);
  expect(f.query.eq).toHaveBeenCalledWith('firm_id', firmId);
  expect(f.query.eq).toHaveBeenCalledWith('client_id', clientId);
  expect(f.query.range).toHaveBeenCalledWith(10, 19);
  expect(result).toMatchObject({ total: 205, offset: 10 });
});

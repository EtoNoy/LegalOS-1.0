import { describe, expect, it, vi } from 'vitest';
import { loadFirmMemberDirectory } from '@/lib/legalos/member-directory';

describe('privacy-aware firm member directory client', () => {
  it('calls the firm-scoped directory RPC and returns its roster', async () => {
    const rows = [{ id: 'membership-1', user_id: 'user-1', role: 'owner' as const, status: 'active' as const, created_at: '2026-12-01T00:00:00Z', full_name: 'Firm Owner', email: 'owner@example.com' }];
    const rpc = vi.fn().mockResolvedValue({ data: rows, error: null });
    const result = await loadFirmMemberDirectory({ rpc }, 'firm-1');
    expect(rpc).toHaveBeenCalledWith('get_firm_member_directory', { _firm_id: 'firm-1' });
    expect(result).toEqual(rows);
  });

  it('surfaces database authorization errors instead of returning an empty roster', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'Your firm membership is no longer active.' } });
    await expect(loadFirmMemberDirectory({ rpc }, 'firm-1')).rejects.toThrow('Your firm membership is no longer active.');
  });
});

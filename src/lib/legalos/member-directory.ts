export type FirmMemberDirectoryEntry = {
  id: string;
  user_id: string;
  role: 'owner' | 'solicitor' | 'staff';
  status: 'active' | 'suspended' | 'revoked';
  created_at: string;
  full_name: string | null;
  email: string | null;
};

type DirectoryRpcResult = {
  data: FirmMemberDirectoryEntry[] | null;
  error: { message: string } | null;
};

/** Uses the database's privacy-aware directory instead of bypassing profile RLS in application queries. */
export async function loadFirmMemberDirectory(client: unknown, firmId: string): Promise<FirmMemberDirectoryEntry[]> {
  const rpc = (client as { rpc: unknown }).rpc as unknown as {
    bind: (thisArg: unknown) => (name: string, args: Record<string, unknown>) => Promise<DirectoryRpcResult>;
  };
  const result = await rpc.bind(client)('get_firm_member_directory', { _firm_id: firmId });
  if (result.error) throw new Error(result.error.message);
  return result.data ?? [];
}

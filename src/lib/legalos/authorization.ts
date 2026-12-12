/**
 * Central permission policy for LegalOS.
 *
 * This is a shared policy definition, not an authorization boundary by itself.
 * Enforce the same rules in trusted server handlers and Supabase RLS before
 * exposing any firm data. Never rely on browser checks to protect records.
 */

export type FirmRole = 'firm_owner' | 'solicitor' | 'staff';
export type MembershipStatus = 'active' | 'invited' | 'suspended' | 'revoked';
export type FirmResource = 'firm' | 'membership' | 'client' | 'enquiry';
export type FirmAction = 'read' | 'create' | 'update' | 'archive' | 'manage';

export interface FirmMembership {
  userId: string;
  firmId: string;
  role: FirmRole;
  status: MembershipStatus;
}

const OWNER_ACTIONS: readonly FirmAction[] = ['read', 'create', 'update', 'archive', 'manage'];
const SOLICITOR_ACTIONS: readonly FirmAction[] = ['read', 'create', 'update', 'archive'];
const STAFF_ENQUIRY_ACTIONS: readonly FirmAction[] = ['read', 'create', 'update'];
const STAFF_CLIENT_ACTIONS: readonly FirmAction[] = ['read'];

const ROLE_PERMISSIONS: Record<FirmRole, Partial<Record<FirmResource, readonly FirmAction[]>>> = {
  firm_owner: {
    firm: OWNER_ACTIONS,
    membership: OWNER_ACTIONS,
    client: OWNER_ACTIONS,
    enquiry: OWNER_ACTIONS,
  },
  solicitor: {
    client: SOLICITOR_ACTIONS,
    enquiry: SOLICITOR_ACTIONS,
  },
  staff: {
    client: STAFF_CLIENT_ACTIONS,
    enquiry: STAFF_ENQUIRY_ACTIONS,
  },
};

/** A membership is usable only while active and for the exact requested firm. */
export function isActiveFirmMember(
  membership: FirmMembership | null | undefined,
  userId: string,
  firmId: string,
): membership is FirmMembership {
  return Boolean(
    membership &&
      membership.status === 'active' &&
      membership.userId === userId &&
      membership.firmId === firmId,
  );
}

/** Default-deny role policy. Call only after verifying the membership server-side. */
export function canPerformFirmAction(
  role: FirmRole,
  resource: FirmResource,
  action: FirmAction,
): boolean {
  return ROLE_PERMISSIONS[role][resource]?.includes(action) ?? false;
}

/**
 * Verify the membership, tenant boundary, and role permission together.
 * The caller must obtain membership from a trusted server/database query,
 * never from client-supplied role or firm metadata.
 */
export function authorizeFirmAction(input: {
  membership: FirmMembership | null | undefined;
  userId: string;
  firmId: string;
  resource: FirmResource;
  action: FirmAction;
}): boolean {
  const { membership, userId, firmId, resource, action } = input;
  return (
    isActiveFirmMember(membership, userId, firmId) &&
    canPerformFirmAction(membership.role, resource, action)
  );
}

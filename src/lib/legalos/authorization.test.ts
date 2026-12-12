import { describe, expect, it } from 'vitest';
import {
  authorizeFirmAction,
  canPerformFirmAction,
  isActiveFirmMember,
  type FirmMembership,
} from './authorization';

const activeOwner: FirmMembership = {
  userId: 'user-a',
  firmId: 'firm-a',
  role: 'firm_owner',
  status: 'active',
};

describe('firm membership boundary', () => {
  it('accepts only an active membership for the exact user and firm', () => {
    expect(isActiveFirmMember(activeOwner, 'user-a', 'firm-a')).toBe(true);
    expect(isActiveFirmMember(activeOwner, 'user-b', 'firm-a')).toBe(false);
    expect(isActiveFirmMember(activeOwner, 'user-a', 'firm-b')).toBe(false);
    expect(isActiveFirmMember({ ...activeOwner, status: 'suspended' }, 'user-a', 'firm-a')).toBe(false);
    expect(isActiveFirmMember({ ...activeOwner, status: 'revoked' }, 'user-a', 'firm-a')).toBe(false);
    expect(isActiveFirmMember(null, 'user-a', 'firm-a')).toBe(false);
  });
});

describe('default-deny role permissions', () => {
  it('allows owners to manage firm records and memberships', () => {
    expect(canPerformFirmAction('firm_owner', 'firm', 'manage')).toBe(true);
    expect(canPerformFirmAction('firm_owner', 'membership', 'create')).toBe(true);
    expect(canPerformFirmAction('firm_owner', 'client', 'archive')).toBe(true);
  });

  it('allows solicitors to work with clients and enquiries but not manage firm access', () => {
    expect(canPerformFirmAction('solicitor', 'client', 'update')).toBe(true);
    expect(canPerformFirmAction('solicitor', 'enquiry', 'create')).toBe(true);
    expect(canPerformFirmAction('solicitor', 'membership', 'manage')).toBe(false);
    expect(canPerformFirmAction('solicitor', 'firm', 'update')).toBe(false);
  });

  it('limits staff to reading clients and handling enquiries', () => {
    expect(canPerformFirmAction('staff', 'client', 'read')).toBe(true);
    expect(canPerformFirmAction('staff', 'client', 'update')).toBe(false);
    expect(canPerformFirmAction('staff', 'enquiry', 'create')).toBe(true);
    expect(canPerformFirmAction('staff', 'enquiry', 'update')).toBe(true);
    expect(canPerformFirmAction('staff', 'enquiry', 'archive')).toBe(false);
    expect(canPerformFirmAction('staff', 'membership', 'read')).toBe(false);
  });

  it('denies inactive memberships and cross-firm access before checking role', () => {
    expect(authorizeFirmAction({
      membership: activeOwner,
      userId: 'user-a',
      firmId: 'firm-b',
      resource: 'client',
      action: 'read',
    })).toBe(false);
    expect(authorizeFirmAction({
      membership: { ...activeOwner, status: 'suspended' },
      userId: 'user-a',
      firmId: 'firm-a',
      resource: 'client',
      action: 'read',
    })).toBe(false);
    expect(authorizeFirmAction({
      membership: activeOwner,
      userId: 'user-a',
      firmId: 'firm-a',
      resource: 'membership',
      action: 'manage',
    })).toBe(true);
  });
});

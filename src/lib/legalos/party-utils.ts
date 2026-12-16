export const PARTY_ROLES = ['co_accused', 'witness', 'complainant', 'prosecutor', 'police', 'expert', 'family_member', 'friend', 'support_person', 'employer', 'other_contact', 'other'] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];
export const PARTY_ROLE_LABELS: Record<PartyRole, string> = {
  co_accused: 'Co-accused',
  witness: 'Witness',
  complainant: 'Complainant',
  prosecutor: 'Prosecutor',
  police: 'Police',
  expert: 'Expert',
  family_member: 'Family member',
  friend: 'Friend',
  support_person: 'Support person',
  employer: 'Employer',
  other_contact: 'Other related contact',
  other: 'Other',
};
export const partyRoleLabel = (role: string) => PARTY_ROLE_LABELS[role as PartyRole] ?? role;

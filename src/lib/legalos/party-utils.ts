export const PARTY_ROLES = ['co_accused', 'witness', 'complainant', 'prosecutor', 'police', 'expert', 'other'] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];
export const PARTY_ROLE_LABELS: Record<PartyRole, string> = {
  co_accused: 'Co-accused',
  witness: 'Witness',
  complainant: 'Complainant',
  prosecutor: 'Prosecutor',
  police: 'Police',
  expert: 'Expert',
  other: 'Other',
};
export const partyRoleLabel = (role: string) => PARTY_ROLE_LABELS[role as PartyRole] ?? role;

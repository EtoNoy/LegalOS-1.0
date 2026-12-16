export const EVIDENCE_TYPES = ['document','photograph','video','audio','physical','digital','forensic','other'] as const;
export const CUSTODY_EVENT_TYPES = ['received','transferred','inspected','copied','stored','released','returned','other'] as const;
export type EvidenceType = typeof EVIDENCE_TYPES[number];
export type CustodyEventType = typeof CUSTODY_EVENT_TYPES[number];

export function evidenceTypeLabel(value: string) {
  return ({ document: 'Document', photograph: 'Photograph', video: 'Video', audio: 'Audio', physical: 'Physical item', digital: 'Digital material', forensic: 'Forensic material', other: 'Other' } as Record<string,string>)[value] ?? value;
}
export function custodyEventLabel(value: string) {
  return ({ received: 'Received', transferred: 'Transferred', inspected: 'Inspected', copied: 'Copied', stored: 'Stored', released: 'Released', returned: 'Returned', other: 'Other' } as Record<string,string>)[value] ?? value;
}
export function sortCustodyEvents<T extends { occurred_at: string; id: string }>(events: T[]) {
  return [...events].sort((a,b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime() || b.id.localeCompare(a.id));
}

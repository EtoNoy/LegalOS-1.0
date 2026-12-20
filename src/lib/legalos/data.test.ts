import { describe, expect, it } from 'vitest';
import { clients, documents, filterRows, invoices, matterProfiles, matters, navigation } from './data';
import { integrations } from './integrations';

describe('Sample directory filters', () => {
  it('finds a client using a case-insensitive name', () => {
    expect(filterRows(clients, '  OLIVIA  ', 'All statuses').map(row => row.id)).toEqual(['CL-001']);
  });
  it('combines status and reference search', () => {
    expect(filterRows(clients, 'CL-003', 'New enquiry').map(row => row.name)).toEqual(['William Parker']);
    expect(filterRows(clients, 'CL-003', 'Active')).toEqual([]);
  });
});
describe('Matter workspace sample records', () => {
  it('gives every sample matter a brief, key dates and activity', () => {
    expect(matters.map(row => row.id)).toEqual(['MAT-2026-042', 'MAT-2026-041', 'MAT-2026-040', 'MAT-2026-039', 'MAT-2026-038', 'MAT-2026-037']);
    for (const matter of matters) {
      expect(matterProfiles[matter.id]?.summary.length).toBeGreaterThan(0);
      expect(matterProfiles[matter.id]?.keyDates.length).toBeGreaterThan(0);
      expect(matterProfiles[matter.id]?.activity.length).toBeGreaterThan(0);
    }
  });
  it('links the settlement matter to its own document and invoice', () => {
    expect(documents.filter(row => row.secondary.includes('MAT-2026-042')).map(row => row.id)).toEqual(['DOC-018']);
    expect(invoices.filter(row => row.secondary.includes('MAT-2026-042')).map(row => row.id)).toEqual(['INV-2026-128']);
  });
});
describe('Foundation integration boundary', () => {
  it('does not claim any planned external service is operational', () => {
    expect(integrations.map(item => item.status)).toEqual(Array(8).fill('Planned'));
  });
});

describe('Primary navigation language', () => {
  it('uses clear small-firm workspace labels', () => {
    const labels = navigation.filter(item => item.group === 'main').map(item => item.title);
    expect(labels).toContain('Clients & enquiries');
    expect(labels).toContain('Tasks');
    expect(labels).toContain('Billing');
    expect(labels).not.toContain('Payments');
    expect(labels).not.toContain('Tasks & Follow-ups');
  });
});

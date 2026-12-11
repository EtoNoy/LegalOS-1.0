import { describe, expect, it } from 'vitest';
import { clients, filterRows } from './data';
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
describe('Foundation integration boundary', () => {
  it('does not claim any planned external service is operational', () => {
    expect(integrations.map(item => item.status)).toEqual(Array(8).fill('Planned'));
  });
});

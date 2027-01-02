import { describe, expect, it } from 'vitest';
import { crmSavedViewFilters, crmConversionRate } from './crm-intake-model';
describe('CRM saved view and cohort rules', () => {
  it('validates private client filters without accepting sensitive search text', () => {
    const filters = { kind:'clients', status:'active', clientType:'individual', sort:'name_asc' };
    expect(crmSavedViewFilters.safeParse(filters).success).toBe(true);
    expect(crmSavedViewFilters.safeParse({...filters, search:'Synthetic contact'}).success).toBe(false);
  });
  it('rejects invalid stage references and unsupported filter values', () => {
    expect(crmSavedViewFilters.safeParse({kind:'enquiries',pipelineId:'invalid'}).success).toBe(false);
    expect(crmSavedViewFilters.safeParse({kind:'clients',status:'deleted',clientType:'all',sort:'recent'}).success).toBe(false);
  });
  it('distinguishes no intake from zero conversion and calculates a receipt-cohort rate', () => {
    expect(crmConversionRate(0,0)).toBeNull(); expect(crmConversionRate(0,4)).toBe(0); expect(crmConversionRate(2,3)).toBe(67);
  });
});

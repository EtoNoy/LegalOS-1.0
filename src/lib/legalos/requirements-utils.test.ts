import { describe, expect, it } from 'vitest';
import {
  createMatterRequirementInputSchema,
  getFirmAwarenessInputSchema,
  linkMatterRequirementSourceInputSchema,
  updateMatterRequirementInputSchema,
} from './requirements-utils';

const base = {
  firmId: '00000000-0000-4000-8000-000000000001',
  matterId: '00000000-0000-4000-8000-000000000002',
};

describe('matter requirement input contracts', () => {
  it('defaults a newly created requirement to quiet, unassessed states', () => {
    const parsed = createMatterRequirementInputSchema.parse({ ...base, title: 'Confirm instructions' });
    expect(parsed.applicabilityState).toBe('unassessed');
    expect(parsed.activationState).toBe('not_triggered');
    expect(parsed.progressState).toBe('not_started');
    expect(parsed.origin).toBe('lawyer');
    expect(createMatterRequirementInputSchema.safeParse({
      ...base, title: 'Untrusted origin', origin: 'ai_suggestion',
    }).success).toBe(false);
    expect(createMatterRequirementInputSchema.safeParse({
      ...base, title: 'Untrusted template', templateKey: 'firm.template', templateVersion: 1,
    }).success).toBe(false);
  });

  it('requires explicit timezone offsets for every stored instant', () => {
    expect(createMatterRequirementInputSchema.safeParse({
      ...base, title: 'Confirm instructions', dueAt: '2026-12-22T17:00:00',
    }).success).toBe(false);
    const parsed = createMatterRequirementInputSchema.parse({
      ...base, title: 'Confirm instructions', dueAt: '2026-12-22T17:00:00+11:00',
    });
    expect(parsed.dueAt).toBe('2026-12-22T06:00:00.000Z');
  });

  it('keeps timing provenance per field and rejects unknown keys', () => {
    const parsed = createMatterRequirementInputSchema.parse({
      ...base, title: 'Await prosecution material',
      expectedAt: '2026-12-22T17:00:00+11:00',
      timingSources: { expected_at: 'expected_response' },
    });
    expect(parsed.timingSources?.expected_at).toBe('expected_response');
    expect(createMatterRequirementInputSchema.safeParse({
      ...base, title: 'Invalid key', timingSources: { arbitrary: 'lawyer_set' },
    }).success).toBe(false);
    expect(createMatterRequirementInputSchema.parse({
      ...base, title: 'Court-ordered deadline', timingSources: { due_at: 'court_order' },
    }).timingSources?.due_at).toBe('court_order');
  });

  it('requires a reason when a requirement is initially dismissed', () => {
    expect(createMatterRequirementInputSchema.safeParse({
      ...base, title: 'Not applicable', progressState: 'dismissed',
    }).success).toBe(false);
    expect(createMatterRequirementInputSchema.parse({
      ...base, title: 'Not applicable', progressState: 'dismissed',
      resolutionNote: 'Confirmed not relevant',
    }).progressState).toBe('dismissed');
  });

  it('does not let update inputs change origin or template identity', () => {
    expect(updateMatterRequirementInputSchema.safeParse({
      ...base, id: base.matterId, origin: 'ai_suggestion',
    }).success).toBe(false);
    expect(updateMatterRequirementInputSchema.safeParse({
      ...base, id: base.matterId, templateKey: 'other.template',
    }).success).toBe(false);
  });

  it('validates typed source references before the database checks their matter relationship', () => {
    expect(linkMatterRequirementSourceInputSchema.parse({
      ...base, requirementId: base.matterId, sourceType: 'task',
      sourceRecordId: base.firmId, sourceLabel: 'Review disclosure task',
    }).sourceType).toBe('task');
    expect(linkMatterRequirementSourceInputSchema.safeParse({
      ...base, requirementId: base.matterId, sourceType: 'invoice',
      sourceRecordId: base.firmId, sourceLabel: 'Invoice',
    }).success).toBe(false);
  });
});

it('validates firm-wide awareness query scope and display time zone', () => {
  expect(getFirmAwarenessInputSchema.parse({
    firmId: base.firmId,
    zone: 'Australia/Sydney',
  })).toEqual({ firmId: base.firmId, zone: 'Australia/Sydney' });
  expect(getFirmAwarenessInputSchema.safeParse({
    firmId: base.firmId,
    zone: '',
  }).success).toBe(false);
});

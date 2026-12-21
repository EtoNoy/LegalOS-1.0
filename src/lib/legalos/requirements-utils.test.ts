import { describe, expect, it } from 'vitest';
import { buildFirmAwarenessSnapshot, type FirmAwarenessRow } from './requirements-utils';
import {
  createMatterRequirementInputSchema,
  getFirmAwarenessInputSchema,
  linkMatterRequirementSourceInputSchema,
  updateMatterRequirementInputSchema,
  createFirmRequirementTemplateInputSchema,
  requirementTemplateItemsSchema,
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
    const eventId = '00000000-0000-4000-8000-000000000099';
    expect(createMatterRequirementInputSchema.parse({
      ...base, title: 'Court appearance preparation', matterEventId: eventId,
    }).matterEventId).toBe(eventId);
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


describe('firm-wide awareness aggregation', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');
  const baseRow = (overrides: Partial<FirmAwarenessRow>): FirmAwarenessRow => ({
    id: '00000000-0000-4000-8000-000000000010',
    matter_id: '00000000-0000-4000-8000-000000000002',
    title: 'Review disclosure',
    applicability_state: 'applicable',
    activation_state: 'active',
    progress_state: 'not_started',
    expected_at: null,
    due_at: null,
    follow_up_at: null,
    review_at: null,
    waiting_on: null,
    time_zone: null,
    timing_sources: {},
    ...overrides,
  });

  it('surfaces only explicit overdue, follow-up, review and near-term timing', () => {
    const overdue = baseRow({ due_at: '2026-12-20T12:00:00.000Z' });
    const upcoming = baseRow({
      id: '00000000-0000-4000-8000-000000000011',
      progress_state: 'waiting',
      waiting_on: 'Prosecution',
      expected_at: '2026-12-23T12:00:00.000Z',
    });
    const quietWaiting = baseRow({
      id: '00000000-0000-4000-8000-000000000012',
      progress_state: 'waiting',
      waiting_on: 'Client',
      expected_at: '2026-12-20T12:00:00.000Z',
    });
    const unassessed = baseRow({
      id: '00000000-0000-4000-8000-000000000013',
      applicability_state: 'unassessed',
      due_at: '2026-12-20T12:00:00.000Z',
    });
    const result = buildFirmAwarenessSnapshot(
      [quietWaiting, unassessed, upcoming, overdue],
      new Map([[overdue.matter_id, { title: 'Smith v R', reference: 'MAT-001' }]]),
      new Map([[overdue.id, ['Court attendance note']]]),
      now,
      'Australia/Sydney',
      false,
    );

    expect(result.attentionCount).toBe(1);
    expect(result.upcomingCount).toBe(1);
    expect(result.items.map(item => item.id)).toEqual([overdue.id, upcoming.id]);
    const firstItem = result.items[0]!;
    const secondItem = result.items[1]!;
    expect(firstItem.state).toBe('overdue');
    expect(firstItem.matterTitle).toBe('Smith v R');
    expect(firstItem.sourceLabels).toEqual(['Court attendance note']);
    expect(secondItem.state).toBe('upcoming');
    expect(secondItem.nextRelevantLabel).toBe('Expected response');
    expect(secondItem.timeZone).toBe('Australia/Sydney');
  });

  it('labels future follow-ups and does not let an expected date alone become overdue', () => {
    const followUp = baseRow({
      id: '00000000-0000-4000-8000-000000000014',
      progress_state: 'waiting',
      expected_at: '2026-12-20T12:00:00.000Z',
      follow_up_at: '2026-12-23T12:00:00.000Z',
    });
    const result = buildFirmAwarenessSnapshot([followUp], new Map(), new Map(), now, 'Australia/Sydney');
    const item = result.items[0]!;
    expect(item.state).toBe('upcoming');
    expect(item.nextRelevantLabel).toBe('Follow-up');
    expect(result.attentionCount).toBe(0);
  });
});


describe('firm requirement template contracts', () => {
  const templateBase = {
    firmId: base.firmId,
    templateKey: 'local-court-mention',
    name: 'Local Court mention preparation',
    jurisdiction: 'NSW',
    court: 'Local Court',
    matterType: 'Criminal',
    appearanceType: 'Mention',
    proceduralStage: 'Pre-hearing',
    items: [
      { key: 'confirm-instructions', title: 'Confirm client instructions', description: 'Confirm the client’s current instructions.' },
    ],
  };

  it('requires a stable template key and an explicit appearance type', () => {
    expect(createFirmRequirementTemplateInputSchema.parse(templateBase).appearanceType).toBe('Mention');
    expect(createFirmRequirementTemplateInputSchema.safeParse({
      ...templateBase, templateKey: 'Local Court',
    }).success).toBe(false);
    expect(createFirmRequirementTemplateInputSchema.safeParse({
      ...templateBase, appearanceType: '',
    }).success).toBe(false);
  });

  it('validates bounded, uniquely keyed template items', () => {
    expect(requirementTemplateItemsSchema.parse(templateBase.items)).toHaveLength(1);
    expect(requirementTemplateItemsSchema.safeParse([
      { key: 'same', title: 'First' }, { key: 'same', title: 'Second' },
    ]).success).toBe(true); // Uniqueness is enforced transactionally by PostgreSQL.
    expect(requirementTemplateItemsSchema.safeParse([{ key: 'bad key', title: 'Invalid' }]).success).toBe(false);
    expect(requirementTemplateItemsSchema.safeParse([]).success).toBe(false);
    expect(requirementTemplateItemsSchema.safeParse(
      Array.from({ length: 51 }, (_, index) => ({ key: 'item-' + index, title: 'Item ' + index })),
    ).success).toBe(false);
  });

  it('does not accept client-supplied origin, publication state or arbitrary item fields', () => {
    expect(createFirmRequirementTemplateInputSchema.safeParse({
      ...templateBase, origin: 'procedural_template',
    }).success).toBe(false);
    expect(createFirmRequirementTemplateInputSchema.safeParse({
      ...templateBase, items: [{ ...templateBase.items[0], activationState: 'active' }],
    }).success).toBe(false);
  });
});

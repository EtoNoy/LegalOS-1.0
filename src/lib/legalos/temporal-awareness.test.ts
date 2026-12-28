import { describe, expect, it } from 'vitest';
import { evaluatePersistedRequirementTiming, evaluateRequirementTiming, type RequirementTimingInput } from './temporal-awareness';

const now = new Date('2026-12-21T00:00:00.000Z');
const active: RequirementTimingInput = {
  applicability: 'applicable',
  activation: 'active',
  progress: 'not_started',
};

describe('requirement temporal awareness', () => {
  it('does not surface unassessed or not-yet-triggered requirements as missing', () => {
    expect(evaluateRequirementTiming({ ...active, applicability: 'unassessed', dueAt: '2026-12-01T00:00:00Z' }, { now }).state).toBe('unassessed');
    expect(evaluateRequirementTiming({ ...active, activation: 'not_triggered', dueAt: '2026-12-01T00:00:00Z' }, { now }).state).toBe('not_triggered');
  });

  it('does not surface requirements that do not apply', () => {
    const result = evaluateRequirementTiming({ ...active, applicability: 'not_applicable' }, { now });
    expect(result.state).toBe('not_applicable');
    expect(result.attentionRequired).toBe(false);
  });

  it('keeps completed and dismissed requirements out of attention even if their dates passed', () => {
    expect(evaluateRequirementTiming({ ...active, progress: 'completed', dueAt: '2026-12-01T00:00:00Z' }, { now }).state).toBe('completed');
    expect(evaluateRequirementTiming({ ...active, progress: 'dismissed', dueAt: '2026-12-01T00:00:00Z' }, { now }).state).toBe('dismissed');
  });

  it('marks an explicit deadline overdue without confusing it with an expected response', () => {
    const result = evaluateRequirementTiming({
      ...active,
      dueAt: '2026-12-20T23:59:00Z',
      timingSources: { dueAt: 'court_order' },
    }, { now });
    expect(result.state).toBe('overdue');
    expect(result.attentionRequired).toBe(true);
    expect(result.timingSources.dueAt).toBe('court_order');
  });

  it('does not turn a passed expected response date into an overdue alert by itself', () => {
    const result = evaluateRequirementTiming({
      ...active,
      progress: 'waiting',
      expectedAt: '2026-12-20T00:00:00Z',
      waitingOn: 'Prosecution',
      timingSources: { expectedAt: 'expected_response' },
    }, { now });
    expect(result.state).toBe('waiting');
    expect(result.attentionRequired).toBe(false);
    expect(result.waitingOn).toBe('Prosecution');
  });

  it('suggests a follow-up only when the explicit follow-up date arrives', () => {
    const result = evaluateRequirementTiming({
      ...active,
      progress: 'waiting',
      expectedAt: '2026-12-20T00:00:00Z',
      followUpAt: '2026-12-21T00:00:00Z',
    }, { now });
    expect(result.state).toBe('follow_up');
    expect(result.attentionRequired).toBe(true);
  });

  it('asks for reassessment when the review date arrives', () => {
    const result = evaluateRequirementTiming({ ...active, reviewAt: '2026-12-21T00:00:00Z' }, { now });
    expect(result.state).toBe('review_due');
    expect(result.attentionRequired).toBe(true);
  });

  it('surfaces future dates as upcoming without calling them overdue', () => {
    const result = evaluateRequirementTiming({ ...active, dueAt: '2026-12-25T00:00:00Z' }, { now });
    expect(result.state).toBe('upcoming');
    expect(result.attentionRequired).toBe(false);
    expect(result.nextRelevantAt).toBe('2026-12-25T00:00:00.000Z');
  });

  it('keeps active work in progress or waiting when no timed action is due', () => {
    expect(evaluateRequirementTiming({ ...active, progress: 'in_progress' }, { now }).state).toBe('in_progress');
    expect(evaluateRequirementTiming({ ...active, progress: 'waiting' }, { now }).state).toBe('waiting');
    expect(evaluateRequirementTiming(active, { now }).state).toBe('not_due');
  });

  it('flags invalid timing data for correction instead of silently ignoring it', () => {
    const result = evaluateRequirementTiming({ ...active, dueAt: 'not-a-date' }, { now });
    expect(result.state).toBe('timing_needs_review');
    expect(result.invalidTimingFields).toEqual(['dueAt']);
    expect(result.attentionRequired).toBe(true);
  });

  it('uses the nearest future milestone as the next reassessment point', () => {
    const result = evaluateRequirementTiming({
      ...active,
      expectedAt: '2026-12-28T00:00:00Z',
      dueAt: '2027-01-20T00:00:00Z',
      followUpAt: '2026-12-24T00:00:00Z',
    }, { now });
    expect(result.nextRelevantAt).toBe('2026-12-24T00:00:00.000Z');
  });
});


describe('persisted requirement timing adapter', () => {
  it('keeps database-default requirements quiet', () => {
    const result = evaluatePersistedRequirementTiming({
      applicability_state: 'unassessed',
      activation_state: 'not_triggered',
      progress_state: 'not_started',
    }, { now });
    expect(result.state).toBe('unassessed');
    expect(result.attentionRequired).toBe(false);
  });

  it('maps persisted timing fields and per-field provenance into the evaluator', () => {
    const result = evaluatePersistedRequirementTiming({
      applicability_state: 'applicable',
      activation_state: 'active',
      progress_state: 'waiting',
      expected_at: '2026-12-20T10:00:00+11:00',
      waiting_on: 'Prosecution',
      timing_sources: { expected_at: 'expected_response' },
    }, { now });
    expect(result.state).toBe('waiting');
    expect(result.attentionRequired).toBe(false);
    expect(result.waitingOn).toBe('Prosecution');
    expect(result.timingSources.expectedAt).toBe('expected_response');
  });

  it('treats persisted explicit due instants as overdue at the correct UTC instant', () => {
    const result = evaluatePersistedRequirementTiming({
      applicability_state: 'applicable',
      activation_state: 'active',
      progress_state: 'not_started',
      due_at: '2026-12-20T23:59:00Z',
      time_zone: 'Australia/Sydney',
      timing_sources: { due_at: 'court_order' },
    }, { now });
    expect(result.state).toBe('overdue');
    expect(result.timingSources.dueAt).toBe('court_order');
  });
});

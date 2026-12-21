/**
 * Deterministic timing evaluation for LegalOS requirements.
 *
 * Applicability, progress and timing are deliberately separate. An empty or
 * unrecorded field is not itself a temporal alert. Only an explicit due date,
 * follow-up date or review date can make an active requirement time-critical.
 */
export type RequirementApplicability = 'unassessed' | 'applicable' | 'not_applicable';
export type RequirementActivation = 'not_triggered' | 'active';
export type RequirementProgress = 'not_started' | 'in_progress' | 'waiting' | 'completed' | 'dismissed';
export type RequirementTimingSource =
  | 'court_order'
  | 'procedural_rule'
  | 'firm_workflow'
  | 'lawyer_set'
  | 'expected_response'
  | 'ai_estimate';

export type RequirementTimingField = 'expectedAt' | 'dueAt' | 'followUpAt' | 'reviewAt';
export type RequirementTimingSources = Partial<Record<RequirementTimingField, RequirementTimingSource>>;

export type RequirementTimingInput = {
  applicability: RequirementApplicability;
  activation: RequirementActivation;
  progress: RequirementProgress;
  expectedAt?: string | null;
  dueAt?: string | null;
  followUpAt?: string | null;
  reviewAt?: string | null;
  waitingOn?: string | null;
  timingSources?: RequirementTimingSources;
};

export type RequirementTimingState =
  | 'unassessed'
  | 'not_applicable'
  | 'not_triggered'
  | 'completed'
  | 'dismissed'
  | 'timing_needs_review'
  | 'overdue'
  | 'follow_up'
  | 'review_due'
  | 'upcoming'
  | 'in_progress'
  | 'waiting'
  | 'not_due';

export type RequirementTimingEvaluation = {
  state: RequirementTimingState;
  attentionRequired: boolean;
  nextRelevantAt: string | null;
  invalidTimingFields: RequirementTimingField[];
  waitingOn: string | null;
  timingSources: RequirementTimingSources;
};

const DATE_FIELDS: RequirementTimingField[] = ['expectedAt', 'dueAt', 'followUpAt', 'reviewAt'];
const DEFAULT_UPCOMING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function parseInstant(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * Evaluate when an applicable requirement should be surfaced.
 *
 * Important semantics:
 * - expectedAt is an expectation, not a deadline; passing it alone does not
 *   make an item overdue or create a follow-up alert.
 * - dueAt represents an actual recorded deadline/target and can become overdue.
 * - followUpAt is the explicit point at which a waiting item should be checked.
 * - reviewAt asks LegalOS to reassess an unresolved requirement.
 * - completed and dismissed requirements never remain in the attention queue.
 */
export function evaluateRequirementTiming(
  requirement: RequirementTimingInput,
  options: { now?: Date; upcomingWithinMs?: number } = {},
): RequirementTimingEvaluation {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) throw new Error('A valid evaluation time is required.');

  const empty = (
    state: RequirementTimingState,
    attentionRequired = false,
    nextRelevantAt: string | null = null,
    invalidTimingFields: RequirementTimingField[] = [],
  ): RequirementTimingEvaluation => ({
    state,
    attentionRequired,
    nextRelevantAt,
    invalidTimingFields,
    waitingOn: requirement.waitingOn ?? null,
    timingSources: requirement.timingSources ?? {},
  });

  if (requirement.applicability === 'unassessed') return empty('unassessed');
  if (requirement.applicability === 'not_applicable') return empty('not_applicable');
  if (requirement.progress === 'completed') return empty('completed');
  if (requirement.progress === 'dismissed') return empty('dismissed');
  if (requirement.activation === 'not_triggered') return empty('not_triggered');

  const parsed = new Map<RequirementTimingField, number | null>();
  const invalid: RequirementTimingField[] = [];
  for (const field of DATE_FIELDS) {
    const value = requirement[field];
    const instant = parseInstant(value);
    parsed.set(field, instant);
    if (instant !== null && !Number.isFinite(instant)) invalid.push(field);
  }
  if (invalid.length) return empty('timing_needs_review', true, null, invalid);

  const future = DATE_FIELDS
    .map(field => ({ field, value: parsed.get(field) ?? null }))
    .filter((item): item is { field: RequirementTimingField; value: number } => item.value !== null && item.value > nowMs)
    .sort((a, b) => a.value - b.value);
  const nextRelevantAt = future[0] ? new Date(future[0].value).toISOString() : null;

  const dueAt = parsed.get('dueAt') ?? null;
  const followUpAt = parsed.get('followUpAt') ?? null;
  const reviewAt = parsed.get('reviewAt') ?? null;
  const upcomingWithinMs = options.upcomingWithinMs ?? DEFAULT_UPCOMING_WINDOW_MS;
  if (!Number.isFinite(upcomingWithinMs) || upcomingWithinMs < 0) {
    throw new Error('The upcoming window must be a non-negative number of milliseconds.');
  }

  if (dueAt !== null && dueAt <= nowMs) return empty('overdue', true, nextRelevantAt);
  if (followUpAt !== null && followUpAt <= nowMs) return empty('follow_up', true, nextRelevantAt);
  if (reviewAt !== null && reviewAt <= nowMs) return empty('review_due', true, nextRelevantAt);

  const withinWindow = future.some(item => item.value <= nowMs + upcomingWithinMs);
  if (withinWindow) return empty('upcoming', false, nextRelevantAt);
  if (requirement.progress === 'in_progress') return empty('in_progress', false, nextRelevantAt);
  if (requirement.progress === 'waiting') return empty('waiting', false, nextRelevantAt);
  return empty('not_due', false, nextRelevantAt);
}


/** Database shape used by the persistent requirement tables. */
export type PersistedRequirementTimingInput = {
  applicability_state: RequirementApplicability;
  activation_state: RequirementActivation;
  progress_state: RequirementProgress;
  expected_at?: string | null;
  due_at?: string | null;
  follow_up_at?: string | null;
  review_at?: string | null;
  waiting_on?: string | null;
  time_zone?: string | null;
  timing_sources?: Partial<Record<'expected_at' | 'due_at' | 'follow_up_at' | 'review_at', RequirementTimingSource>> | null;
};

/** Adapt a persisted row to the pure evaluator without changing its semantics. */
export function evaluatePersistedRequirementTiming(
  requirement: PersistedRequirementTimingInput,
  options: { now?: Date; upcomingWithinMs?: number } = {},
): RequirementTimingEvaluation {
  const sources = requirement.timing_sources ?? {};
  return evaluateRequirementTiming({
    applicability: requirement.applicability_state,
    activation: requirement.activation_state,
    progress: requirement.progress_state,
    expectedAt: requirement.expected_at ?? null,
    dueAt: requirement.due_at ?? null,
    followUpAt: requirement.follow_up_at ?? null,
    reviewAt: requirement.review_at ?? null,
    waitingOn: requirement.waiting_on ?? null,
    timingSources: {
      ...(sources.expected_at ? { expectedAt: sources.expected_at } : {}),
      ...(sources.due_at ? { dueAt: sources.due_at } : {}),
      ...(sources.follow_up_at ? { followUpAt: sources.follow_up_at } : {}),
      ...(sources.review_at ? { reviewAt: sources.review_at } : {}),
    },
  }, options);
}

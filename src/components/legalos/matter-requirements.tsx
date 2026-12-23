import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarClock, CheckCircle2, CircleHelp, Clock3, Link2, Plus, RefreshCw, X, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useScheduleZone } from '@/components/legalos/schedule-zone';
import { deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { evaluatePersistedRequirementTiming, type PersistedRequirementTimingInput, type RequirementTimingSource } from '@/lib/legalos/temporal-awareness';
import {
  applyFirmRequirementTemplateVersion,
  createMatterRequirement,
  detachMatterRequirementSource,
  getFirmRequirementTemplates,
  getMatterRequirements,
  reviewMatterRequirementTemplateItem,
  linkMatterRequirementSource,
  updateMatterRequirement,
} from '@/lib/legalos/requirements.functions';
import { buildTemplateReconciliationQueue, normalizeRequirementTemplateAppearanceType } from '@/lib/legalos/requirements-utils';
import type { TemplateReconciliationApplication, TemplateReconciliationRequirement } from '@/lib/legalos/requirements-utils';
import type {
  CreateMatterRequirementInput,
  UpdateMatterRequirementInput,
  LinkMatterRequirementSourceInput,
  DetachMatterRequirementSourceInput,
} from '@/lib/legalos/requirements-utils';

type TaskOption = { id: string; title: string };
type DocumentOption = { id: string; name: string };
type EventOption = { id: string; title: string; kind?: string; starts_at?: string };
type CommunicationOption = { id: string; channel: string; subject: string | null };
type DisclosureOption = { id: string; title: string };
type EvidenceOption = { id: string; title: string };
type MemberOption = { user_id: string; full_name: string | null; email: string | null };
type FirmTemplate = { id: string; name: string; court: string | null; matter_type: string | null; appearance_type: string; procedural_stage: string | null; current_version: number | null };
type FirmTemplateVersion = { template_id: string; version: number; status: 'draft' | 'published'; items: Array<{ key: string; title: string }> };
type Requirement = PersistedRequirementTimingInput & {
  id: string;
  title: string;
  description: string | null;
  origin: string;
  template_key: string | null;
  template_id: string | null;
  template_version: number | null;
  template_reviewed_version: number | null;
  template_review_decision: string | null;
  applicability_state: string;
  waiting_on: string | null;
  assigned_to: string | null;
  resolution_note: string | null;
  matter_event_id: string | null;
  created_at: string;
  updated_at: string;
};
type RequirementSource = {
  id: string;
  requirement_id: string;
  source_type: string;
  source_record_id: string;
  source_label: string;
  detached_at: string | null;
};
type Props = {
  firmId: string;
  matterId: string;
  checkedAt: string;
  tasks: TaskOption[];
  documents: DocumentOption[];
  events: EventOption[];
  communications: CommunicationOption[];
  disclosures: DisclosureOption[];
  evidence: EvidenceOption[];
  members: MemberOption[];
  onNavigate: (tab: 'overview' | 'dates' | 'people' | 'disclosure' | 'evidence' | 'tasks' | 'documents' | 'activity') => void;
};

const statusLabels: Record<string, string> = {
  unassessed: 'Not assessed',
  not_applicable: 'Not applicable',
  not_triggered: 'Not yet active',
  timing_needs_review: 'Timing needs review',
  overdue: 'Overdue',
  follow_up: 'Follow-up due',
  review_due: 'Review due',
  upcoming: 'Upcoming',
  in_progress: 'In progress',
  waiting: 'Waiting',
  not_due: 'No timed action',
  completed: 'Completed',
  dismissed: 'Dismissed',
};
const statusOrder: Record<string, number> = {
  overdue: 0, follow_up: 1, review_due: 2, timing_needs_review: 3, upcoming: 4,
  in_progress: 5, waiting: 6, not_due: 7, not_triggered: 8, unassessed: 9,
  not_applicable: 10, completed: 11, dismissed: 12,
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MatterRequirementsPanel({ firmId, matterId, checkedAt, tasks, documents, events, communications, disclosures, evidence, members, onNavigate }: Props) {
  const zone = useScheduleZone();
  const queryClient = useQueryClient();
  const queryKey = ['matter-requirements', firmId, matterId];
  const load = useServerFn(getMatterRequirements);
  const create = useServerFn(createMatterRequirement);
  const update = useServerFn(updateMatterRequirement);
  const link = useServerFn(linkMatterRequirementSource);
  const detach = useServerFn(detachMatterRequirementSource);
  const loadTemplates = useServerFn(getFirmRequirementTemplates);
  const applyTemplate = useServerFn(applyFirmRequirementTemplateVersion);
  const reviewTemplateItem = useServerFn(reviewMatterRequirementTemplateItem);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueInput, setDueInput] = useState('');
  const [expectedInput, setExpectedInput] = useState('');
  const [reviewInput, setReviewInput] = useState('');
  const [timingEditId, setTimingEditId] = useState<string | null>(null);
  const [dismissOpenId, setDismissOpenId] = useState<string | null>(null);
  const [dismissNotes, setDismissNotes] = useState<Record<string, string>>({});
  const [timingDrafts, setTimingDrafts] = useState<Record<string, { expectedAt: string; dueAt: string; followUpAt: string; reviewAt: string }>>({});
  const [assignee, setAssignee] = useState('');
  const [eventId, setEventId] = useState('');
  const [selectedEventFilter, setSelectedEventFilter] = useState('all');
  const [sourceChoices, setSourceChoices] = useState<Record<string, string>>({});
  const [waitingChoices, setWaitingChoices] = useState<Record<string, { party: string; followUp: string }>>({});
  const [showTemplateApply, setShowTemplateApply] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [selectedTemplateEventId, setSelectedTemplateEventId] = useState('');
  const query = useQuery({
    queryKey,
    queryFn: () => load({ data: { firmId, matterId } }),
    enabled: !!firmId && !!matterId,
    staleTime: 15_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const templateQuery = useQuery({
    queryKey: ['firm', firmId, 'requirement-templates'],
    queryFn: () => loadTemplates({ data: { firmId } }),
    enabled: !!firmId,
    staleTime: 30_000,
  });
  const createMutation = useMutation({
    mutationFn: (data: CreateMatterRequirementInput) => create({ data }),
    onSuccess: async () => { await refresh(); toast.success('Requirement added.'); },
    onError: error => toast.error(errorText(error)),
  });
  const updateMutation = useMutation({
    mutationFn: (data: UpdateMatterRequirementInput) => update({ data }),
    onSuccess: refresh,
    onError: error => toast.error(errorText(error)),
  });
  const linkMutation = useMutation({
    mutationFn: (data: LinkMatterRequirementSourceInput) => link({ data }),
    onSuccess: async () => { await refresh(); toast.success('Source linked.'); },
    onError: error => toast.error(errorText(error)),
  });
  const detachMutation = useMutation({
    mutationFn: (data: DetachMatterRequirementSourceInput) => detach({ data }),
    onSuccess: async () => { await refresh(); toast.success('Source link detached.'); },
    onError: error => toast.error(errorText(error)),
  });
  const applyTemplateMutation = useMutation({
    mutationFn: (data: { firmId: string; matterId: string; matterEventId: string; templateId: string; version: number }) => applyTemplate({ data }),
    onSuccess: async result => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'awareness'] });
      toast.success(`Added ${result.inserted_count} new requirement${result.inserted_count === 1 ? '' : 's'}. Existing items were preserved.`);
    },
    onError: error => toast.error(errorText(error)),
  });
  const reviewTemplateMutation = useMutation({
    mutationFn: (data: { firmId: string; matterId: string; requirementId: string; version: number; decision: 'kept_current' | 'updated_to_template' | 'retained_removed' | 'marked_not_applicable' }) => reviewTemplateItem({ data }),
    onSuccess: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'awareness'] });
      toast.success('Template decision recorded in requirement history.');
    },
    onError: error => toast.error(errorText(error)),
  });

  const requirements = useMemo(() => query.data?.requirements ?? [], [query.data?.requirements]) as Requirement[];
  const applications = useMemo(() => query.data?.applications ?? [], [query.data?.applications]) as TemplateReconciliationApplication[];
  const reconciliationQueue = useMemo(
    () => buildTemplateReconciliationQueue(
      requirements as TemplateReconciliationRequirement[],
      applications,
    ),
    [requirements, applications],
  );
  const firmTemplates = (templateQuery.data?.templates ?? []) as FirmTemplate[];
  const templateVersions = (templateQuery.data?.versions ?? []) as FirmTemplateVersion[];
  const publishedTemplates = firmTemplates.filter(template => template.current_version !== null
    && templateVersions.some(version => version.template_id === template.id && version.version === template.current_version && version.status === 'published'));
  const selectedTemplateEvent = events.find(event => event.id === selectedTemplateEventId);
  const compatibleTemplates = selectedTemplateEvent
    ? publishedTemplates.filter(template => normalizeRequirementTemplateAppearanceType(template.appearance_type) === selectedTemplateEvent.kind)
    : publishedTemplates;
  const selectedTemplate = compatibleTemplates.find(template => template.id === selectedTemplateId);
  const sources = (query.data?.sources ?? []) as RequirementSource[];
  const history = (query.data?.history ?? []) as { id: string; requirement_id: string; event_type: string; created_at: string; actor_id: string | null; after_state: Record<string, unknown> }[];
  const evaluated = useMemo(() => requirements.map(requirement => ({
    requirement,
    timing: evaluatePersistedRequirementTiming(requirement, { now: new Date(checkedAt) }),
  })).sort((a, b) => (statusOrder[a.timing.state] ?? 99) - (statusOrder[b.timing.state] ?? 99)), [requirements, checkedAt]);
  const visibleEvaluated = selectedEventFilter === 'all'
    ? evaluated
    : selectedEventFilter === 'unlinked'
      ? evaluated.filter(item => !item.requirement.matter_event_id)
      : evaluated.filter(item => item.requirement.matter_event_id === selectedEventFilter);
  const attentionCount = visibleEvaluated.filter(item => item.timing.attentionRequired).length;
  const waitingCount = visibleEvaluated.filter(item => item.timing.state === 'waiting').length;
  const unassessedCount = visibleEvaluated.filter(item => item.timing.state === 'unassessed').length;
  const sourceOptions = [
    ...tasks.map(item => ({ value: `task:${item.id}`, label: `Task · ${item.title}` })),
    ...documents.map(item => ({ value: `document:${item.id}`, label: `Document · ${item.name}` })),
    ...events.map(item => ({ value: `matter_event:${item.id}`, label: `Court event · ${item.title}` })),
    ...communications.map(item => ({ value: `communication:${item.id}`, label: `${item.channel.replaceAll('_', ' ')} · ${item.subject || 'Correspondence'}`.slice(0, 200) })),
    ...disclosures.map(item => ({ value: `disclosure_item:${item.id}`, label: `Disclosure · ${item.title}` })),
    ...evidence.map(item => ({ value: `evidence_item:${item.id}`, label: `Evidence · ${item.title}` })),
  ];

  const submitNew = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const dueAt = dueInput ? deadlineInstant(dueInput, zone) : null;
      const expectedAt = expectedInput ? deadlineInstant(expectedInput, zone) : null;
      const reviewAt = reviewInput ? deadlineInstant(reviewInput, zone) : null;
      const timingSources: Partial<Record<'expected_at' | 'due_at' | 'follow_up_at' | 'review_at', RequirementTimingSource>> = {};
      if (dueAt) timingSources.due_at = 'lawyer_set';
      if (expectedAt) timingSources.expected_at = 'expected_response';
      if (reviewAt) timingSources.review_at = 'lawyer_set';
      await createMutation.mutateAsync({
        firmId, matterId, title, description: description || null, origin: 'lawyer',
        applicabilityState: 'applicable', activationState: 'active', progressState: 'not_started',
        dueAt, expectedAt, reviewAt, timingSources, timeZone: zone, assignedTo: assignee || null, matterEventId: eventId || null,
      });
      setTitle(''); setDescription(''); setDueInput(''); setExpectedInput(''); setReviewInput(''); setAssignee(''); setEventId(''); setAdding(false);
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const updateRequirement = (id: string, patch: Record<string, unknown>) => {
    updateMutation.mutate({ firmId, matterId, id, ...patch } as UpdateMatterRequirementInput);
  };

  const saveWaiting = async (requirement: Requirement) => {
    const choice = waitingChoices[requirement.id] ?? { party: requirement.waiting_on ?? '', followUp: '' };
    try {
      const followUpAt = choice.followUp ? deadlineInstant(choice.followUp, zone) : null;
      const timingSources: Partial<Record<'expected_at' | 'due_at' | 'follow_up_at' | 'review_at', RequirementTimingSource>> = { ...(requirement.timing_sources ?? {}) };
      if (followUpAt) timingSources.follow_up_at = 'lawyer_set';
      else delete timingSources.follow_up_at;
      await updateMutation.mutateAsync({
        firmId, matterId, id: requirement.id,
        waitingOn: choice.party || null, followUpAt, timingSources, timeZone: zone,
      });
      toast.success('Waiting details updated.');
    } catch {
      // The mutation's onError handler presents the server validation message.
    }
  };

  const beginTimingEdit = (requirement: Requirement, itemZone: string) => {
    setTimingEditId(requirement.id);
    setTimingDrafts(current => ({
      ...current,
      [requirement.id]: {
        expectedAt: wallInput(requirement.expected_at ?? null, itemZone),
        dueAt: wallInput(requirement.due_at ?? null, itemZone),
        followUpAt: wallInput(requirement.follow_up_at ?? null, itemZone),
        reviewAt: wallInput(requirement.review_at ?? null, itemZone),
      },
    }));
  };

  const saveTimingEdit = async (requirement: Requirement, itemZone: string) => {
    const draft = timingDrafts[requirement.id];
    if (!draft) return;
    try {
      const expectedAt = draft.expectedAt ? deadlineInstant(draft.expectedAt, itemZone) : null;
      const dueAt = draft.dueAt ? deadlineInstant(draft.dueAt, itemZone) : null;
      const followUpAt = draft.followUpAt ? deadlineInstant(draft.followUpAt, itemZone) : null;
      const reviewAt = draft.reviewAt ? deadlineInstant(draft.reviewAt, itemZone) : null;
      const timingSources: Partial<Record<'expected_at' | 'due_at' | 'follow_up_at' | 'review_at', RequirementTimingSource>> = { ...(requirement.timing_sources ?? {}) };
      if (expectedAt) timingSources.expected_at = 'expected_response'; else delete timingSources.expected_at;
      if (dueAt) timingSources.due_at = 'lawyer_set'; else delete timingSources.due_at;
      if (followUpAt) timingSources.follow_up_at = 'lawyer_set'; else delete timingSources.follow_up_at;
      if (reviewAt) timingSources.review_at = 'lawyer_set'; else delete timingSources.review_at;
      await updateMutation.mutateAsync({
        firmId, matterId, id: requirement.id,
        expectedAt, dueAt, followUpAt, reviewAt, timingSources, timeZone: itemZone,
      });
      setTimingEditId(null);
    } catch {
      // The mutation's onError handler presents the server validation message.
    }
  };

  const confirmDismiss = async (requirement: Requirement) => {
    const resolutionNote = dismissNotes[requirement.id]?.trim();
    if (!resolutionNote) return;
    try {
      await updateMutation.mutateAsync({
        firmId, matterId, id: requirement.id,
        progressState: 'dismissed',
        resolutionNote,
      });
      setDismissOpenId(null);
    } catch {
      // The mutation's onError handler presents the server validation message.
    }
  };

  const addSource = async (requirementId: string) => {
    const selected = sourceChoices[requirementId];
    if (!selected) return;
    const [sourceType, sourceRecordId] = selected.split(':');
    const option = sourceOptions.find(item => item.value === selected);
    if (!option || !sourceType || !sourceRecordId) return;
    try {
      await linkMutation.mutateAsync({
        firmId, matterId, requirementId,
        sourceType: sourceType as 'task' | 'document' | 'matter_event' | 'communication' | 'disclosure_item' | 'evidence_item',
        sourceRecordId,
        sourceLabel: option.label,
      });
      setSourceChoices(current => ({ ...current, [requirementId]: '' }));
    } catch {
      // The mutation's onError handler presents the server validation message.
    }
  };

  const openSource = (sourceType: string) => {
    if (sourceType === 'task') onNavigate('tasks');
    else if (sourceType === 'document') onNavigate('documents');
    else if (sourceType === 'matter_event') onNavigate('dates');
    else if (sourceType === 'communication') onNavigate('activity');
    else if (sourceType === 'disclosure_item') onNavigate('disclosure');
    else if (sourceType === 'evidence_item') onNavigate('evidence');
    else onNavigate('overview');
  };

  return <section className="matter-invoice-card mt-4" aria-labelledby="matter-requirements-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 id="matter-requirements-heading" className="font-semibold flex items-center gap-2"><CalendarClock size={16}/> Tracked requirements</h3>
        <p className="muted-copy mt-1 text-sm">Matter-specific actions and information, with timing and source history. Unassessed items are not treated as missing.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={query.isFetching}><RefreshCw size={14}/> Refresh</Button>
        <Button size="sm" onClick={() => setAdding(value => !value)}><Plus size={14}/> Add requirement</Button>
      </div>
    </div>

    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="muted-copy text-xs">Firm workflows can be applied to a specific court appearance when relevant.</p>
      <Button size="sm" variant="outline" onClick={() => setShowTemplateApply(value => !value)}><ClipboardList size={14}/> {showTemplateApply ? 'Close templates' : 'Apply firm template'}</Button>
    </div>
    {showTemplateApply && <div className="mt-3 rounded-md border p-3 space-y-3">
      <div><h4 className="text-sm font-medium">Apply a preparation template</h4><p className="muted-copy mt-1 text-xs">Choose a published firm workflow and the appearance it relates to. New items begin unassessed and inactive; this does not mark anything as missing or legally required.</p></div>
      {templateQuery.isLoading && <p className="muted-copy text-sm">Loading published templates…</p>}
      {templateQuery.error && <p className="text-sm text-destructive" role="alert">Templates could not be loaded: {errorText(templateQuery.error)}</p>}
      {!templateQuery.isLoading && !templateQuery.error && publishedTemplates.length === 0 && <p className="muted-copy text-sm">No published firm templates are available. An owner can create them in Settings → Workflows & automation.</p>}
      {publishedTemplates.length > 0 && <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs muted-copy">Firm template
          <select className="select-field mt-1 w-full" value={selectedTemplateId} onChange={event => setSelectedTemplateId(event.target.value)}>
            <option value="">Choose a template…</option>
            {compatibleTemplates.map(template => <option key={template.id} value={template.id}>{template.name} · {template.court || template.appearance_type} · v{template.current_version}</option>)}
          </select>
        </label>
        <label className="text-xs muted-copy">Court appearance
          <select className="select-field mt-1 w-full" value={selectedTemplateEventId} onChange={event => { setSelectedTemplateEventId(event.target.value); setSelectedTemplateId(''); }}>
            <option value="">Choose an appearance…</option>
            {events.map(item => <option key={item.id} value={item.id}>{item.title}{item.starts_at ? ' · '+new Date(item.starts_at).toLocaleDateString('en-AU', { timeZone: zone }) : ''}</option>)}
          </select>
        </label>
      </div>}
      {publishedTemplates.length > 0 && events.length === 0 && <p className="muted-copy text-xs">Add a court appearance in Matter dates before applying an appearance-specific template.</p>}
      {selectedTemplateEventId && compatibleTemplates.length === 0 && <p className="muted-copy text-xs">No published workflow matches this appearance type. Ask a firm owner to create a matching template, or select a different appearance.</p>}
      {selectedTemplate && <p className="muted-copy text-xs">Template scope: {[selectedTemplate.court, selectedTemplate.matter_type, selectedTemplate.appearance_type, selectedTemplate.procedural_stage].filter(Boolean).join(' · ')}. Check that this scope fits the selected appearance; LegalOS does not assume the template applies automatically.</p>}
      <div className="flex justify-end"><Button size="sm" disabled={!selectedTemplate || !selectedTemplateEventId || applyTemplateMutation.isPending} onClick={() => selectedTemplate && applyTemplateMutation.mutate({ firmId, matterId, matterEventId: selectedTemplateEventId, templateId: selectedTemplate.id, version: selectedTemplate.current_version! })}>{applyTemplateMutation.isPending ? 'Applying…' : 'Apply template'}</Button></div>
    </div>}
    {reconciliationQueue.length > 0 && <div className="mt-3 rounded-md border border-amber-500/30 bg-muted/30 p-3">
      <h4 className="text-sm font-medium">Template changes awaiting your decision</h4>
      <p className="muted-copy mt-1 text-xs">These items remain attached to this matter. Review each change and record whether to keep the current wording, adopt the template wording, retain a removed item or mark it not applicable. Decisions are saved to requirement history.</p>
      {reconciliationQueue.filter(item => item.kind === 'changed').map(item => <div key={item.requirementId} className="mt-3 rounded border p-2">
        <p className="text-xs"><strong>Changed:</strong> {item.previousTitle} → {item.proposedTitle}</p>
        {item.proposedDescription && <p className="muted-copy mt-1 text-xs">{item.proposedDescription}</p>}
        <p className="muted-copy mt-1 text-xs">Progress, timing and assignment are preserved either way.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={reviewTemplateMutation.isPending} onClick={() => reviewTemplateMutation.mutate({ firmId, matterId, requirementId: item.requirementId, version: item.templateVersion, decision: 'kept_current' })}>Keep current</Button>
          <Button size="sm" disabled={reviewTemplateMutation.isPending} onClick={() => reviewTemplateMutation.mutate({ firmId, matterId, requirementId: item.requirementId, version: item.templateVersion, decision: 'updated_to_template' })}>Update to template</Button>
        </div>
      </div>)}
      {reconciliationQueue.filter(item => item.kind === 'removed').map(item => <div key={item.requirementId} className="mt-3 rounded border p-2">
        <p className="text-xs"><strong>Removed from template:</strong> {item.title}</p>
        <p className="muted-copy mt-1 text-xs">The requirement remains on this matter until a lawyer decides otherwise.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={reviewTemplateMutation.isPending} onClick={() => reviewTemplateMutation.mutate({ firmId, matterId, requirementId: item.requirementId, version: item.templateVersion, decision: 'retained_removed' })}>Keep on matter</Button>
          <Button size="sm" variant="outline" disabled={reviewTemplateMutation.isPending} onClick={() => reviewTemplateMutation.mutate({ firmId, matterId, requirementId: item.requirementId, version: item.templateVersion, decision: 'marked_not_applicable' })}>Mark not applicable</Button>
        </div>
      </div>)}
    </div>}
    <div className="grid grid-cols-3 gap-2 mt-4">
      <div className="rounded-md border p-2"><div className="muted-copy text-xs">Needs attention</div><strong className="text-lg tabular-nums">{attentionCount}</strong></div>
      <div className="rounded-md border p-2"><div className="muted-copy text-xs">Waiting</div><strong className="text-lg tabular-nums">{waitingCount}</strong></div>
      <div className="rounded-md border p-2"><div className="muted-copy text-xs">Not assessed</div><strong className="text-lg tabular-nums">{unassessedCount}</strong></div>
    </div>

    {adding && <form className="mt-4 rounded-md border p-3 space-y-3" onSubmit={submitNew}>
      <div><label className="field-label" htmlFor="requirement-title">What needs to be done or confirmed?</label><input id="requirement-title" className="field mt-1 w-full" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required placeholder="e.g. Confirm client instructions"/></div>
      <div><label className="field-label" htmlFor="requirement-description">Context (optional)</label><textarea id="requirement-description" className="field mt-1 w-full min-h-16" value={description} onChange={event => setDescription(event.target.value)} maxLength={2000} placeholder="Why is this relevant? What are we waiting for?"/></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><label className="field-label" htmlFor="requirement-expected">Expected response (optional)</label><input id="requirement-expected" type="datetime-local" className="field mt-1 w-full" value={expectedInput} onChange={event => setExpectedInput(event.target.value)}/><p className="muted-copy text-xs mt-1">An expectation is not an overdue deadline.</p></div>
        <div><label className="field-label" htmlFor="requirement-due">Actual due date/time (optional)</label><input id="requirement-due" type="datetime-local" className="field mt-1 w-full" value={dueInput} onChange={event => setDueInput(event.target.value)}/></div>
        <div><label className="field-label" htmlFor="requirement-review">Review again (optional)</label><input id="requirement-review" type="datetime-local" className="field mt-1 w-full" value={reviewInput} onChange={event => setReviewInput(event.target.value)}/></div>
      </div>
      <div><label className="field-label" htmlFor="requirement-assignee">Responsible person</label><select id="requirement-assignee" className="select-field mt-1 w-full" value={assignee} onChange={event => setAssignee(event.target.value)}><option value="">Unassigned</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}</select></div>
      {events.length > 0 && <div><label className="field-label" htmlFor="requirement-court-event">Court appearance (optional)</label><select id="requirement-court-event" className="select-field mt-1 w-full" value={eventId} onChange={event => setEventId(event.target.value)}><option value="">Not linked to a court appearance</option>{events.map(item => <option key={item.id} value={item.id}>{item.title}{item.starts_at ? ` · ${new Date(item.starts_at).toLocaleDateString('en-AU', { timeZone: zone })}` : ''}</option>)}</select></div>}
      <p className="muted-copy text-xs">This manually added requirement is marked applicable and active because you are explicitly creating it. LegalOS does not generate missing-information alerts for unrecorded fields.</p>
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" size="sm" disabled={createMutation.isPending || !title.trim()}>{createMutation.isPending ? 'Adding…' : 'Add requirement'}</Button></div>
    </form>}

    {query.isLoading && <p className="muted-copy py-5 text-sm">Loading tracked requirements…</p>}
    {query.error && <div role="alert" className="mt-3 rounded-md border border-destructive/30 p-3 text-sm">Requirements could not be loaded: {errorText(query.error)} <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Try again</Button></div>}
    {!query.isLoading && !query.error && evaluated.length === 0 && <div className="empty-state compact mt-3"><CircleHelp className="mx-auto"/><h3>No tracked requirements yet</h3><p>LegalOS is not assuming anything is missing. Add a requirement when it becomes relevant to this matter.</p></div>}
    {events.length > 0 && evaluated.length > 0 && <div className="mt-3 max-w-sm"><label className="field-label" htmlFor="requirement-event-filter">Filter by court appearance</label><select id="requirement-event-filter" className="select-field mt-1 w-full" value={selectedEventFilter} onChange={event => setSelectedEventFilter(event.target.value)}><option value="all">All requirements</option><option value="unlinked">Not linked to an appearance</option>{events.map(item => <option key={item.id} value={item.id}>{item.title}{item.starts_at ? ` · ${new Date(item.starts_at).toLocaleDateString('en-AU', { timeZone: zone })}` : ''}</option>)}</select></div>}
    {!query.isLoading && !query.error && evaluated.length > 0 && visibleEvaluated.length === 0 && <p className="muted-copy py-4 text-sm">No requirements are linked to this court appearance yet.</p>}

    <div className="mt-3 space-y-3">
      {visibleEvaluated.map(({ requirement, timing }) => {
        const activeSources = sources.filter(source => source.requirement_id === requirement.id && !source.detached_at);
        const zoneForItem = requirement.time_zone || zone;
        const displayTime = (value: string | null | undefined) => value ? new Date(value).toLocaleString('en-AU', { timeZone: zoneForItem, dateStyle: 'medium', timeStyle: 'short' }) : null;
        const assigned = members.find(member => member.user_id === requirement.assigned_to);
        const linkedEvent = events.find(item => item.id === requirement.matter_event_id);
        const isResolved = requirement.progress_state === 'completed' || requirement.progress_state === 'dismissed';
        const isPending = updateMutation.isPending || linkMutation.isPending || detachMutation.isPending;
        return <article key={requirement.id} className="rounded-md border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-medium">{requirement.title}</h4>
              {requirement.description && <p className="muted-copy text-sm mt-1 whitespace-pre-wrap">{requirement.description}</p>}
              {linkedEvent && <p className="muted-copy text-xs mt-1">Court appearance: {linkedEvent.title}{linkedEvent.starts_at ? ` · ${new Date(linkedEvent.starts_at).toLocaleString('en-AU', { timeZone: zoneForItem, dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>}
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                <span className={`rounded-full border px-2 py-1 ${timing.attentionRequired ? 'border-destructive/40 text-destructive' : 'border-current/15'}`}>{statusLabels[timing.state] ?? timing.state}</span>
                <span className="muted-copy">{requirement.origin.replaceAll('_', ' ')}</span>
                {assigned && <span className="muted-copy">· {assigned.full_name || assigned.email}</span>}
              </div>
            </div>
            {isResolved && <div className="flex items-center gap-2"><span className="muted-copy text-xs">{requirement.progress_state === 'completed' ? 'Resolved' : 'Dismissed'}</span><Button size="sm" variant="outline" disabled={isPending} onClick={() => updateRequirement(requirement.id, { progressState: 'in_progress', resolutionNote: null })}>Reopen</Button></div>}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs muted-copy">
            {requirement.expected_at && <span>Expected: {displayTime(requirement.expected_at)}</span>}
            {requirement.due_at && <span>Due: {displayTime(requirement.due_at)}</span>}
            {requirement.follow_up_at && <span>Follow-up: {displayTime(requirement.follow_up_at)}</span>}
            {requirement.review_at && <span>Review: {displayTime(requirement.review_at)}</span>}
            {requirement.waiting_on && <span>Waiting on: {requirement.waiting_on}</span>}
          </div>
          {!isResolved && <div className="flex flex-wrap gap-2 mt-3">
            <Button size="sm" variant="ghost" disabled={isPending} onClick={() => timingEditId === requirement.id ? setTimingEditId(null) : beginTimingEdit(requirement, zoneForItem)}>Adjust timing</Button>
            {requirement.applicability_state === 'unassessed' && <Button size="sm" variant="outline" disabled={isPending} onClick={() => updateRequirement(requirement.id, { applicabilityState: 'applicable', activationState: 'active' })}>Mark applicable</Button>}
            {requirement.applicability_state !== 'not_applicable' && <Button size="sm" variant="ghost" disabled={isPending} onClick={() => updateRequirement(requirement.id, { applicabilityState: 'not_applicable', activationState: 'not_triggered', progressState: 'not_started', waitingOn: null, followUpAt: null })}>Not applicable</Button>}
            {requirement.applicability_state === 'not_applicable' && <Button size="sm" variant="outline" disabled={isPending} onClick={() => updateRequirement(requirement.id, { applicabilityState: 'applicable', activationState: 'active' })}>Reassess applicability</Button>}
            {requirement.applicability_state === 'applicable' && requirement.activation_state === 'not_triggered' && <Button size="sm" variant="outline" disabled={isPending} onClick={() => void updateRequirement(requirement.id, { activationState: 'active' })}>Activate</Button>}
            {requirement.activation_state === 'active' && requirement.progress_state === 'not_started' && <Button size="sm" variant="outline" disabled={isPending} onClick={() => void updateRequirement(requirement.id, { progressState: 'in_progress' })}>Start</Button>}
            {requirement.activation_state === 'active' && requirement.progress_state !== 'waiting' && <Button size="sm" variant="outline" disabled={isPending} onClick={() => void updateRequirement(requirement.id, { progressState: 'waiting' })}>Waiting</Button>}
            {requirement.activation_state === 'active' && <Button size="sm" disabled={isPending} onClick={() => updateRequirement(requirement.id, { progressState: 'completed' })}><CheckCircle2 size={14}/> Complete</Button>}
            <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setDismissOpenId(current => current === requirement.id ? null : requirement.id)}>Dismiss</Button>
          </div>}
          {!isResolved && dismissOpenId === requirement.id && <div className="mt-3 rounded-md border border-amber-500/30 bg-muted/30 p-3 space-y-2">
            <label className="text-sm font-medium" htmlFor={`dismiss-reason-${requirement.id}`}>Why is this requirement being dismissed?</label>
            <textarea id={`dismiss-reason-${requirement.id}`} className="field w-full min-h-16" maxLength={4000} value={dismissNotes[requirement.id] ?? ''} onChange={event => setDismissNotes(current => ({ ...current, [requirement.id]: event.target.value }))} placeholder="Record why this no longer needs to be pursued…" />
            <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setDismissOpenId(null)}>Cancel</Button><Button size="sm" variant="outline" disabled={isPending || !(dismissNotes[requirement.id] ?? '').trim()} onClick={() => void confirmDismiss(requirement)}>Confirm dismissal</Button></div>
          </div>}
          {!isResolved && timingEditId === requirement.id && <div className="mt-3 rounded-md bg-muted/30 p-3 space-y-2">
            <div className="text-sm font-medium">Timing and reassessment</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-xs muted-copy">Expected response<input type="datetime-local" className="field mt-1 w-full" value={timingDrafts[requirement.id]?.expectedAt ?? ''} onChange={event => setTimingDrafts(current => ({ ...current, [requirement.id]: { ...(current[requirement.id] ?? { expectedAt: '', dueAt: '', followUpAt: '', reviewAt: '' }), expectedAt: event.target.value } }))}/></label>
              <label className="text-xs muted-copy">Actual due date/time<input type="datetime-local" className="field mt-1 w-full" value={timingDrafts[requirement.id]?.dueAt ?? ''} onChange={event => setTimingDrafts(current => ({ ...current, [requirement.id]: { ...(current[requirement.id] ?? { expectedAt: '', dueAt: '', followUpAt: '', reviewAt: '' }), dueAt: event.target.value } }))}/></label>
              <label className="text-xs muted-copy">Follow-up date/time<input type="datetime-local" className="field mt-1 w-full" value={timingDrafts[requirement.id]?.followUpAt ?? ''} onChange={event => setTimingDrafts(current => ({ ...current, [requirement.id]: { ...(current[requirement.id] ?? { expectedAt: '', dueAt: '', followUpAt: '', reviewAt: '' }), followUpAt: event.target.value } }))}/></label>
              <label className="text-xs muted-copy">Review date/time<input type="datetime-local" className="field mt-1 w-full" value={timingDrafts[requirement.id]?.reviewAt ?? ''} onChange={event => setTimingDrafts(current => ({ ...current, [requirement.id]: { ...(current[requirement.id] ?? { expectedAt: '', dueAt: '', followUpAt: '', reviewAt: '' }), reviewAt: event.target.value } }))}/></label>
            </div>
            <p className="muted-copy text-xs">Times are interpreted in {zoneForItem}. Clearing a field removes that timing trigger.</p>
            <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setTimingEditId(null)}>Cancel</Button><Button size="sm" disabled={isPending} onClick={() => void saveTimingEdit(requirement, zoneForItem)}>Save timing</Button></div>
          </div>}
          {!isResolved && requirement.progress_state === 'waiting' && <div className="mt-3 rounded-md bg-muted/30 p-3 space-y-2">
            <div className="text-sm font-medium flex items-center gap-2"><Clock3 size={14}/> Waiting and follow-up</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input className="field" aria-label={`Who are we waiting on for ${requirement.title}`} placeholder="Waiting on (e.g. prosecution)" value={waitingChoices[requirement.id]?.party ?? requirement.waiting_on ?? ''} onChange={event => setWaitingChoices(current => ({ ...current, [requirement.id]: { party: event.target.value, followUp: current[requirement.id]?.followUp ?? '' } }))}/>
              <input className="field" aria-label={`Follow-up time for ${requirement.title}`} type="datetime-local" value={waitingChoices[requirement.id]?.followUp ?? ''} onChange={event => setWaitingChoices(current => ({ ...current, [requirement.id]: { party: current[requirement.id]?.party ?? requirement.waiting_on ?? '', followUp: event.target.value } }))}/>
            </div>
            <Button size="sm" variant="outline" disabled={isPending} onClick={() => void saveWaiting(requirement)}>Save waiting details</Button>
          </div>}
          <div className="mt-3 border-t pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium flex items-center gap-2"><Link2 size={13}/> Sources ({activeSources.length})</span>
              {activeSources.map(source => <span key={source.id} className="inline-flex items-center gap-1 text-xs"><Button size="sm" variant="ghost" className="h-auto px-1 py-0 text-xs" onClick={() => openSource(source.source_type)}>{source.source_label}</Button><button type="button" className="muted-copy" aria-label={`Detach ${source.source_label}`} disabled={isPending} onClick={() => detachMutation.mutate({ firmId, matterId, sourceLinkId: source.id })}><X size={12}/></button></span>)}
            </div>
            {sourceOptions.length > 0 && <div className="flex flex-wrap items-center gap-2 mt-2">
              <select className="select-field min-w-0 flex-1" aria-label={`Select a source for ${requirement.title}`} value={sourceChoices[requirement.id] ?? ''} onChange={event => setSourceChoices(current => ({ ...current, [requirement.id]: event.target.value }))}>
                <option value="">Link an existing task, document or court event…</option>
                {sourceOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <Button size="sm" variant="outline" disabled={!sourceChoices[requirement.id] || isPending} onClick={() => void addSource(requirement.id)}>Link source</Button>
            </div>}
          </div>
          <details className="mt-3 border-t pt-2">
            <summary className="cursor-pointer text-xs muted-copy">History ({history.filter(item => item.requirement_id === requirement.id).length})</summary>
            <ol className="mt-2 space-y-1">
              {history.filter(item => item.requirement_id === requirement.id).map(item => <li key={item.id} className="text-xs muted-copy">
                {new Date(item.created_at).toLocaleString('en-AU', { timeZone: zoneForItem, dateStyle: 'medium', timeStyle: 'short' })} · {item.event_type.replaceAll('_', ' ')}
                {typeof item.after_state['source_label'] === 'string' ? ` · ${item.after_state['source_label']}` : ''}{typeof item.after_state['resolution_note'] === 'string' ? ` · ${item.after_state['resolution_note']}` : ''}{typeof item.after_state['template_review_decision'] === 'string' ? ` · Template decision: ${item.after_state['template_review_decision'].replaceAll('_', ' ')}` : ''}{typeof item.after_state['template_reviewed_version'] === 'number' ? ` · Version ${item.after_state['template_reviewed_version']}` : ''}
              </li>)}
            </ol>
          </details>
        </article>;
      })}
    </div>
    <p className="muted-copy mt-3 text-xs">Checked against {new Date(checkedAt).toLocaleString('en-AU', { timeZone: zone })} · {zone}. Timing is workflow tracking, not a legal readiness assessment.</p>
  </section>;
}

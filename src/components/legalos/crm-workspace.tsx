import { useScheduleZone } from './schedule-zone';
import { deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { refreshTaskViews } from '@/lib/legalos/task-refresh';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Plus, Search, Users, Inbox, Pencil, X, Eye, ListTodo, Phone, Download, History, UserCheck, ArrowUp, ArrowDown, Trash2, Settings2, LayoutGrid, List } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal, PageHeading, Status } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useGlobalSearchRequest } from '@/components/legalos/global-search-context';
import { CrmStageAutomation, CrmStageHistory } from './crm-stage-automation';
import { CrmInsights } from '@/components/legalos/crm-insights';
import { createCrmSavedView, deleteCrmSavedView, getCrmSavedViews } from '@/lib/legalos/crm-intake.functions';
import { crmSavedViewFilters, type CrmSavedViewFilters } from '@/lib/legalos/crm-intake-model';
import { ClientDuplicateReview } from './client-contacts';
import { ClientProfile } from '@/components/legalos/client-profile';
import { ConflictCheck } from '@/components/legalos/conflict-check';
import {
  createCrmClient,
  createCrmEnquiry,
  getAccessibleEnquiry,
  getCrmClientRegister,
  getCrmEnquiryRegister,
  getCrmPipelineQuickCounts,
  getMatterCreationClients,
  updateCrmClient,
  updateCrmEnquiry,
  assignCrmEnquiry,
  markCrmEnquiryContacted,
  getEnquiryAuditHistory,
  getCrmEnquiryNotes,
  getCrmEnquiryFollowUps,
  setClientFollowUpCompleted,
  addCrmEnquiryNote,
  getCrmAssignees,
  findContactMatches,
  convertEnquiryToClient,
  getCrmPipelines,
  moveEnquiryToPipelineStage,
  saveCrmPipeline,
} from '@/lib/legalos/crm.functions';
import { createFirmTask } from '@/lib/legalos/firm.functions';
import { buildCrmCsv, canManuallySetEnquiryStatus, findPossibleDuplicateClients, findPossibleDuplicateContacts, getEnquiryAge, getCrmFollowUpLabel, type CrmRegisterView } from '@/lib/legalos/crm-utils';

type ClientRecord = {
  id: string; name: string; email: string | null; phone: string | null;
  client_type: string; status: string; created_at: string;
};
type EnquiryRecord = {
  id: string; client_id: string | null; name: string; email: string | null; phone: string | null;
  practice_area: string | null; message: string | null; status: string; created_at: string; updated_at: string;
  lead_source: string; referral_details: string | null; urgency: string;
  conflict_check_status: string; consultation_at: string | null;
  pipeline_id: string; pipeline_stage_id: string; assigned_to: string | null;
  stage_entered_at?: string | null; closed_reason?: string | null; hold_reason?: string | null; review_at?: string | null;
  preferred_contact?: string; jurisdiction?: string | null; key_date?: string | null; qualification_status?: string; qualification_notes?: string | null;
  next_follow_up?: { id: string; due_at: string | null }[];
};
type Tab = 'clients' | 'enquiries' | 'conflicts' | 'pipelines' | 'insights';

const dateLabel = (value: string) => new Date(value).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const pipelineStageDotClass = (colour: string) => ({
  slate: 'bg-slate-400', blue: 'bg-blue-500', violet: 'bg-violet-500',
  amber: 'bg-amber-500', green: 'bg-green-500', red: 'bg-red-500',
}[colour] ?? 'bg-slate-400');
const enquiryAge = (value: string) => getEnquiryAge(value);
const downloadCsv = (filename: string, headers: string[], rows: unknown[][]) => {
  const csv = buildCrmCsv(headers, rows);
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
};


const stageRequirements = [
  ['contact', 'Email or phone'], ['practice_area', 'Practice area'], ['conflict_clear', 'Conflict check cleared'],
  ['consultation', 'Consultation booked'], ['owner', 'Assigned owner'], ['intake_summary', 'Intake summary'],
] as const;
type StageRequirement = typeof stageRequirements[number][0];
type PipelineStageDraft = {
  id?: string; name: string; description?: string;
  colour: 'slate' | 'blue' | 'violet' | 'amber' | 'green' | 'red';
  stage_type: 'active' | 'won' | 'lost' | 'on_hold';
  is_entry_stage: boolean; is_terminal: boolean;
  required_fields?: StageRequirement[]; target_days?: number | null;
};
type PipelineRecord = {
  id: string; name: string; description: string | null; applies_to_practice_areas: string[];
  is_default: boolean; is_active: boolean; updated_at: string;
  crm_pipeline_stages: (PipelineStageDraft & { id: string; sort_order: number })[];
};

function CrmPipelineSettings({ firmId }: { firmId: string }) {
  const queryClient = useQueryClient();
  const getPipelines = useServerFn(getCrmPipelines);
  const savePipeline = useServerFn(saveCrmPipeline);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [practiceAreas, setPracticeAreas] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [editingVersion, setEditingVersion] = useState<string | undefined>();
  const [draftPipelineId, setDraftPipelineId] = useState<string | null>(null);
  const [stages, setStages] = useState<PipelineStageDraft[]>([]);
  const pipelinesQuery = useQuery({
    queryKey: ['crm', firmId, 'pipelines'],
    queryFn: () => getPipelines({ data: { firmId } }),
    enabled: !!firmId,
  });
  const pipelines = (pipelinesQuery.data ?? []) as PipelineRecord[];
  const selected = pipelines.find(pipeline => pipeline.id === editingId) ?? null;
  const knownPracticeAreas = [...new Set(pipelines.flatMap(pipeline => pipeline.applies_to_practice_areas))].sort((a, b) => a.localeCompare(b));

  useEffect(() => {
    if (creating) return;
    if (!selected) {
      setDraftPipelineId(null); setEditingVersion(undefined);
      setName(''); setDescription(''); setPracticeAreas(''); setIsDefault(false); setIsActive(true); setStages([]);
      return;
    }
    if (draftPipelineId === selected.id) return;
    setDraftPipelineId(selected.id); setEditingVersion(selected.updated_at);
    setName(selected.name);
    setDescription(selected.description ?? '');
    setPracticeAreas(selected.applies_to_practice_areas.join(', '));
    setIsDefault(selected.is_default);
    setIsActive(selected.is_active);
    setStages(selected.crm_pipeline_stages.map(stage => ({
      id: stage.id, name: stage.name, description: stage.description ?? '',
      colour: stage.colour, stage_type: stage.stage_type,
      is_entry_stage: stage.is_entry_stage, is_terminal: stage.is_terminal,
      required_fields: stage.required_fields ?? [], target_days: stage.target_days ?? null,
    })));
  }, [selected, creating, draftPipelineId]);

  const saveMutation = useMutation({
    mutationFn: () => savePipeline({ data: {
      firmId, id: editingId ?? undefined, expectedUpdatedAt: editingId ? editingVersion : undefined, name, description,
      applies_to_practice_areas: practiceAreas.split(',').map(value => value.trim()).filter(Boolean),
      is_default: isDefault, is_active: isActive, stages,
    } }),
    onSuccess: async result => {
      await queryClient.invalidateQueries({ queryKey: ['crm', firmId] });
      setDraftPipelineId(null); setEditingId(result.pipelineId); setCreating(false);
      toast.success('Pipeline configuration saved.');
    },
    onError: error => toast.error(error.message),
  });

  const startNew = () => {
    setDraftPipelineId(null); setEditingId(null); setCreating(true); setName(''); setDescription(''); setPracticeAreas('');
    setIsDefault(false); setIsActive(true);
    setStages([
      { name: 'New enquiry', colour: 'blue', stage_type: 'active', is_entry_stage: true, is_terminal: false },
      { name: 'In progress', colour: 'violet', stage_type: 'active', is_entry_stage: false, is_terminal: false },
      { name: 'Accepted', colour: 'green', stage_type: 'won', is_entry_stage: false, is_terminal: true },
      { name: 'Not proceeding', colour: 'red', stage_type: 'lost', is_entry_stage: false, is_terminal: true },
    ]);
  };
  const updateStage = (index: number, patch: Partial<PipelineStageDraft>) =>
    setStages(current => current.map((stage, i) => ({ ...stage, ...(i === index ? patch : {}) })));
  const moveStage = (index: number, direction: -1 | 1) => setStages(current => {
    const next = [...current]; const target = index + direction;
    if (target < 0 || target >= next.length) return current;
    const currentStage = next[index];
    const targetStage = next[target];
    if (!currentStage || !targetStage) return current;
    next[index] = targetStage;
    next[target] = currentStage;
    return next;
  });
  const setEntryStage = (index: number) => setStages(current => current.map((stage, i) => ({ ...stage, is_entry_stage: i === index, ...(i === index ? { stage_type: 'active' as const, is_terminal: false, required_fields: [] } : {}) })));

  if (pipelinesQuery.isPending) return <p role="status">Loading pipeline settings…</p>;
  if (pipelinesQuery.error) return <div className="notice-band" role="alert">{pipelinesQuery.error.message}</div>;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Pipeline configuration</h2><p className="muted-copy">Create and configure enquiry workflows for this firm. Changes are shared with firm members.</p></div>
      <Button size="sm" onClick={startNew}><Plus size={14}/> New pipeline</Button>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.8fr)] gap-4">
      <div className="space-y-2">
        {pipelines.length === 0 && <div className="empty-state"><Settings2 size={22}/><p>No pipelines have been configured.</p></div>}
        {pipelines.map(pipeline => <button type="button" key={pipeline.id} onClick={() => { setCreating(false); setEditingId(pipeline.id); }} className={'w-full rounded-lg border p-3 text-left transition-colors ' + (editingId === pipeline.id && !creating ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50')}>
          <span className="flex items-center justify-between gap-2 font-medium">{pipeline.name}{pipeline.is_default && <span className="text-xs text-primary">Default</span>}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{pipeline.crm_pipeline_stages.length} stages · {pipeline.is_active ? 'Active' : 'Archived'}</span>
          {pipeline.applies_to_practice_areas.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{pipeline.applies_to_practice_areas.join(', ')}</span>}
        </button>)}
      </div>
      <div className="rounded-lg border border-border p-4 space-y-4">
        {!creating && !selected ? <p className="muted-copy">Select a pipeline to edit, or create a new one.</p> : <>
          <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{creating ? 'Create pipeline' : 'Edit pipeline'}</h3>{!creating && selected?.is_default && <span className="text-xs text-primary">Firm default</span>}</div>
          {!creating && selected && editingVersion && selected.updated_at !== editingVersion && <div className="notice-band" role="status"><p>This pipeline changed while you were editing. Your draft has been kept. Reload the saved configuration before continuing.</p><Button size="sm" type="button" variant="outline" onClick={() => setDraftPipelineId(null)}>Discard draft and reload</Button></div>}
          <form className="form-stack" onSubmit={event => { event.preventDefault(); saveMutation.mutate(); }}>
            <label>Pipeline name<input className="field" required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Conveyancing intake"/></label>
            <label>Description<input className="field" maxLength={500} value={description} onChange={event => setDescription(event.target.value)} placeholder="What this workflow is used for"/></label>
            <label>Practice areas<input className="field" list="crm-practice-area-options" value={practiceAreas} onChange={event => setPracticeAreas(event.target.value)} placeholder="Comma-separated; leave blank for all areas"/><datalist id="crm-practice-area-options">{knownPracticeAreas.map(area => <option key={area} value={area}/>)}</datalist><span className="muted-copy">Enter one or more comma-separated areas. New enquiries automatically enter the first active pipeline whose scope matches; otherwise they use the firm default. Matching ignores capitalisation and extra spaces.</span></label>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={isDefault} onChange={event => setIsDefault(event.target.checked)}/> Default pipeline</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={isActive} onChange={event => setIsActive(event.target.checked)}/> Active</label>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2"><h4 className="font-medium">Stages ({stages.length})</h4><Button type="button" size="sm" variant="outline" onClick={() => setStages(current => [...current, { name: '', colour: 'slate', stage_type: 'active', is_entry_stage: false, is_terminal: false }])}><Plus size={13}/> Add stage</Button></div>
              <p className="muted-copy">Reorder stages to define the normal progression. Every pipeline needs exactly one starting stage.</p>
              {stages.map((stage, index) => <div key={stage.id ?? ('new-' + index)} className="rounded-md border border-border p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-2">
                    <input className="field" required maxLength={80} aria-label={'Stage ' + (index + 1) + ' name'} value={stage.name} onChange={event => updateStage(index, { name: event.target.value })} placeholder="Stage name"/>
                    <input className="field" maxLength={300} aria-label={'Stage ' + (index + 1) + ' description'} value={stage.description ?? ''} onChange={event => updateStage(index, { description: event.target.value })} placeholder="Optional stage guidance"/>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Button type="button" size="icon" variant="ghost" aria-label="Move stage up" disabled={index === 0} onClick={() => moveStage(index, -1)}><ArrowUp size={14}/></Button>
                    <Button type="button" size="icon" variant="ghost" aria-label="Move stage down" disabled={index === stages.length - 1} onClick={() => moveStage(index, 1)}><ArrowDown size={14}/></Button>
                    <Button type="button" size="icon" variant="ghost" aria-label="Remove stage" disabled={stages.length <= 2} onClick={() => setStages(current => current.filter((_, i) => i !== index).map((item, i) => ({ ...item, is_entry_stage: item.is_entry_stage || (i === 0 && !current.some((oldStage, j) => j !== index && oldStage.is_entry_stage)) })))}><Trash2 size={14}/></Button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select className="select-field" aria-label="Stage type" disabled={stage.is_entry_stage} value={stage.stage_type} onChange={event => updateStage(index, { stage_type: event.target.value as PipelineStageDraft['stage_type'], is_terminal: event.target.value === 'won' || event.target.value === 'lost' })}>
                    <option value="active">Active work</option><option value="won">Successful outcome</option><option value="lost">Unsuccessful outcome</option><option value="on_hold">On hold</option>
                  </select>
                  <select className="select-field" aria-label="Stage colour" value={stage.colour} onChange={event => updateStage(index, { colour: event.target.value as PipelineStageDraft['colour'] })}>
                    <option value="slate">Slate</option><option value="blue">Blue</option><option value="violet">Violet</option><option value="amber">Amber</option><option value="green">Green</option><option value="red">Red</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm"><input type="radio" name="crm-pipeline-entry" checked={stage.is_entry_stage} onChange={() => setEntryStage(index)}/> Starting stage</label>
                </div>
                <details className="rounded border border-border p-2">
                  <summary className="cursor-pointer text-sm font-medium">Entry requirements and target{stage.target_days ? ' · ' + stage.target_days + ' days' : ''}</summary>
                  <label className="mt-2 block text-sm">Target time in stage (days)<input className="field" type="number" min={1} max={365} value={stage.target_days ?? ''} onChange={event => updateStage(index, { target_days: event.target.value ? Number(event.target.value) : null })} placeholder="No target"/></label>
                  {stage.is_entry_stage ? <p className="muted-copy mt-2">Starting stages accept all new enquiries, including website enquiries.</p> : <fieldset className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2"><legend className="muted-copy">Require before an enquiry can enter:</legend>{stageRequirements.map(([key,label]) => <label className="flex items-center gap-2 text-sm" key={key}><input type="checkbox" checked={stage.required_fields?.includes(key) ?? false} onChange={event => updateStage(index, { required_fields: event.target.checked ? [...(stage.required_fields ?? []), key] : (stage.required_fields ?? []).filter(value => value !== key) })}/>{label}</label>)}</fieldset>}
                </details>
              </div>)}
            </div>
            <div className="heading-actions"><Button type="submit" disabled={saveMutation.isPending || (!creating && !!selected && selected.updated_at !== editingVersion) || stages.length < 2 || !name.trim() || stages.some(stage => !stage.name.trim()) || stages.filter(stage => stage.is_entry_stage).length !== 1}>{saveMutation.isPending ? 'Saving…' : 'Save pipeline'}</Button></div>
          </form>
        </>}
      </div>
    </div>
    {!creating && selected && <CrmStageAutomation key={selected.id} firmId={firmId} pipelineId={selected.id} stages={selected.crm_pipeline_stages}/>}
  </div>;
}

export function CrmWorkspace() {
  const { firm, userId } = useFirm();
  return <FirmCrmWorkspace key={JSON.stringify([firm?.id, userId])}/>;
}

function FirmCrmWorkspace() {
  const [enquiryEditor, setEnquiryEditor] = useState<EnquiryRecord | null | undefined>(undefined);
  const [followUpEnquiry, setFollowUpEnquiry] = useState<EnquiryRecord | null>(null);
  const [stageMove, setStageMove] = useState<{ row: EnquiryRecord; stage: PipelineRecord['crm_pipeline_stages'][number] } | null>(null);
  const [moveReason, setMoveReason] = useState('');
  const [moveReview, setMoveReview] = useState('');
  const zone = useScheduleZone(enquiryEditor !== undefined || !!followUpEnquiry || !!stageMove);
  const { firm, role, userId } = useFirm();
  const { request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const queryClient = useQueryClient();
  const getClientRegister = useServerFn(getCrmClientRegister);
  const getEnquiryRegister = useServerFn(getCrmEnquiryRegister);
  const getPipelineQuickCounts = useServerFn(getCrmPipelineQuickCounts);
  const findClients = useServerFn(getMatterCreationClients);
  const createClient = useServerFn(createCrmClient);
  const updateClient = useServerFn(updateCrmClient);
  const createEnquiry = useServerFn(createCrmEnquiry);
  const updateEnquiry = useServerFn(updateCrmEnquiry);
  const assignEnquiry = useServerFn(assignCrmEnquiry);
  const markEnquiryContacted = useServerFn(markCrmEnquiryContacted);
  const loadEnquiryHistory = useServerFn(getEnquiryAuditHistory);
  const loadEnquiryNotes = useServerFn(getCrmEnquiryNotes);
  const loadEnquiryFollowUps = useServerFn(getCrmEnquiryFollowUps);
  const setFollowUpCompleted = useServerFn(setClientFollowUpCompleted);
  const addEnquiryNote = useServerFn(addCrmEnquiryNote);
  const createTask = useServerFn(createFirmTask);
  const getAssignees = useServerFn(getCrmAssignees);
  const [tab, setTab] = useState<Tab>('enquiries');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState('all');
  const statusFilter = tab === 'clients' ? clientStatusFilter : enquiryStatusFilter;
  const setStatusFilter = tab === 'clients' ? setClientStatusFilter : setEnquiryStatusFilter;
  const [clientTypeFilter, setClientTypeFilter] = useState('all');
  const [clientSort, setClientSort] = useState<'recent' | 'oldest' | 'name_asc' | 'name_desc'>('recent');
  const [practiceAreaFilter, setPracticeAreaFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [enquirySort, setEnquirySort] = useState<'recent' | 'oldest' | 'name_asc' | 'name_desc' | 'consultation'>('oldest');
  const [enquiryLayout, setEnquiryLayout] = useState<'board' | 'list'>('board');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [conflictFilter, setConflictFilter] = useState('all');
  const [enquiryOwnerFilter, setEnquiryOwnerFilter] = useState('all');
  const [qualificationFilter, setQualificationFilter] = useState<'all' | 'unassessed' | 'needs_information' | 'qualified' | 'not_suitable'>('all');
  const [reviewDueFilter, setReviewDueFilter] = useState(false);
  const [duplicateReviewOpen, setDuplicateReviewOpen] = useState(false);
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [savedViewName, setSavedViewName] = useState('');
  const [enquiryView, setEnquiryView] = useState<CrmRegisterView>('open');
  const [clientEditor, setClientEditor] = useState<ClientRecord | null | undefined>(undefined);
  const [returnToClientId, setReturnToClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientType, setClientType] = useState('individual');
  const [clientStatus, setClientStatus] = useState('active');
  const [enquiryName, setEnquiryName] = useState('');
  const [enquiryEmail, setEnquiryEmail] = useState('');
  const [enquiryPhone, setEnquiryPhone] = useState('');
  const [practiceArea, setPracticeArea] = useState('');
  const [preferredContact, setPreferredContact] = useState<'unspecified' | 'phone' | 'email' | 'sms' | 'other'>('unspecified');
  const [jurisdiction, setJurisdiction] = useState('');
  const [keyDate, setKeyDate] = useState('');
  const [qualification, setQualification] = useState<'unassessed' | 'needs_information' | 'qualified' | 'not_suitable'>('unassessed');
  const [qualificationNotes, setQualificationNotes] = useState('');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [enquiryStatus, setEnquiryStatus] = useState('new');
  const [enquiryLeadSource, setEnquiryLeadSource] = useState('other');
  const [enquiryReferralDetails, setEnquiryReferralDetails] = useState('');
  const [enquiryUrgency, setEnquiryUrgency] = useState('normal');
  const [enquiryConflictStatus, setEnquiryConflictStatus] = useState('not_started');
  const [enquiryConsultationAt, setEnquiryConsultationAt] = useState('');
  const [enquiryPipelineId, setEnquiryPipelineId] = useState('');
  const [enquiryAssigneeId, setEnquiryAssigneeId] = useState('');
  const [wrapStages, setWrapStages] = useState(true);
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [followUpDue, setFollowUpDue] = useState('');
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpAssignee, setFollowUpAssignee] = useState('');
  const [historyEnquiry, setHistoryEnquiry] = useState<EnquiryRecord | null>(null);
  const [enquiryNoteDraft, setEnquiryNoteDraft] = useState('');
  const [activityChannel, setActivityChannel] = useState<'internal_note' | 'phone' | 'email' | 'meeting' | 'sms' | 'other'>('internal_note');
  const [activityDirection, setActivityDirection] = useState<'incoming' | 'outgoing'>('outgoing');
  const [activityOutcome, setActivityOutcome] = useState<'not_applicable' | 'reached' | 'no_answer' | 'message_left' | 'response_received' | 'follow_up_required' | 'appointment_booked' | 'other'>('not_applicable');
  const [activityOccurred, setActivityOccurred] = useState('');
  const [convertTarget, setConvertTarget] = useState<EnquiryRecord | null>(null);
  const [convertMode, setConvertMode] = useState<'create' | 'link'>('create');
  const [convertClientId, setConvertClientId] = useState('');
  const [conversionSearch, setConversionSearch] = useState('');
  const [conversionLookup, setConversionLookup] = useState('');
  const [chosenConversionClient, setChosenConversionClient] = useState<{ id: string; name: string; email: string | null } | null>(null);
  const [convertName, setConvertName] = useState('');
  const [convertType, setConvertType] = useState<'individual' | 'business'>('individual');
  const [convertOpenMatter, setConvertOpenMatter] = useState(false);
  const [convertMatterTitle, setConvertMatterTitle] = useState('');
  const convertEnquiryFn = useServerFn(convertEnquiryToClient);

  const firmId = firm?.id ?? '';
  const assigneesQuery = useQuery({
    queryKey: ['crm', firmId, 'assignees'],
    queryFn: () => getAssignees({ data: { firmId } }),
    enabled: !!firmId,
  });
  const crmAssignees = assigneesQuery.data ?? [];

  const [serverSearch, setServerSearch] = useState('');
  useEffect(() => { const timeout = window.setTimeout(() => setServerSearch(search.trim()), 300); return () => window.clearTimeout(timeout); }, [search]);
  const getPipelines = useServerFn(getCrmPipelines);
  const pipelinesQuery = useQuery({
    queryKey: ['crm', firmId, 'pipelines'],
    queryFn: () => getPipelines({ data: { firmId } }),
    enabled: !!firmId,
  });
  const pipelines = (pipelinesQuery.data ?? []) as PipelineRecord[];
  const knownPracticeAreas = [...new Set(pipelines.flatMap(pipeline => pipeline.applies_to_practice_areas))].sort((a, b) => a.localeCompare(b));
  const activePipelines = pipelines.filter(pipeline => pipeline.is_active);
  const selectedPipeline = pipelines.find(pipeline => pipeline.id === selectedPipelineId)
    ?? activePipelines.find(pipeline => pipeline.is_default)
    ?? activePipelines[0]
    ?? null;
  useEffect(() => {
    if (selectedPipeline && selectedPipelineId !== selectedPipeline.id) { setSelectedPipelineId(selectedPipeline.id); setStageFilter('all'); }
  }, [selectedPipeline, selectedPipelineId]);


  const [serverPracticeArea, setServerPracticeArea] = useState('');
  useEffect(() => { const timeout = window.setTimeout(() => setServerPracticeArea(practiceAreaFilter.trim()), 300); return () => window.clearTimeout(timeout); }, [practiceAreaFilter]);
  const clientFilters = { status: clientStatusFilter as 'all' | 'active' | 'inactive', clientType: clientTypeFilter as 'all' | 'individual' | 'business', sort: clientSort };
  const enquiryFilters = {
    pipelineId: selectedPipeline?.id ?? '', stageId: stageFilter, status: enquiryStatusFilter as 'all' | 'new' | 'contacted' | 'consultation_booked' | 'converted' | 'declined',
    practiceArea: serverPracticeArea, urgency: urgencyFilter as 'all' | 'low' | 'normal' | 'high' | 'urgent',
    conflict: conflictFilter as 'all' | 'not_started' | 'in_progress' | 'clear' | 'potential_conflict' | 'conflict',
    owner: enquiryOwnerFilter, source: sourceFilter as 'all' | 'website' | 'phone' | 'email' | 'referral' | 'repeat_client' | 'walk_in' | 'other',
    sort: enquirySort, view: enquiryView, qualification: qualificationFilter, reviewDue: reviewDueFilter,
  };
  const loadSavedViews = useServerFn(getCrmSavedViews);
  const saveView = useServerFn(createCrmSavedView);
  const deleteView = useServerFn(deleteCrmSavedView);
  const savedKind = tab === 'clients' ? 'clients' : 'enquiries';
  const savedViews = useQuery({
    queryKey: ['crm', firmId, 'saved-views', savedKind],
    queryFn: () => loadSavedViews({ data: { firmId, kind: savedKind } }),
    enabled: !!firmId && savedViewsOpen,
  });
  const saveViewMutation = useMutation({
    mutationFn: () => saveView({ data: { firmId, name: savedViewName, filters: crmSavedViewFilters.parse(tab === 'clients' ? { kind: 'clients', ...clientFilters } : { kind: 'enquiries', ...enquiryFilters, practiceArea: practiceAreaFilter.trim(), layout: enquiryLayout }) } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'saved-views', savedKind] }); setSavedViewName(''); toast.success('Private view saved.'); },
    onError: error => toast.error(error.message),
  });
  const deleteViewMutation = useMutation({
    mutationFn: (id: string) => deleteView({ data: { firmId, id } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'saved-views', savedKind] }); toast.success('Saved view removed.'); },
    onError: error => toast.error(error.message),
  });
  const applySavedView = (filters: CrmSavedViewFilters) => {
    if (filters.kind === 'clients') { setClientStatusFilter(filters.status); setClientTypeFilter(filters.clientType); setClientSort(filters.sort); }
    else {
      const pipeline = pipelines.find(item => item.id === filters.pipelineId);
      if (!pipeline) { toast.error('This view uses an unavailable pipeline.'); return; }
      setSelectedPipelineId(pipeline.id);
      setStageFilter(filters.stageId === 'all' || pipeline.crm_pipeline_stages.some(stage => stage.id === filters.stageId) ? filters.stageId : 'all');
      setEnquiryStatusFilter(filters.status); setPracticeAreaFilter(filters.practiceArea); setUrgencyFilter(filters.urgency);
      setConflictFilter(filters.conflict); setEnquiryOwnerFilter(filters.owner); setSourceFilter(filters.source);
      setEnquirySort(filters.sort); setEnquiryView(filters.view); setEnquiryLayout(filters.layout);
      setQualificationFilter(filters.qualification); setReviewDueFilter(filters.reviewDue);
    }
    setSearch(''); setSavedViewsOpen(false); toast.success('Saved view applied.');
  };
  const clientQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'client-register', serverSearch, clientFilters],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getClientRegister({ data: { firmId, offset: pageParam, limit: 100, search: serverSearch, ...clientFilters } }),
    getNextPageParam: lastPage => lastPage.records.length && lastPage.offset + lastPage.records.length < lastPage.total ? lastPage.offset + lastPage.records.length : undefined,
    enabled: !!firmId && tab === 'clients',
  });
  const enquiryQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'enquiry-register', serverSearch, enquiryFilters],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getEnquiryRegister({ data: { firmId, offset: pageParam, limit: 100, search: serverSearch, ...enquiryFilters } }),
    getNextPageParam: lastPage => lastPage.records.length && lastPage.offset + lastPage.records.length < lastPage.total ? lastPage.offset + lastPage.records.length : undefined,
    enabled: !!firmId && tab === 'enquiries' && !!selectedPipeline,
    refetchInterval: 60_000,
  });
  const quickCounts = useQuery({
    queryKey: ['crm', firmId, 'pipeline-quick-counts', selectedPipeline?.id],
    queryFn: () => getPipelineQuickCounts({ data: { firmId, pipelineId: selectedPipeline!.id } }),
    enabled: !!firmId && tab === 'enquiries' && !!selectedPipeline,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const query = tab === 'clients' ? clientQuery : enquiryQuery;
  const searchPending = search.trim() !== serverSearch || (tab === 'enquiries' && practiceAreaFilter.trim() !== serverPracticeArea);
  useEffect(() => { const timeout = window.setTimeout(() => setConversionLookup(conversionSearch.trim()), 300); return () => window.clearTimeout(timeout); }, [conversionSearch]);
  const conversionClientsQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'conversion-clients', conversionLookup],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => findClients({ data: { firmId, offset: pageParam, search: conversionLookup } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === 50 ? pages.length * 50 : undefined,
    enabled: !!firmId && !!convertTarget && convertMode === 'link',
  });

  const enquiryFollowUpsQuery = useQuery({
    queryKey: ['crm', firmId, 'enquiry-follow-ups', enquiryEditor?.id],
    queryFn: () => loadEnquiryFollowUps({ data: { firmId, enquiryId: enquiryEditor!.id } }),
    enabled: !!firmId && !!enquiryEditor?.id,
  });
  const completeEnquiryFollowUpMutation = useMutation({
    mutationFn: ({ taskId, completed, expectedUpdatedAt }: { taskId: string; completed: boolean; expectedUpdatedAt: string }) =>
      setFollowUpCompleted({ data: { firmId, taskId, completed, expectedUpdatedAt } }),
    onSettled: () => refreshTaskViews(queryClient, firmId),
    onError: error => toast.error(error.message),
  });
  const enquiryNotesQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'enquiry-notes', enquiryEditor?.id], initialPageParam: 0,
    queryFn: ({ pageParam }) => loadEnquiryNotes({ data: { firmId, enquiryId: enquiryEditor!.id, offset: pageParam } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === 50 ? pages.length * 50 : undefined,
    enabled: !!firmId && !!enquiryEditor?.id,
  });
  const enquiryNotes = enquiryNotesQuery.data?.pages.flat() ?? [];
  const addEnquiryNoteMutation = useMutation({
    mutationFn: () => {
      if (!enquiryEditor?.id) throw new Error('Save the enquiry before adding a note.');
      return addEnquiryNote({ data: { firmId, enquiryId: enquiryEditor.id, body: enquiryNoteDraft, channel: activityChannel, direction: activityChannel === 'internal_note' ? 'internal' : activityDirection, outcome: activityChannel === 'internal_note' ? 'not_applicable' : activityOutcome, ...(activityOccurred ? { occurredAt: deadlineInstant(activityOccurred, zone) } : {}) } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'enquiry-notes', enquiryEditor?.id] });
      setEnquiryNoteDraft(''); setActivityOccurred(''); setActivityOutcome('not_applicable'); toast.success('Enquiry activity recorded.');
    },
    onError: error => toast.error(error.message),
  });
  const historyQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'enquiry-history', historyEnquiry?.id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadEnquiryHistory({ data: { firmId, enquiryId: historyEnquiry!.id, offset: pageParam, limit: 50 } }),
    getNextPageParam: lastPage => lastPage.nextOffset ?? undefined,
    enabled: !!firmId && !!historyEnquiry && role === 'owner',
  });
  const historyEvents = historyQuery.data?.pages.flatMap(page => page.records) ?? [];
  const historyTotal = historyQuery.data?.pages[0]?.total ?? 0;
  const visibleClients = useMemo(() => clientQuery.data?.pages.flatMap(page => page.records) ?? [], [clientQuery.data]);
  const visibleEnquiries = useMemo(() => enquiryQuery.data?.pages.flatMap(page => page.records) ?? [], [enquiryQuery.data]);
  const registerTotal = query.data?.pages[0]?.total ?? 0;
  const enquiryNow = Date.now();
  const openEnquiry = useCallback((row: EnquiryRecord) => {
    setEnquiryNoteDraft(''); setActivityChannel('internal_note'); setActivityDirection('outgoing'); setActivityOutcome('not_applicable'); setActivityOccurred('');
    setPreferredContact((row.preferred_contact || 'unspecified') as typeof preferredContact); setJurisdiction(row.jurisdiction ?? ''); setKeyDate(row.key_date ?? ''); setQualification((row.qualification_status || 'unassessed') as typeof qualification); setQualificationNotes(row.qualification_notes ?? '');
    setEnquiryName(row.name); setEnquiryEmail(row.email ?? ''); setEnquiryPhone(row.phone ?? ''); setPracticeArea(row.practice_area ?? ''); setEnquiryMessage(row.message ?? ''); setEnquiryStatus(row.status); setEnquiryLeadSource(row.lead_source || 'other'); setEnquiryReferralDetails(row.referral_details ?? ''); setEnquiryUrgency(row.urgency || 'normal'); setEnquiryConflictStatus(row.conflict_check_status || 'not_started'); setEnquiryConsultationAt(wallInput(row.consultation_at, zone)); setEnquiryPipelineId(row.pipeline_id); setEnquiryAssigneeId(row.assigned_to ?? ''); setEnquiryEditor(row);
  }, [zone]);

  const lookup = useServerFn(getAccessibleEnquiry);
  const enquiryId = searchRequest?.destination === 'clients' && searchRequest.kind === 'Enquiry' ? searchRequest.id : null;
  const requested = useQuery({
    queryKey: ['firm', firmId, 'enquiry-by-id', enquiryId],
    queryFn: () => lookup({ data: { firmId, id: enquiryId! } }),
    enabled: !!firmId && !!enquiryId,
    gcTime: 0,
  });
  useEffect(() => {
    if (searchRequest?.destination !== 'clients') return;
    setClientEditor(undefined); setReturnToClientId(null); setEnquiryEditor(undefined); setFollowUpEnquiry(null); setConvertTarget(null); setHistoryEnquiry(null);
    if (searchRequest.kind === 'Client') {
      setTab('clients');
      setSelectedClientId(searchRequest.id);
    } else if (enquiryId) {
      if (requested.isPending || requested.isFetching) return;
      if (requested.isError || !requested.data) toast.error('Unable to open this enquiry.');
      else {
        setSelectedClientId(null);
        setTab('enquiries');
        setSelectedPipelineId(requested.data.pipeline_id);
        setStageFilter('all');
        openEnquiry(requested.data);
      }
    }
    clearSearchRequest();
  }, [searchRequest, clearSearchRequest, enquiryId, requested.isPending, requested.isFetching, requested.isError, requested.data, openEnquiry]);

  const [matchInput, setMatchInput] = useState({ email: '', phone: '' });
  const modalOpen = clientEditor !== undefined || enquiryEditor !== undefined || !!convertTarget;
  const watchedEmail = convertTarget ? (convertTarget.email ?? '') : clientEditor !== undefined ? clientEmail : enquiryEmail;
  const watchedPhone = convertTarget ? (convertTarget.phone ?? '') : clientEditor !== undefined ? clientPhone : enquiryPhone;
  useEffect(() => {
    const timeout = window.setTimeout(() => setMatchInput({ email: watchedEmail.trim(), phone: watchedPhone.trim() }), 400);
    return () => window.clearTimeout(timeout);
  }, [watchedEmail, watchedPhone]);
  const loadMatches = useServerFn(findContactMatches);
  const matchesCurrentContact = matchInput.email === watchedEmail.trim() && matchInput.phone === watchedPhone.trim();
  const contactMatches = useQuery({
    queryKey: ['crm', firmId, 'contact-matches', matchInput.email, matchInput.phone],
    queryFn: () => loadMatches({ data: { firmId, email: matchInput.email, phone: matchInput.phone } }),
    enabled: !!firmId && modalOpen && matchesCurrentContact && (!!matchInput.email || !!matchInput.phone),
  });
  const possibleDuplicateClients = ((matchesCurrentContact ? contactMatches.data?.clients : undefined) ?? []).filter(row => row.id !== clientEditor?.id);
  const possibleExistingClientsForEnquiry = (matchesCurrentContact ? contactMatches.data?.clients : undefined) ?? [];
  const possibleExistingEnquiries = ((matchesCurrentContact ? contactMatches.data?.enquiries : undefined) ?? []).filter(row => !['converted', 'declined'].includes(row.status) && row.id !== enquiryEditor?.id);

  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['crm', firmId] }); };
  const exportCurrentRecords = () => {
    if (tab === 'clients') {
      downloadCsv('legalos-clients.csv',
        ['Name', 'Email', 'Phone', 'Type', 'Status', 'Added'],
        visibleClients.map(row => [row.name, row.email, row.phone, row.client_type, row.status, row.created_at]));
    } else {
      downloadCsv('legalos-enquiries.csv',
        ['Name', 'Email', 'Phone', 'Practice area', 'Owner', 'Pipeline stage', 'Priority', 'Source', 'Conflict check', 'Consultation', 'Next follow-up due', 'Status', 'Received', 'Message'],
        visibleEnquiries.map(row => [row.name, row.email, row.phone, row.practice_area, crmAssignees.find(member => member.user_id === row.assigned_to)?.full_name ?? (row.assigned_to ? 'Firm member' : 'Unassigned'), selectedPipeline?.crm_pipeline_stages.find(stage => stage.id === row.pipeline_stage_id)?.name ?? '', row.urgency, row.lead_source, row.conflict_check_status, row.consultation_at, row.next_follow_up?.[0]?.due_at, row.status, row.created_at, row.message]));
    }
    toast.success(`Exported ${tab === 'clients' ? visibleClients.length : visibleEnquiries.length} loaded records.`);
  };
  const changeEnquiryOwnerMutation = useMutation({
    mutationFn: ({ row, assignedTo }: { row: EnquiryRecord; assignedTo: string }) =>
      assignEnquiry({ data: { firmId, enquiryId: row.id, assignedTo, expectedUpdatedAt: row.updated_at } }),
    onSuccess: () => toast.success('Enquiry owner updated.'),
    onSettled: refresh,
    onError: error => toast.error(error.message),
  });
  const moveStageMutation = useMutation({
    mutationFn: ({ row, stageId, reason, reviewAt }: { row: EnquiryRecord; stageId: string; reason?: string; reviewAt?: string }) => moveEnquiryToPipelineStage({ data: { firmId, enquiryId: row.id, pipelineId: row.pipeline_id, stageId, expectedUpdatedAt: row.updated_at, reason, reviewAt } }),
    onSuccess: async () => { setStageMove(null); await refreshTaskViews(queryClient, firmId); toast.success('Enquiry moved to the selected stage.'); },
    onSettled: refresh,
    onError: error => toast.error(error.message),
  });
  const requestStageMove = (row: EnquiryRecord, stageId: string) => {
    if (stageId === row.pipeline_stage_id) return;
    const stage = selectedPipeline?.crm_pipeline_stages.find(item => item.id === stageId);
    if (!stage) return;
    if (stage.stage_type === 'lost' || stage.stage_type === 'on_hold' || stage.required_fields?.length) {
      setMoveReason(''); setMoveReview(''); setStageMove({ row, stage });
    } else moveStageMutation.mutate({ row, stageId });
  };
  const clientMutation = useMutation({
    mutationFn: async () => {
      const fields = { firmId, name: clientName, email: clientEmail, phone: clientPhone, client_type: clientType as 'individual' | 'business', status: clientStatus as 'active' | 'inactive' };
      return clientEditor ? updateClient({ data: { ...fields, id: clientEditor.id } }) : createClient({ data: fields });
    },
    onSuccess: async result => {
      await refresh();
      setClientEditor(undefined);
      if (returnToClientId || (!clientEditor && result?.id)) {
        if (!returnToClientId) setTab('clients'); setSelectedClientId(returnToClientId ?? result!.id);
      }
      setReturnToClientId(null);
      toast.success(clientEditor ? 'Client updated.' : 'Client added.');
    },
    onError: (error) => toast.error(error.message),
  });
  const markContactedMutation = useMutation({
    mutationFn: (row: EnquiryRecord) => markEnquiryContacted({ data: { firmId, enquiryId: row.id, expectedUpdatedAt: row.updated_at } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] });
      toast.success('Enquiry marked as contacted.');
    },
    onSettled: refresh,
    onError: error => toast.error(error.message),
  });
  const followUpMutation = useMutation({
    mutationFn: () => {
      if (!followUpEnquiry) throw new Error('Choose an enquiry first.');
      return createTask({ data: { firmId, title: followUpTitle.trim(), matterId: '', enquiryId: followUpEnquiry.id, assigneeId: followUpAssignee || userId || '', dueAt: followUpDue ? deadlineInstant(followUpDue, zone) : '' } });
    },
    onSuccess: async () => {
      await refreshTaskViews(queryClient, firmId);
      setFollowUpEnquiry(null); setFollowUpDue(''); setFollowUpTitle(''); setFollowUpAssignee('');
      toast.success('Enquiry follow-up task created.');
    },
    onError: (error) => toast.error(error.message),
  });
  const enquiryMutation = useMutation({
    mutationFn: async () => {
      if (!canManuallySetEnquiryStatus(enquiryEditor?.status ?? '', enquiryStatus)) {
        throw new Error('An enquiry cannot be marked converted until it is linked to a client record. That conversion workflow is not available yet.');
      }
      const fields = { firmId, preferred_contact: preferredContact, jurisdiction, key_date: keyDate, qualification_status: qualification, qualification_notes: qualificationNotes, name: enquiryName, email: enquiryEmail, phone: enquiryPhone, practice_area: practiceArea, message: enquiryMessage, status: enquiryStatus as 'new' | 'contacted' | 'consultation_booked' | 'converted' | 'declined', lead_source: enquiryLeadSource as 'website' | 'phone' | 'email' | 'referral' | 'repeat_client' | 'walk_in' | 'other', referral_details: enquiryReferralDetails, urgency: enquiryUrgency as 'low' | 'normal' | 'high' | 'urgent', conflict_check_status: enquiryConflictStatus as 'not_started' | 'in_progress' | 'clear' | 'potential_conflict' | 'conflict', consultation_at: deadlineInstant(enquiryConsultationAt, zone, enquiryEditor?.consultation_at), assigned_to: enquiryAssigneeId, pipeline_id: enquiryPipelineId || undefined, pipeline_stage_id: enquiryEditor?.pipeline_id === enquiryPipelineId ? enquiryEditor.pipeline_stage_id : pipelines.find(pipeline => pipeline.id === enquiryPipelineId)?.crm_pipeline_stages.find(stage => stage.is_entry_stage)?.id };
      return enquiryEditor ? updateEnquiry({ data: { ...fields, id: enquiryEditor.id, expectedUpdatedAt: enquiryEditor.updated_at } }) : createEnquiry({ data: fields });
    },
    onSuccess: async () => { await refreshTaskViews(queryClient, firmId); await refresh(); setEnquiryEditor(undefined); toast.success(enquiryEditor ? 'Enquiry updated.' : 'Enquiry recorded.'); },
    onError: async (error) => { toast.error(error.message); await refresh(); },
  });

  const convertMutation = useMutation({
    mutationFn: () => {
      if (!convertTarget) throw new Error('Choose an enquiry first.');
      return convertEnquiryFn({ data: {
        firmId, enquiryId: convertTarget.id,
        client: convertMode === 'link'
          ? { mode: 'link' as const, clientId: convertClientId }
          : { mode: 'create' as const, name: convertName, email: convertTarget.email ?? '', phone: convertTarget.phone ?? '', clientType: convertType },
        matter: convertOpenMatter ? { title: convertMatterTitle, practiceArea: convertTarget.practice_area ?? '' } : undefined,
      } });
    },
    onSuccess: async result => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId] });
      setConvertTarget(null);
      setSelectedClientId(result.clientId);
      toast.success(result.alreadyLinked ? 'Enquiry was already linked to this client.' : result.matterId ? 'Enquiry converted and matter opened.' : 'Enquiry converted to client.');
    },
    onError: error => toast.error(error.message),
  });
  const openConvert = (row: EnquiryRecord) => {
    setConvertName(row.name); setConvertType('individual'); setConvertClientId(''); setConversionSearch(''); setConversionLookup(''); setChosenConversionClient(null); setConvertOpenMatter(false);
    setConvertMatterTitle(row.practice_area ? `${row.name} — ${row.practice_area}` : row.name);
    setConvertMode('create'); setConvertTarget(row);
  };
  const convertCandidates = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; email: string | null }>();
    if (chosenConversionClient) seen.set(chosenConversionClient.id, chosenConversionClient);
    for (const match of (matchesCurrentContact ? contactMatches.data?.clients : undefined) ?? []) seen.set(match.id, match);
    for (const client of conversionClientsQuery.data?.pages.flat() ?? []) seen.set(client.id, client);
    return Array.from(seen.values());
  }, [contactMatches.data, conversionClientsQuery.data, chosenConversionClient, matchesCurrentContact]);
  const matchedClientIds = new Set(((matchesCurrentContact ? contactMatches.data?.clients : undefined) ?? []).map(match => match.id));
  const openNewClient = () => {
    setReturnToClientId(null);
    setClientName(''); setClientEmail(''); setClientPhone(''); setClientType('individual'); setClientStatus('active'); setClientEditor(null);
  };
  const openClient = (row: ClientRecord) => {
    setReturnToClientId(null);
    setClientName(row.name); setClientEmail(row.email ?? ''); setClientPhone(row.phone ?? ''); setClientType(row.client_type); setClientStatus(row.status); setClientEditor(row);
  };
  const openNewEnquiry = () => {
    setEnquiryNoteDraft(''); setActivityChannel('internal_note'); setActivityDirection('outgoing'); setActivityOutcome('not_applicable'); setActivityOccurred('');
    setPreferredContact('unspecified'); setJurisdiction(''); setKeyDate(''); setQualification('unassessed'); setQualificationNotes('');
    setEnquiryName(''); setEnquiryEmail(''); setEnquiryPhone(''); setPracticeArea(''); setEnquiryMessage(''); setEnquiryStatus('new'); setEnquiryLeadSource('other'); setEnquiryReferralDetails(''); setEnquiryUrgency('normal'); setEnquiryConflictStatus('not_started'); setEnquiryConsultationAt(''); setEnquiryPipelineId(''); setEnquiryAssigneeId(userId ?? ''); setEnquiryEditor(null);
  };
  const cancelClientEdit = () => {
    setClientEditor(undefined);
    if (returnToClientId) { setSelectedClientId(returnToClientId); setReturnToClientId(null); }
  };
  const submitClient = (event: FormEvent) => { event.preventDefault(); clientMutation.mutate(); };
  const submitEnquiry = (event: FormEvent) => { event.preventDefault(); enquiryMutation.mutate(); };

  if (!firm) return <FirmOnboarding />;
  const filtersApplied = [statusFilter, ...(tab === 'clients' ? [clientTypeFilter] :
    [practiceAreaFilter || 'all', urgencyFilter, conflictFilter, enquiryOwnerFilter, sourceFilter, stageFilter, qualificationFilter, reviewDueFilter ? 'review' : 'all'])].filter(value => value !== 'all').length;
  const clearFilters = () => {
    setSearch(''); setClientStatusFilter('all'); setEnquiryStatusFilter('all'); setClientTypeFilter('all'); setPracticeAreaFilter('');
    setUrgencyFilter('all'); setConflictFilter('all'); setEnquiryOwnerFilter('all'); setStageFilter('all'); setSourceFilter('all'); setEnquiryView('all'); setQualificationFilter('all'); setReviewDueFilter(false);
  };
  const stageTiming = (row: EnquiryRecord) => {
    if (!row.stage_entered_at) return { label: 'Stage entry date unknown', overdue: false };
    const age = getEnquiryAge(row.stage_entered_at, enquiryNow);
    const stage = selectedPipeline?.crm_pipeline_stages.find(item => item.id === row.pipeline_stage_id);
    const overdue = !!stage?.target_days && stage.stage_type === 'active' && age.hours !== null && age.hours >= stage.target_days * 24;
    return { label: age.hours === 0 ? 'Just entered stage' : age.label + ' in stage', overdue };
  };
  const stageName = (row: EnquiryRecord) => selectedPipeline?.crm_pipeline_stages.find(stage => stage.id === row.pipeline_stage_id)?.name ?? 'Unassigned stage';
  const ownerName = (row: EnquiryRecord) => crmAssignees.find(member => member.user_id === row.assigned_to)?.full_name || crmAssignees.find(member => member.user_id === row.assigned_to)?.email || (row.assigned_to ? 'Firm member' : 'Unassigned');
  const followUpLabel = (row: EnquiryRecord) => getCrmFollowUpLabel(row.next_follow_up?.[0], enquiryNow, zone);
  const startFollowUp = (row: EnquiryRecord) => {
    setFollowUpEnquiry(row); setFollowUpDue(''); setFollowUpTitle('Follow up enquiry: ' + row.name);
    setFollowUpAssignee(row.assigned_to && crmAssignees.some(member => member.user_id === row.assigned_to) ? row.assigned_to : userId ?? '');
  };
  if (selectedClientId) {
    return <ClientProfile key={selectedClientId} clientId={selectedClientId} backLabel={tab === 'enquiries' ? 'Back to enquiries' : 'Back to clients'} onBack={() => setSelectedClientId(null)} onEdit={client => { setSelectedClientId(null); openClient(client); setReturnToClientId(client.id); }} />;
  }

  return (
    <>
      <PageHeading eyebrow="CLIENT RELATIONSHIPS" title="Clients & enquiries">
        {tab === 'clients' && <><Button size="sm" variant="outline" onClick={() => setDuplicateReviewOpen(true)}>Review duplicates</Button><Button size="sm" onClick={openNewClient}><Plus size={15}/> Add client</Button></>}
        {tab === 'enquiries' && <Button size="sm" onClick={openNewEnquiry}><Plus size={15}/> Log enquiry</Button>}
      </PageHeading>

      <div className="crm-tabs" role="group" aria-label="CRM sections">
        <Button size="sm" variant={tab === 'enquiries' ? 'default' : 'outline'} aria-pressed={tab === 'enquiries'} onClick={() => { if (tab !== 'enquiries') { setTab('enquiries'); setSearch(''); } }}>Enquiries</Button>
        <Button size="sm" variant={tab === 'clients' ? 'default' : 'outline'} aria-pressed={tab === 'clients'} onClick={() => { if (tab !== 'clients') { setTab('clients'); setSearch(''); } }}>Clients</Button>
        <Button size="sm" variant={tab === 'insights' ? 'default' : 'outline'} aria-pressed={tab === 'insights'} onClick={() => setTab('insights')}>Insights</Button>
        <Button size="sm" variant={tab === 'conflicts' ? 'default' : 'outline'} aria-pressed={tab === 'conflicts'} onClick={() => setTab('conflicts')}>Conflict check</Button>
        {role === 'owner' && <Button size="sm" variant={tab === 'pipelines' ? 'default' : 'outline'} aria-pressed={tab === 'pipelines'} onClick={() => setTab('pipelines')}><Settings2 size={14}/> Pipelines</Button>}
      </div>
      {tab === 'pipelines' ? <CrmPipelineSettings firmId={firm.id}/> : tab === 'insights' ? <>
        <div className="mb-4"><label>Pipeline <select className="select-field" value={selectedPipeline?.id ?? ''} onChange={event => { setSelectedPipelineId(event.target.value); setStageFilter('all'); }}>{pipelines.map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}{!pipeline.is_active ? ' (Archived)' : ''}</option>)}</select></label></div>
        {selectedPipeline ? <CrmInsights firmId={firmId} pipelineId={selectedPipeline.id} pipelineName={selectedPipeline.name} onStage={id => { clearFilters(); setStageFilter(id); setTab('enquiries'); }}/>: <p className="muted-copy">Choose an active pipeline to see insights.</p>}
      </> : tab === 'conflicts' ? <ConflictCheck onOpenClient={id => { setTab('clients'); setSelectedClientId(id); }}/> : <>
      <div className="filter-bar crm-filters">
        <div className="directory-search"><Search size={14}/><input className="field" aria-label="Search CRM" maxLength={200} placeholder={tab === 'clients' ? 'Search clients by name, email or phone…' : 'Search enquiries…'} value={search} onChange={(event) => setSearch(event.target.value)}/>{search && <button type="button" className="crm-search-clear" aria-label="Clear search" onClick={() => setSearch('')}><X size={14}/></button>}</div>
        {tab === 'enquiries' && <select className="select-field" aria-label="Select enquiry pipeline" value={selectedPipeline?.id ?? ''} onChange={event => { setSelectedPipelineId(event.target.value); setStageFilter('all'); }}>
          {pipelines.map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}{pipeline.is_default ? ' (Default)' : ''}{!pipeline.is_active ? ' (Archived)' : ''}</option>)}
          {!pipelines.length && <option value="">No pipelines</option>}
        </select>}
        <Button size="sm" variant="outline" onClick={() => { setSavedViewName(''); setSavedViewsOpen(true); }}>Saved views</Button>
        <Button size="sm" variant="outline" className="crm-filter-toggle" aria-expanded={showFilters}
          aria-controls="intake-filters" onClick={() => setShowFilters(value => !value)}>
          Filters &amp; sort{filtersApplied ? ' (' + filtersApplied + ')' : ''}
        </Button>
        <div id="intake-filters" data-open={showFilters}>
        <select className="select-field" aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          {(tab === 'clients' ? ['active','inactive'] : ['new','contacted','consultation_booked','converted','declined']).map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}
        </select>
        {tab === 'enquiries' && <input className="field" aria-label="Filter enquiries by practice area" placeholder="Practice area (contains)" maxLength={120} value={practiceAreaFilter} onChange={event => setPracticeAreaFilter(event.target.value)}/>}
        {tab === 'enquiries' && <>
          <select className="select-field" aria-label="Filter enquiries by priority" value={urgencyFilter} onChange={event => setUrgencyFilter(event.target.value)}>
            <option value="all">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
          </select>
          <select className="select-field" aria-label="Filter enquiries by conflict check" value={conflictFilter} onChange={event => setConflictFilter(event.target.value)}>
            <option value="all">All conflict checks</option><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="potential_conflict">Potential conflict</option><option value="conflict">Conflict identified</option><option value="clear">Clear</option>
          </select>
          <select className="select-field" aria-label="Filter enquiries by owner" value={enquiryOwnerFilter} onChange={event => setEnquiryOwnerFilter(event.target.value)}>
            <option value="all">All owners</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option>
            {crmAssignees.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}
          </select>
          <select className="select-field" aria-label="Filter enquiries by stage" value={stageFilter} onChange={event => setStageFilter(event.target.value)}><option value="all">All stages</option>{selectedPipeline?.crm_pipeline_stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select>
          <select className="select-field" aria-label="Filter enquiries by qualification" value={qualificationFilter} onChange={event => setQualificationFilter(event.target.value as typeof qualificationFilter)}>{['all','unassessed','needs_information','qualified','not_suitable'].map(value => <option key={value} value={value}>{value === 'all' ? 'All qualification outcomes' : titleCase(value)}</option>)}</select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reviewDueFilter} onChange={event => setReviewDueFilter(event.target.checked)}/> Hold review due</label>
          <select className="select-field" aria-label="Filter enquiries by source" value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}><option value="all">All sources</option>{['website','phone','email','referral','repeat_client','walk_in','other'].map(source => <option key={source} value={source}>{titleCase(source)}</option>)}</select>
          <select className="select-field" aria-label="Sort enquiries" value={enquirySort} onChange={event => setEnquirySort(event.target.value as typeof enquirySort)}><option value="oldest">Oldest first</option><option value="recent">Newest first</option><option value="name_asc">Name A–Z</option><option value="name_desc">Name Z–A</option><option value="consultation">Consultation date</option></select>
        </>}
        {tab === 'clients' && <>
          <select className="select-field" aria-label="Filter by client type" value={clientTypeFilter} onChange={event => setClientTypeFilter(event.target.value)}>
            <option value="all">All client types</option><option value="individual">Individuals</option><option value="business">Businesses</option>
          </select>
          <select className="select-field" aria-label="Sort clients" value={clientSort} onChange={event => setClientSort(event.target.value as typeof clientSort)}>
            <option value="recent">Newest first</option><option value="oldest">Oldest first</option><option value="name_asc">Name A–Z</option><option value="name_desc">Name Z–A</option>
          </select>
        </>}
        </div>
        <div className="heading-actions">
          <Button size="sm" variant="outline" onClick={exportCurrentRecords} disabled={searchPending || query.isPending || query.isError || (tab === 'clients' ? visibleClients.length === 0 : visibleEnquiries.length === 0)}><Download size={14}/> Export loaded CSV</Button>
        </div>
      </div>
      {tab === 'enquiries' && <div className="flex flex-wrap items-center justify-between gap-3 my-3">
        <div className="crm-enquiry-quick-views" role="group" aria-label="Enquiry quick views">
          {([['all','All enquiries'],['open','Open'],['follow_up','Follow-ups due'],['stale','Received 2+ days ago'],['consultations','Upcoming consultations'],['closed','Closed']] as const).map(([value, label]) =>
            <Button key={value} size="sm" variant={enquiryView === value ? 'default' : 'outline'} aria-pressed={enquiryView === value} onClick={() => setEnquiryView(value)}>{label}{quickCounts.data && <span className="crm-quick-count" title="Total in selected pipeline, before additional filters">{quickCounts.data[value]}</span>}</Button>)}
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Enquiry layout">
          <Button size="sm" variant={enquiryLayout === 'board' ? 'default' : 'outline'} aria-pressed={enquiryLayout === 'board'} onClick={() => setEnquiryLayout('board')}><LayoutGrid size={14}/> Board</Button>
          <Button size="sm" variant={enquiryLayout === 'list' ? 'default' : 'outline'} aria-pressed={enquiryLayout === 'list'} onClick={() => setEnquiryLayout('list')}><List size={14}/> List</Button>
          {enquiryLayout === 'board' && <Button size="sm" variant="ghost" aria-pressed={wrapStages} onClick={() => setWrapStages(value => !value)}>{wrapStages ? 'One row' : 'Fit stages'}</Button>}
        </div>
      </div>}
      {(!query.isPending && !query.error) && <div className="crm-register-meta" aria-live="polite">
        <span>{searchPending ? 'Searching…' : `${tab === 'clients' ? visibleClients.length : visibleEnquiries.length} loaded of ${registerTotal} matching records`}</span>
        {tab === 'enquiries' && quickCounts.data && <span>Quick-view totals cover the entire pipeline</span>}{tab === 'enquiries' && enquiryLayout === 'board' && <span>Stage counts show loaded cards</span>}
        {(search || filtersApplied > 0 || (tab === 'enquiries' && enquiryView !== 'all')) && <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>}
      </div>}
      {tab === 'enquiries' && pipelinesQuery.isError ? <div className="notice-band" role="alert">{pipelinesQuery.error.message}<Button size="sm" variant="outline" onClick={() => pipelinesQuery.refetch()}>Retry</Button></div> : tab === 'enquiries' && !pipelinesQuery.isPending && !selectedPipeline ? <div className="empty-state"><Inbox className="mx-auto"/><h2>No active pipeline</h2><p>Ask a firm owner to configure an active enquiry pipeline.</p>{role === 'owner' && <Button size="sm" onClick={() => setTab('pipelines')}>Configure pipelines</Button>}</div> : searchPending || query.isPending ? <p role="status">Loading CRM records…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}<Button size="sm" variant="outline" onClick={() => query.refetch()}>Retry</Button></div> : tab === 'clients' ? (
        visibleClients.length ? <div className="table-wrap record-directory"><table className="data-table"><thead><tr><th>Client</th><th>Type</th><th>Status</th><th>Phone</th><th>Added</th><th/></tr></thead><tbody>
          {visibleClients.map((row) => <tr key={row.id}><td><button type="button" className="table-name crm-client-open" onClick={() => setSelectedClientId(row.id)}>{row.name}</button><div className="table-subtext">{row.email ? <a className="text-primary hover:underline" href={`mailto:${row.email}`}>{row.email}</a> : 'No email recorded'}</div></td><td data-label="Type">{titleCase(row.client_type)}</td><td data-label="Status"><Status value={titleCase(row.status)}/></td><td data-label="Phone">{row.phone ? <a className="text-primary hover:underline" href={`tel:${row.phone.replace(/[^+\d]/g, '')}`}>{row.phone}</a> : '—'}</td><td data-label="Added" className="mono text-muted-foreground">{dateLabel(row.created_at)}</td><td><Button variant="ghost" size="icon" aria-label={`View ${row.name}`} onClick={() => setSelectedClientId(row.id)}><Eye size={15}/></Button><Button variant="ghost" size="icon" aria-label="Edit client" onClick={() => openClient(row)}><Pencil size={15}/></Button></td></tr>)}
        </tbody></table></div>
        : <div className="empty-state"><Users className="mx-auto"/><h2>{search || filtersApplied > 0 ? 'No matching clients' : 'No clients yet'}</h2>{search || filtersApplied > 0 ? <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button> : <Button size="sm" onClick={openNewClient}><Plus size={15}/> Add client</Button>}</div>
      ) : !visibleEnquiries.length ? (
        <div className="empty-state"><Inbox className="mx-auto"/><h2>{search || filtersApplied || enquiryView !== 'all' ? 'No matching enquiries' : 'No enquiries in this pipeline'}</h2>{search || filtersApplied || enquiryView !== 'all' ? <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button> : <Button size="sm" onClick={openNewEnquiry}><Plus size={15}/> Log enquiry</Button>}</div>
      ) : enquiryLayout === 'list' ? (
        <div className="table-wrap record-directory"><table className="data-table"><thead><tr><th>Enquiry</th><th>Stage / priority</th><th>Owner</th><th>Next follow-up</th><th>Conflict</th><th>Received</th><th>Actions</th></tr></thead><tbody>
          {visibleEnquiries.map(row => <tr key={row.id}>
            <td><button type="button" className="table-name crm-client-open" onClick={() => openEnquiry(row)}>{row.name}</button><div className="table-subtext">{row.practice_area || 'Practice area not specified'} · {titleCase(row.lead_source)}</div><div className="table-subtext">{row.email || row.phone || 'No contact details'}</div>{row.qualification_status && <div className="table-subtext">{titleCase(row.qualification_status)}</div>}</td>
            <td data-label="Stage / priority"><p>{stageName(row)}</p><div className={stageTiming(row).overdue ? 'text-xs font-medium text-destructive' : 'table-subtext'}>{stageTiming(row).label}{stageTiming(row).overdue ? ' · target exceeded' : ''}</div>{row.review_at && <div className="table-subtext">Review: {new Date(row.review_at).toLocaleString('en-AU', { timeZone: zone })}</div>}<span className={row.urgency === 'urgent' ? 'text-destructive font-medium' : 'text-muted-foreground'}>{titleCase(row.urgency)} priority</span></td>
            <td data-label="Owner">{ownerName(row)}</td>
            <td data-label="Next follow-up"><span className={followUpLabel(row).due ? 'text-destructive font-medium' : 'text-muted-foreground'}>{followUpLabel(row).label}</span>{row.consultation_at && <div className="table-subtext">Consultation: {new Date(row.consultation_at).toLocaleString('en-AU', { timeZone: zone })}</div>}</td>
            <td data-label="Conflict"><span className={['conflict','potential_conflict'].includes(row.conflict_check_status) ? 'text-destructive font-medium' : ''}>{titleCase(row.conflict_check_status)}</span></td>
            <td data-label="Received">{dateLabel(row.created_at)}</td>
            <td><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => openEnquiry(row)}>Open</Button><Button size="sm" variant="ghost" onClick={() => startFollowUp(row)}><ListTodo size={13}/> Task</Button>{row.client_id ? <Button size="sm" variant="ghost" onClick={() => setSelectedClientId(row.client_id)}>Client</Button> : !['converted','declined'].includes(row.status) && <Button size="sm" variant="ghost" onClick={() => openConvert(row)}>Convert</Button>}</div>
              <label className="sr-only" htmlFor={'move-enquiry-' + row.id}>Move {row.name}</label><select id={'move-enquiry-' + row.id} aria-label={'Move ' + row.name + ' to another stage'} className="select-field mt-1 w-full" value={row.pipeline_stage_id} disabled={moveStageMutation.isPending} onChange={event => requestStageMove(row, event.target.value)}>{selectedPipeline?.crm_pipeline_stages.map(stage => <option key={stage.id} value={stage.id} disabled={stage.id !== row.pipeline_stage_id && (row.status === 'converted' ? stage.stage_type !== 'won' : stage.stage_type === 'won')}>{stage.name}</option>)}</select>
            </td>
          </tr>)}
        </tbody></table></div>
      ) : (
        <div className="intake-board" data-wrap={wrapStages} aria-label="Enquiry pipeline" role="region" tabIndex={0}>
          {(selectedPipeline?.crm_pipeline_stages ?? []).map(stage => {
            const stageRows = visibleEnquiries.filter(row => row.pipeline_id === selectedPipeline?.id && row.pipeline_stage_id === stage.id);
            return <section key={stage.id} className="rounded-md border bg-card min-w-0">
              <header className="p-3 border-b bg-muted/40"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-sm flex items-center gap-2"><span aria-hidden="true" className={"inline-block h-2 w-2 rounded-full " + pipelineStageDotClass(stage.colour)}/>{stage.name}</h2><span className="text-xs tabular-nums text-muted-foreground">{stageRows.length}</span></div><p className="text-xs text-muted-foreground mt-1">{stage.description || titleCase(stage.stage_type)}{stage.target_days ? ' · target ' + stage.target_days + ' days' : ''}</p></header>
              <div className="p-2 space-y-2 min-h-24">
                {stageRows.map(row => <article key={row.id} className="rounded border bg-background p-3 space-y-2">
                  <button type="button" className="font-medium text-left hover:underline" onClick={() => openEnquiry(row)}>{row.name}</button>
                  <p className="text-xs text-muted-foreground">{row.practice_area || 'Practice area not specified'}</p>
                  <p className="text-xs text-muted-foreground">Owner: {ownerName(row)}</p>{row.qualification_status && row.qualification_status !== 'unassessed' && <p className="text-xs text-muted-foreground">Qualification: {titleCase(row.qualification_status)}</p>}
                  <p className={stageTiming(row).overdue ? 'text-xs text-destructive font-medium' : 'text-xs text-muted-foreground'}>{stageTiming(row).label}{stageTiming(row).overdue ? ' · target exceeded' : ''}</p>
                  {row.review_at && <p className={Date.parse(row.review_at) <= enquiryNow ? 'text-xs text-destructive font-medium' : 'text-xs text-muted-foreground'}>Review: {new Date(row.review_at).toLocaleString('en-AU', { timeZone: zone })}</p>}
                  <div className="flex flex-wrap gap-1 text-xs"><span className="rounded bg-muted px-2 py-1">{titleCase(row.lead_source || 'other')}</span><span className={row.urgency === 'urgent' ? 'rounded bg-destructive/10 text-destructive px-2 py-1 font-medium' : row.urgency === 'high' ? 'rounded bg-muted px-2 py-1 font-medium' : 'rounded bg-muted px-2 py-1'}>{titleCase(row.urgency || 'normal')} priority</span><span className="rounded bg-muted px-2 py-1">Conflict: {titleCase(row.conflict_check_status || 'not_started')}</span></div>
                  <p className={followUpLabel(row).due ? 'text-xs text-destructive font-medium' : 'text-xs text-muted-foreground'}><ListTodo size={13} className="inline mr-1"/>{followUpLabel(row).label}</p>
                   {row.consultation_at && <p className="text-xs text-muted-foreground">Consultation: {new Date(row.consultation_at).toLocaleString('en-AU', { timeZone: zone })}</p>}
                  <p className="text-xs text-muted-foreground">{row.email || 'No email'}{row.phone ? ' · ' + row.phone : ''}</p>
                  <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Received {enquiryAge(row.created_at).label}</span>{role === 'owner' && <Button size="sm" variant="ghost" onClick={() => setHistoryEnquiry(row)}><History size={13}/> History</Button>}</div>
                  <details className="stage-controls">
                    <summary>Assign or move</summary>
                  <label className="block text-xs text-muted-foreground">Assigned to<select className="select-field mt-1 w-full" aria-label={'Assign ' + row.name + ' to a firm member'} value={row.assigned_to ?? ''} disabled={changeEnquiryOwnerMutation.isPending} onChange={event => changeEnquiryOwnerMutation.mutate({ row, assignedTo: event.target.value })}>
                    <option value="">Unassigned</option>
                    {crmAssignees.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}
                  </select></label>
                  <label className="block text-xs text-muted-foreground">Move to stage<select className="select-field mt-1 w-full" aria-label={'Move ' + row.name + ' to another stage'} value={row.pipeline_stage_id} disabled={moveStageMutation.isPending} onChange={event => requestStageMove(row, event.target.value)}>{(selectedPipeline?.crm_pipeline_stages ?? []).map(option => <option key={option.id} value={option.id} disabled={option.id !== row.pipeline_stage_id && (row.status === 'converted' ? option.stage_type !== 'won' : option.stage_type === 'won')}>{option.name}</option>)}</select></label>
                  </details>
                  <div className="flex flex-wrap gap-1">{row.client_id && <Button size="sm" variant="outline" onClick={() => setSelectedClientId(row.client_id)}><Eye size={13}/> Open client</Button>}{row.status === 'new' && <Button size="sm" variant="outline" disabled={markContactedMutation.isPending} onClick={() => markContactedMutation.mutate(row)}>Mark contacted</Button>}{!['converted','declined'].includes(row.status) && <Button size="sm" variant="outline" onClick={() => openConvert(row)}><UserCheck size={13}/> Convert</Button>}<Button size="sm" variant="outline" onClick={() => startFollowUp(row)}><ListTodo size={13}/> Follow up</Button></div>
                </article>)}
                {!stageRows.length && <p className="text-xs text-muted-foreground text-center py-5">No enquiries in this stage.</p>}
              </div>
            </section>;
          })}
        </div>
      )}
      {query.hasNextPage && !searchPending && !query.isError && <div className="live-records-pagination" aria-live="polite"><span>{tab === 'clients' ? visibleClients.length : visibleEnquiries.length} of {registerTotal} records loaded</span><Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load more records'}</Button></div>}

      </>}

      {duplicateReviewOpen && <ClientDuplicateReview firmId={firmId} onClose={() => setDuplicateReviewOpen(false)} onOpenClient={id => { setDuplicateReviewOpen(false); setSelectedClientId(id); }}/>}
      {savedViewsOpen && <Modal title="Your saved views" onClose={() => setSavedViewsOpen(false)}>
        <div className="space-y-4"><p className="muted-copy">Save filters, sort and layout for this register. Views are private to your account and firm. Search text is never saved.</p>
          {savedViews.isPending ? <p role="status">Loading saved views…</p> : savedViews.error ? <p role="alert" className="text-destructive text-sm">{savedViews.error.message}</p> : savedViews.data?.length ? <ul className="space-y-2">{savedViews.data.map(view => <li key={view.id} className="flex items-center gap-2 border rounded p-2"><Button variant="ghost" className="flex-1 justify-start" onClick={() => applySavedView(view.filters)}>{view.name}</Button><Button variant="ghost" size="icon" aria-label={'Delete saved view ' + view.name} disabled={deleteViewMutation.isPending} onClick={() => deleteViewMutation.mutate(view.id)}><Trash2 size={14}/></Button></li>)}</ul> : <p className="muted-copy">No saved views yet.</p>}
          <form className="form-stack" onSubmit={event => { event.preventDefault(); saveViewMutation.mutate(); }}><label>New view name<input className="field" value={savedViewName} maxLength={80} required onChange={event => setSavedViewName(event.target.value)} placeholder="e.g. My urgent follow-ups"/></label><Button type="submit" disabled={!savedViewName.trim() || saveViewMutation.isPending || (tab === 'enquiries' && !selectedPipeline)}>{saveViewMutation.isPending ? 'Saving…' : 'Save current view'}</Button></form>
        </div>
      </Modal>}
      {stageMove && <Modal title={'Move to ' + stageMove.stage.name} onClose={() => { if (!moveStageMutation.isPending) setStageMove(null); }}>
        <form className="form-stack" onSubmit={event => {
          event.preventDefault();
          try {
            moveStageMutation.mutate({ row: stageMove.row, stageId: stageMove.stage.id, reason: moveReason, ...(moveReview ? { reviewAt: deadlineInstant(moveReview, zone) } : {}) });
          } catch (error) { toast.error(error instanceof Error ? error.message : 'Invalid review date.'); }
        }}>
          <p className="text-sm">{stageMove.row.name}</p>
          {!!stageMove.stage.required_fields?.length && <div className="rounded border p-3"><p className="font-medium text-sm">Required before entry</p><ul className="list-disc pl-5 text-sm">{stageMove.stage.required_fields.map(key => <li key={key}>{stageRequirements.find(([value]) => value === key)?.[1] ?? key}</li>)}</ul><p className="muted-copy mt-1">If any information is missing, open the enquiry and complete it first.</p></div>}
          {['lost','on_hold'].includes(stageMove.stage.stage_type) && <label>{stageMove.stage.stage_type === 'lost' ? 'Reason for not proceeding' : 'Reason for putting on hold'}<textarea className="field" required rows={3} maxLength={1000} value={moveReason} onChange={event => setMoveReason(event.target.value)}/></label>}
          {stageMove.stage.stage_type === 'on_hold' && <label>Review date and time ({zone})<input className="field" type="datetime-local" required value={moveReview} onChange={event => setMoveReview(event.target.value)}/></label>}
          <div className="heading-actions"><Button type="button" variant="outline" disabled={moveStageMutation.isPending} onClick={() => setStageMove(null)}>Cancel</Button><Button type="submit" disabled={moveStageMutation.isPending}>{moveStageMutation.isPending ? 'Moving…' : 'Move enquiry'}</Button></div>
        </form>
      </Modal>}
      {historyEnquiry && <Modal title={`Enquiry history · ${historyEnquiry.name}`} onClose={() => setHistoryEnquiry(null)} wide>
        
        <p className="muted-copy mb-4">{historyEvents.length} of {historyTotal} audit records loaded</p>
        {historyQuery.isPending ? <p role="status">Loading enquiry history…</p> : historyQuery.error && historyEvents.length === 0 ? <p role="alert">{historyQuery.error.message}<Button size="sm" variant="outline" onClick={() => historyQuery.refetch()}>Retry</Button></p> : historyEvents.length ? <ol className="space-y-4">
          {historyEvents.map(event => {
            const before = event.old_data && typeof event.old_data === 'object' && !Array.isArray(event.old_data) ? event.old_data as Record<string, unknown> : null;
            const after = event.new_data && typeof event.new_data === 'object' && !Array.isArray(event.new_data) ? event.new_data as Record<string, unknown> : null;
            const fields = ['name', 'email', 'phone', 'practice_area', 'message', 'status', 'client_id', 'lead_source', 'referral_details', 'urgency', 'conflict_check_status', 'consultation_at', 'pipeline_id', 'pipeline_stage_id'] as const;
            const changed = before && after ? fields.filter(field => before[field] !== after[field]) : [];
            const changedLabels = changed.map(field => field === 'pipeline_id' ? 'pipeline' : field === 'pipeline_stage_id' ? 'pipeline stage' : field === 'client_id' ? 'linked client' : field.replaceAll('_', ' '));
            const oldStatus = before?.['status'];
            const newStatus = after?.['status'];
            const resolveStage = (pipelineId: unknown, stageId: unknown) => {
              const pipeline = pipelines.find(item => item.id === pipelineId);
              const stage = pipeline?.crm_pipeline_stages.find(item => item.id === stageId);
              return stage ? pipeline!.name + ' · ' + stage.name : 'Previous stage';
            };
            const stageChanged = before?.['pipeline_stage_id'] !== after?.['pipeline_stage_id'] || before?.['pipeline_id'] !== after?.['pipeline_id'];
            return <li key={event.id} className="border-b pb-4">
              <div className="flex items-center justify-between gap-3"><strong className="capitalize">{event.action === 'insert' ? 'Enquiry created' : event.action === 'update' ? 'Enquiry updated' : 'Enquiry deleted'}</strong><time className="muted-copy">{new Date(event.created_at).toLocaleString('en-AU')}</time></div>
              <p className="muted-copy mt-1">{event.actor_id === userId ? 'You' : event.actor_id ? 'Firm member' : 'System / unknown'} · {event.action === 'update' ? (changedLabels.length ? `Changed: ${changedLabels.join(', ')}` : 'Record saved without detectable field changes') : event.action === 'insert' ? 'Initial record saved' : 'Record removed'}</p>
              {stageChanged && before && after && <p className="mt-2 text-sm">Pipeline stage: {resolveStage(before['pipeline_id'], before['pipeline_stage_id'])} → {resolveStage(after['pipeline_id'], after['pipeline_stage_id'])}</p>}
              {oldStatus !== undefined && newStatus !== undefined && oldStatus !== newStatus && <p className="mt-1 text-sm">Status: {titleCase(String(oldStatus))} → {titleCase(String(newStatus))}</p>}
            </li>;
          })}
        </ol> : <p className="muted-copy">No audit events were found for this enquiry.</p>}
        {historyQuery.error && historyEvents.length > 0 && <p role="alert" className="notice-band">{historyQuery.error.message}</p>}
        {historyQuery.hasNextPage && <div className="heading-actions mt-4"><Button size="sm" variant="outline" disabled={historyQuery.isFetchingNextPage} onClick={() => historyQuery.fetchNextPage()}>{historyQuery.isFetchingNextPage ? 'Loading…' : 'Load older history'}</Button></div>}
        <div className="heading-actions mt-5"><Button variant="outline" onClick={() => setHistoryEnquiry(null)}>Close</Button></div>
      </Modal>}
      {convertTarget && <Modal title={`Convert enquiry · ${convertTarget.name}`} onClose={() => setConvertTarget(null)} wide>
        <form className="form-stack" onSubmit={event => { event.preventDefault(); if (convertTarget.conflict_check_status === 'clear') convertMutation.mutate(); }}>
          <div className="notice-band" role="status">
            <strong>Conflict check · {titleCase(convertTarget.conflict_check_status || 'not_started')}</strong>
            {convertTarget.conflict_check_status !== 'clear' && <p>Record a clear conflict check before converting. <Button type="button" variant="outline" onClick={() => { openEnquiry(convertTarget); setConvertTarget(null); }}>Review enquiry</Button></p>}
          </div>
          {matchedClientIds.size > 0 && <div className="notice-band" role="status"><strong>Existing client found</strong><p>{matchedClientIds.size === 1 ? 'A client shares' : 'Clients share'} this enquirer’s email or phone. Link to the existing record unless this is genuinely a different person.</p></div>}
          <fieldset className="form-stack">
            <legend>Client record</legend>
            <label><input type="radio" name="convert-mode" checked={convertMode === 'create'} onChange={() => setConvertMode('create')}/> Create a new client</label>
            <label><input type="radio" name="convert-mode" checked={convertMode === 'link'} onChange={() => { setConvertMode('link'); if (!convertClientId) { const match = convertCandidates.find(client => matchedClientIds.has(client.id)); if (match) { setConvertClientId(match.id); setChosenConversionClient(match); } } }}/> Link to an existing client</label>
          </fieldset>
          {convertMode === 'create' ? <>
            <label>Client name<input className="field" required maxLength={200} value={convertName} onChange={event => setConvertName(event.target.value)}/></label>
            <label>Client type<select className="select-field" value={convertType} onChange={event => setConvertType(event.target.value as 'individual' | 'business')}><option value="individual">Individual</option><option value="business">Business</option></select></label>
            <p className="muted-copy">Email {convertTarget.email || 'not recorded'} · Phone {convertTarget.phone || 'not recorded'} are copied from the enquiry.</p>
          </> : <div className="form-stack"><label>Find existing client<input className="field" maxLength={200} value={conversionSearch} onChange={event => setConversionSearch(event.target.value)} placeholder="Search by name, email or phone"/></label><label>Existing client<select className="select-field" required value={convertClientId} onChange={event => { setConvertClientId(event.target.value); setChosenConversionClient(convertCandidates.find(client => client.id === event.target.value) ?? null); }}><option value="">Select a client…</option>{convertCandidates.map(client => <option key={client.id} value={client.id}>{client.name}{matchedClientIds.has(client.id) ? ' (matches contact details)' : ''}{client.email ? ` · ${client.email}` : ''}</option>)}</select></label>{conversionClientsQuery.isPending || conversionLookup !== conversionSearch.trim() ? <p role="status" className="muted-copy">Searching clients…</p> : conversionClientsQuery.isError ? <p role="alert" className="text-destructive">{conversionClientsQuery.error.message}</p> : conversionClientsQuery.hasNextPage ? <Button type="button" size="sm" variant="outline" disabled={conversionClientsQuery.isFetchingNextPage} onClick={() => conversionClientsQuery.fetchNextPage()}>Load more clients</Button> : !convertCandidates.length ? <p className="muted-copy">No matching clients.</p> : null}</div>}
          <label><input type="checkbox" checked={convertOpenMatter} disabled={role === 'staff'} onChange={event => setConvertOpenMatter(event.target.checked)}/> Open a matter now{role === 'staff' ? ' (owners and solicitors only)' : ''}</label>
          {convertOpenMatter && <label>Matter title<input className="field" required maxLength={200} value={convertMatterTitle} onChange={event => setConvertMatterTitle(event.target.value)}/></label>}
          <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setConvertTarget(null)}>Cancel</Button><Button type="submit" disabled={convertTarget.conflict_check_status !== 'clear' || convertMutation.isPending || (convertMode === 'link' && !convertClientId)}>{convertMutation.isPending ? 'Converting…' : 'Convert enquiry'}</Button></div>
        </form>
      </Modal>}
      {clientEditor !== undefined && <Modal title={clientEditor ? 'Edit client' : 'Add client'} onClose={cancelClientEdit}>
        <form className="form-stack" onSubmit={submitClient}>
          <label>Full name / business name<input className="field" required maxLength={200} value={clientName} onChange={(event) => setClientName(event.target.value)}/></label>
          <label>Email address<input className="field" type="email" maxLength={254} value={clientEmail} onChange={(event) => setClientEmail(event.target.value)}/></label>
          <label>Phone number<input className="field" type="tel" maxLength={50} value={clientPhone} onChange={(event) => setClientPhone(event.target.value)}/></label>
          {possibleDuplicateClients.length > 0 && <div className="notice-band" role="status"><strong>Possible existing client</strong><p>These records share the same email address or phone number. Check before creating another record.</p><ul>{possibleDuplicateClients.map((row) => <li key={row.id}>{row.name}{row.email ? ` · ${row.email}` : ''}{row.phone ? ` · ${row.phone}` : ''}</li>)}</ul></div>}
          <label>Client type<select className="select-field" value={clientType} onChange={(event) => setClientType(event.target.value)}><option value="individual">Individual</option><option value="business">Business</option></select></label>
          <label>Status<select className="select-field" value={clientStatus} onChange={(event) => setClientStatus(event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          <div className="heading-actions"><Button type="button" variant="outline" onClick={cancelClientEdit}><X size={14}/> Cancel</Button><Button type="submit" disabled={clientMutation.isPending}>{clientMutation.isPending ? 'Saving…' : clientEditor ? 'Save changes' : 'Create client'}</Button></div>
        </form>
      </Modal>}

      {followUpEnquiry && <Modal title={"Create follow-up for " + followUpEnquiry.name} onClose={() => setFollowUpEnquiry(null)}>
        <form className="form-stack" onSubmit={event => { event.preventDefault(); followUpMutation.mutate(); }}>
          <label>Task description<input className="field" required maxLength={200} value={followUpTitle} onChange={event => setFollowUpTitle(event.target.value)} /></label>
          <label>Assign to<select className="select-field" value={followUpAssignee || userId || ''} onChange={event => setFollowUpAssignee(event.target.value)}>
            {crmAssignees.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}
          </select></label>
          <label>Due date and time ({zone})<input className="field" type="datetime-local" value={followUpDue} onChange={event => setFollowUpDue(event.target.value)}/></label>
          <p className="muted-copy">This task will remain linked to this enquiry in the task queue.</p>
          <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setFollowUpEnquiry(null)}>Cancel</Button><Button type="submit" disabled={followUpMutation.isPending || !followUpTitle.trim() || assigneesQuery.isPending}>{followUpMutation.isPending ? "Creating…" : "Create follow-up task"}</Button></div>
        </form>
      </Modal>}
      {enquiryEditor !== undefined && <Modal title={enquiryEditor ? 'Enquiry workspace' : 'Record enquiry'} onClose={() => setEnquiryEditor(undefined)} wide>
        <form className="form-stack" onSubmit={submitEnquiry}>
          {enquiryEditor && (enquiryEditor.closed_reason || enquiryEditor.hold_reason || enquiryEditor.review_at) && <div className="notice-band"><strong>{enquiryEditor.closed_reason ? 'Unsuccessful outcome' : 'On hold'}</strong><p className="whitespace-pre-wrap break-words">{enquiryEditor.closed_reason || enquiryEditor.hold_reason}</p>{enquiryEditor.review_at && <p>Review: {new Date(enquiryEditor.review_at).toLocaleString('en-AU', { timeZone: zone })}</p>}</div>}
          <label>Enquirer name<input className="field" required maxLength={200} value={enquiryName} onChange={(event) => setEnquiryName(event.target.value)}/></label>
          <label>Email address<input className="field" type="email" maxLength={254} value={enquiryEmail} onChange={(event) => setEnquiryEmail(event.target.value)}/></label>
          <label>Phone number<input className="field" type="tel" maxLength={50} value={enquiryPhone} onChange={(event) => setEnquiryPhone(event.target.value)}/></label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>How did they contact the firm?
              <select className="select-field mt-1" value={enquiryLeadSource} onChange={event => setEnquiryLeadSource(event.target.value)}>
                <option value="website">Website</option><option value="phone">Phone call</option><option value="email">Email</option><option value="referral">Referral</option><option value="repeat_client">Existing client / repeat contact</option><option value="walk_in">Walk-in</option><option value="other">Other / unknown</option>
              </select>
            </label>
            <label>Priority
              <select className="select-field mt-1" value={enquiryUrgency} onChange={event => setEnquiryUrgency(event.target.value)}>
                <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
              </select>
            </label>
          </div>
          {enquiryLeadSource === 'referral' && <label>Who referred them?<input className="field" maxLength={500} placeholder="Person, organisation or firm" value={enquiryReferralDetails} onChange={event => setEnquiryReferralDetails(event.target.value)}/></label>}
          <label>Conflict check
            <select className="select-field mt-1" value={enquiryConflictStatus} onChange={event => setEnquiryConflictStatus(event.target.value)}>
              <option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="clear">Clear</option><option value="potential_conflict">Potential conflict — review required</option><option value="conflict">Conflict identified</option>
            </select>
            <span className="muted-copy">Record the firm's check outcome here. This does not run an automated legal conflict search.</span>
          </label>
          <label>Consultation date and time (if booked, {zone})<input className="field" type="datetime-local" value={enquiryConsultationAt} onChange={event => setEnquiryConsultationAt(event.target.value)}/></label>
          {possibleExistingClientsForEnquiry.length > 0 && <div className="notice-band" role="status"><strong>Check for an existing client before converting</strong><p>This enquiry shares an email address or phone number with these client records. Review them before creating a new client.</p><ul>{possibleExistingClientsForEnquiry.map(client => <li key={client.id}>{client.name}{client.email ? ` · ${client.email}` : ''}{client.phone ? ` · ${client.phone}` : ''}</li>)}</ul></div>}
          {possibleExistingEnquiries.length > 0 && <div className="notice-band" role="status"><strong>Possible duplicate enquiry</strong><p>These open enquiries share this email address or phone number. Check whether this is an existing conversation before recording another.</p><ul>{possibleExistingEnquiries.map(item => <li key={item.id}>{item.name} · {titleCase(item.status)} · {dateLabel(item.created_at)}</li>)}</ul></div>}
          <label>Practice area<input className="field" list="crm-enquiry-practice-area-options" maxLength={120} placeholder="e.g. Criminal defence, family law" value={practiceArea} onChange={(event) => setPracticeArea(event.target.value)}/><datalist id="crm-enquiry-practice-area-options">{knownPracticeAreas.map(area => <option key={area} value={area}/>)}</datalist><span className="muted-copy">Choose a configured area or enter another one. This determines which active enquiry pipeline receives the enquiry.</span></label>
          <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer font-medium">Intake &amp; qualification{qualification !== 'unassessed' ? ' · ' + titleCase(qualification) : ''}</summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <label>Preferred contact<select className="select-field" value={preferredContact} onChange={event => setPreferredContact(event.target.value as typeof preferredContact)}>{['unspecified','phone','email','sms','other'].map(method => <option key={method} value={method}>{titleCase(method)}</option>)}</select></label>
              <label>Jurisdiction / location<input className="field" value={jurisdiction} maxLength={120} onChange={event => setJurisdiction(event.target.value)} placeholder="e.g. NSW"/></label>
              <label>Reported key date<input className="field" type="date" value={keyDate} onChange={event => setKeyDate(event.target.value)}/><span className="muted-copy">For intake triage only, not a verified legal deadline.</span></label>
              <label>Qualification<select className="select-field" value={qualification} onChange={event => setQualification(event.target.value as typeof qualification)}>{['unassessed','needs_information','qualified','not_suitable'].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></label>
            </div><label className="block mt-3">Qualification notes<textarea className="field" rows={3} value={qualificationNotes} maxLength={2000} onChange={event => setQualificationNotes(event.target.value)} placeholder="Scope, next steps, information still needed…"/></label>
          </details>
          <label>Enquiry notes<textarea className="field" rows={4} maxLength={5000} value={enquiryMessage} onChange={(event) => setEnquiryMessage(event.target.value)}/></label>
          <label>Enquiry owner<select className="select-field" value={enquiryAssigneeId} onChange={event => setEnquiryAssigneeId(event.target.value)}>
            <option value="">Unassigned</option>
            {crmAssignees.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}
          </select><span className="muted-copy">The owner is responsible for progressing this enquiry. Follow-up tasks can have separate assignees.</span></label>
          <label>Pipeline<select className="select-field" value={enquiryPipelineId} disabled={!!enquiryEditor?.client_id || enquiryEditor?.status === 'converted'} onChange={event => setEnquiryPipelineId(event.target.value)}>
            <option value="">Automatically assign by practice area / firm default</option>
            {pipelines.filter(pipeline => pipeline.id === enquiryPipelineId && !pipeline.is_active).map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name} (Archived)</option>)}
            {activePipelines.map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
          </select><span className="muted-copy">When automatic assignment is selected, LegalOS uses a pipeline configured for the practice area, or the firm default. Existing enquiries retain their current stage unless you change the pipeline.</span></label>


          {enquiryEditor && <section className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Follow-up tasks</h3><Button type="button" size="sm" variant="outline" onClick={() => startFollowUp(enquiryEditor)}><Plus size={13}/> Add task</Button></div>
            {enquiryFollowUpsQuery.isPending ? <p className="muted-copy">Loading follow-ups…</p> : enquiryFollowUpsQuery.error ? <p className="text-sm text-destructive" role="alert">{enquiryFollowUpsQuery.error.message}</p> : enquiryFollowUpsQuery.data?.length ? <ul className="space-y-2">
              {enquiryFollowUpsQuery.data.map(task => <li key={task.id} className="flex items-start gap-2 rounded-md border border-border p-3">
                <Button type="button" size="icon" variant="ghost" aria-label={task.completed ? 'Reopen follow-up task' : 'Complete follow-up task'} disabled={completeEnquiryFollowUpMutation.isPending} onClick={() => completeEnquiryFollowUpMutation.mutate({ taskId: task.id, expectedUpdatedAt: task.updated_at, completed: !task.completed })}>{task.completed ? <span aria-hidden="true">✓</span> : <span aria-hidden="true">○</span>}</Button>
                <div className="min-w-0 flex-1"><p className={task.completed ? 'text-sm line-through text-muted-foreground' : 'text-sm font-medium'}>{task.title}</p><p className="muted-copy mt-1">{task.assignee_name} · {task.due_at ? new Date(task.due_at).toLocaleString('en-AU', { timeZone: zone }) : 'No due date'} · {task.completed ? 'Completed' : 'Open'}</p></div>
              </li>)}
            </ul> : <p className="muted-copy">No follow-up tasks linked to this enquiry.</p>}
          </section>}
          {enquiryEditor && <section className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Enquiry activity</h3><span className="text-xs text-muted-foreground">Visible to firm members</span></div>
            {enquiryNotesQuery.isPending ? <p className="muted-copy">Loading notes…</p> : enquiryNotesQuery.error ? <p className="text-sm text-destructive" role="alert">{enquiryNotesQuery.error.message}</p> : enquiryNotes.length ? <ol className="space-y-3 max-h-64 overflow-y-auto">
              {enquiryNotes.map(note => <li key={note.id} className="border-b border-border pb-3 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{titleCase(note.channel)}{note.direction !== 'internal' ? ' · ' + titleCase(note.direction) : ''}{note.outcome !== 'not_applicable' ? ' · ' + titleCase(note.outcome) : ''}</strong><time className="text-xs text-muted-foreground">Logged {new Date(note.created_at).toLocaleString('en-AU', { timeZone: zone })}</time></div>
                <p className="muted-copy">{note.author_name}{note.occurred_at ? ' · Occurred ' + new Date(note.occurred_at).toLocaleString('en-AU', { timeZone: zone }) : ''}</p><p className="mt-1 text-sm whitespace-pre-wrap break-words">{note.body}</p>
              </li>)}
            </ol> : <p className="muted-copy">No activity recorded.</p>}
            {enquiryNotesQuery.hasNextPage && <Button type="button" size="sm" variant="outline" disabled={enquiryNotesQuery.isFetchingNextPage} onClick={() => enquiryNotesQuery.fetchNextPage()}>Load earlier activity</Button>}
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label>Activity type<select className="select-field" value={activityChannel} onChange={event => { setActivityChannel(event.target.value as typeof activityChannel); setActivityOutcome('not_applicable'); }}>{['internal_note','phone','email','meeting','sms','other'].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></label>
                {activityChannel !== 'internal_note' && <><label>Direction<select className="select-field" value={activityDirection} onChange={event => setActivityDirection(event.target.value as typeof activityDirection)}><option value="outgoing">Outgoing</option><option value="incoming">Incoming</option></select></label><label>Outcome<select className="select-field" value={activityOutcome} onChange={event => setActivityOutcome(event.target.value as typeof activityOutcome)}>{['not_applicable','reached','no_answer','message_left','response_received','follow_up_required','appointment_booked','other'].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></label></>}
                <label>Actual occurrence ({zone}, optional)<input className="field" type="datetime-local" value={activityOccurred} onChange={event => setActivityOccurred(event.target.value)}/></label>
              </div><label className="block text-sm font-medium">Activity details<textarea className="field mt-1" rows={3} maxLength={10000} value={enquiryNoteDraft} onChange={event => setEnquiryNoteDraft(event.target.value)} placeholder="Record a call, instruction, concern or internal update…"/></label>
              <div className="flex justify-end"><Button type="button" onClick={() => addEnquiryNoteMutation.mutate()} size="sm" disabled={!enquiryNoteDraft.trim() || addEnquiryNoteMutation.isPending}>{addEnquiryNoteMutation.isPending ? 'Recording…' : 'Record activity'}</Button></div>
            </div>
          </section>}
          {enquiryEditor && <CrmStageHistory firmId={firmId} enquiryId={enquiryEditor.id}/>}
          <p className="muted-copy">Move this enquiry through its configured pipeline from the board. Use Convert to create or link a client record; an enquiry cannot be marked successful by simply changing its stage.</p>
          <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setEnquiryEditor(undefined)}><X size={14}/> Cancel</Button><Button type="submit" disabled={enquiryMutation.isPending}>{enquiryMutation.isPending ? 'Saving…' : enquiryEditor ? 'Save changes' : 'Record enquiry'}</Button></div>
        </form>
      </Modal>}
    </>
  );
}

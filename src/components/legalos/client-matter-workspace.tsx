import { Link } from "@tanstack/react-router";
import { MatterSearch } from "./matter-search";
import { CostReview } from './cost-review';
import { MatterChronology } from './matter-chronology';
import { BriefBuilder } from './brief-builder';
import { useScheduleDay } from './use-schedule-day';
import { ClientMatterFinder, RelatedMatter } from './client-matter-finder';
import { ProfilePages } from './profile-pages';
import { ClientFees } from './client-fees';
import { decimalAmount, formatBillingAmount as money, invoicePreview, parseCents } from '@/lib/legalos/billing-decimal';
import { ReceiptButton } from './payment-receipt';
import { MatterCorrespondence } from './matter-correspondence';
import { useScheduleZone } from './schedule-zone';
import { deadlineInstant } from '@/lib/legalos/scheduling';
import { refreshTaskViews } from '@/lib/legalos/task-refresh';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, ClipboardList, Download, FilePlus, FileText, Pencil, Plus, Receipt, Search, ShieldCheck, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Modal, Status } from '@/components/legalos/primitives';
import { MatterDates } from '@/components/legalos/matter-dates';
import { MatterParties } from '@/components/legalos/matter-parties';
import { MatterDisclosure } from '@/components/legalos/matter-disclosure';
import { MatterEvidence } from '@/components/legalos/matter-evidence';
import { MatterPreparation } from '@/components/legalos/matter-preparation';
import { useFirm } from '@/components/legalos/firm-context';
import { getClientProfile, createClientMatter, updateClientMatter, addMatterTask, addMatterDocumentRecord, setClientFollowUpCompleted, recordInvoicePayment, suggestMatterReference, addMatterTimeEntry, updateMatterTimeEntry, deleteMatterTimeEntry } from '@/lib/legalos/crm.functions';
import { isTaskOverdue, sortTasksByPriority } from '@/lib/legalos/task-utils';
import { buildCrmCsv, filterClientMatters, type ClientMatterStatusFilter } from '@/lib/legalos/crm-utils';
import { createFirmInvoice, getFirmBillingDefaults, getInvoicePaymentTotals } from '@/lib/legalos/billing.functions';
import { partyRoleLabel } from '@/lib/legalos/party-utils';
import { filterMatterTimeEntries, summarizeMatterTimeEntries, type MatterTimeBillingFilter } from '@/lib/legalos/matter-time-utils';

type Matter = { id: string; title: string; reference: string | null; practice_area: string | null; status: string; responsible_user_id: string | null; opened_on: string | null; court: string | null; charges: string | null; bail_status: string; legal_aid_status: string; legal_aid_reference: string | null };
type Task = { updated_at: string; id: string; matter_id: string | null; title: string; due_at: string | null; completed: boolean; completed_at: string | null; created_at: string; assignee_id: string | null };
type DocumentRecord = { id: string; matter_id: string | null; name: string; category: string | null; status: string; created_at: string };
type Member = { user_id: string; role: string; full_name: string | null; email: string | null };
type Invoice = { id: string; matter_id: string | null; number: string; amount_cents: number; currency: string; status: string; due_on: string | null; created_at: string };
type Payment = { id: string; invoice_id: string; amount_cents: number; method: string | null; paid_on: string; created_at?: string };
type Communication = { id: string; matter_id: string | null; channel: string; direction: string; subject: string | null; body: string | null; occurred_at: string };
type MatterEvent = { id: string; matter_id: string; title: string; kind: string; starts_at: string; ends_at: string | null; court: string | null; location: string | null; status: string; outcome: string | null };
type TimeEntry = { id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string };
type DisclosureActivity = { id: string; matter_id: string; title: string; source: string; status: string; requested_on: string; due_on: string | null; received_on: string | null; document_id: string | null; created_at: string };
type EvidenceActivity = { id: string; matter_id: string; title: string; exhibit_reference: string | null; evidence_type: string; obtained_on: string | null; document_id: string | null; created_at: string };
type MatterPartyActivity = { id: string; matter_id: string; name: string; role: string; notes: string | null; email: string | null; phone: string | null };
type PreparationAvailability = { disclosure: boolean; evidence: boolean; custody: boolean; parties: boolean; partyContactDetails: boolean };
type CustodyActivity = { id: string; matter_id: string; evidence_id: string; event_type: string; occurred_at: string; to_person: string | null; location: string | null; notes: string | null };
const statuses = ['new', 'in_progress', 'awaiting_client', 'in_review', 'closed'] as const;
const taskDueLabel = (task: Task, zone: string) => {
  if (!task.due_at) return 'No due date';
  const due = new Date(task.due_at);
  return Number.isFinite(due.getTime()) ? due.toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }) : 'Invalid due date';
};


export function ClientMatterWorkspace({ clientId, matterId: initialMatterId, initialTab = 'overview' }: { clientId: string; matterId?: string; initialTab?: 'overview' | 'chronology' | 'brief' | 'preparation' | 'dates' | 'people' | 'disclosure' | 'evidence' | 'tasks' | 'documents' | 'activity' | 'billing' | 'time' }) {
  const zone = useScheduleZone();
  const today = useScheduleDay();
  const dateLabel = (value: string | null) => value ? new Date(value + (value.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-AU', { timeZone: value.length === 10 ? undefined : zone, day: '2-digit', month: 'short', year: 'numeric' }) : 'No due date';
  const { firm, role, userId } = useFirm();
  const firmId = firm?.id ?? '';
  const canManage = role === 'owner' || role === 'solicitor';
  const queryClient = useQueryClient();
  const getProfile = useServerFn(getClientProfile);
  const getPaymentTotals = useServerFn(getInvoicePaymentTotals);
  const createMatter = useServerFn(createClientMatter);
  const updateMatter = useServerFn(updateClientMatter);
  const createTask = useServerFn(addMatterTask);
  const createDocument = useServerFn(addMatterDocumentRecord);
  const completeTask = useServerFn(setClientFollowUpCompleted);
  const createInvoice = useServerFn(createFirmInvoice);
  const loadDefaults = useServerFn(getFirmBillingDefaults);
  const invoiceRequest = useRef<{ signature: string; key: string } | null>(null);
  const addPayment = useServerFn(recordInvoicePayment);
  const addTimeEntry = useServerFn(addMatterTimeEntry);
  const updateTimeEntry = useServerFn(updateMatterTimeEntry);
  const deleteTimeEntry = useServerFn(deleteMatterTimeEntry);
  const [openedMatterId, setOpenedMatterId] = useState('');
  const [editMatterOpen, setEditMatterOpen] = useState(false);
  const [editMatterTitle, setEditMatterTitle] = useState('');
  const [editMatterReference, setEditMatterReference] = useState('');
  const [editMatterPracticeArea, setEditMatterPracticeArea] = useState('');
  const [editMatterStatus, setEditMatterStatus] = useState<(typeof statuses)[number]>('new');
  const [editMatterAssignee, setEditMatterAssignee] = useState('');
  const [editMatterCourt, setEditMatterCourt] = useState('');
  const [editMatterCharges, setEditMatterCharges] = useState('');
  const [editMatterBailStatus, setEditMatterBailStatus] = useState<'n/a' | 'bail' | 'remand' | 'none'>('n/a');
  const [editMatterLegalAidStatus, setEditMatterLegalAidStatus] = useState<'none' | 'applied' | 'granted' | 'refused'>('none');
  const [editMatterLegalAidReference, setEditMatterLegalAidReference] = useState('');
  const [matterSearch, setMatterSearch] = useState('');
  const [matterStatusFilter, setMatterStatusFilter] = useState<ClientMatterStatusFilter>('all');
  const [activeMatterTab, setActiveMatterTab] = useState<'overview' | 'ai' | 'chronology' | 'brief' | 'preparation' | 'dates' | 'people' | 'disclosure' | 'evidence' | 'tasks' | 'documents' | 'activity' | 'billing' | 'time'>(initialTab);
  const [matterOpen, setMatterOpen] = useState(false);
  const [matterDuplicateConfirmed, setMatterDuplicateConfirmed] = useState(false);
  const [matterTitle, setMatterTitle] = useState('');
  const [reference, setReference] = useState('');
  const suggestReference = useServerFn(suggestMatterReference);
  const [practiceArea, setPracticeArea] = useState('');
  const [matterCourt, setMatterCourt] = useState('');
  const [matterCharges, setMatterCharges] = useState('');
  const [matterBailStatus, setMatterBailStatus] = useState<'n/a' | 'bail' | 'remand' | 'none'>('n/a');
  const [matterLegalAidStatus, setMatterLegalAidStatus] = useState<'none' | 'applied' | 'granted' | 'refused'>('none');
  const [matterLegalAidReference, setMatterLegalAidReference] = useState('');
  const [assignee, setAssignee] = useState('');
  const [status, setStatus] = useState<(typeof statuses)[number]>('new');
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskMatter, setTaskMatter] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const draftZone = useScheduleZone(!!taskDue);
  const [taskAssignee, setTaskAssignee] = useState('');
  const [documentOpen, setDocumentOpen] = useState(false);
  const [documentMatter, setDocumentMatter] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [documentCategory, setDocumentCategory] = useState('');
  const [documentStatus, setDocumentStatus] = useState('received');
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceMatter, setInvoiceMatter] = useState('');
  const [invoiceDescription, setInvoiceDescription] = useState('Professional services');
  const [issuedOn, setIssuedOn] = useState('');
  const defaults = useQuery({
    queryKey: ['firm', firmId, 'billing-defaults'],
    queryFn: () => loadDefaults({ data: { firmId } }),
    enabled: invoiceOpen && !!firmId && canManage,
  });
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const preview = defaults.data && invoicePreview([{ quantity: '1', unitPrice: invoiceAmount }], defaults.data.taxRate);
  const [invoiceDue, setInvoiceDue] = useState('');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentDate, setPaymentDate] = useState(today);
  const paymentRequestKeys = useRef(new Map<string, { signature: string; key: string }>());
  const [timeEntryOpen, setTimeEntryOpen] = useState(false);
  const [editingTimeEntryId, setEditingTimeEntryId] = useState('');
  const [timeDescription, setTimeDescription] = useState('');
  const [timeDuration, setTimeDuration] = useState('30');
  const [timeDate, setTimeDate] = useState(today);
  const [timeBillable, setTimeBillable] = useState(true);
  const [timeSearch, setTimeSearch] = useState('');
  const [timeBillingFilter, setTimeBillingFilter] = useState<MatterTimeBillingFilter>('all');
  const [timeFromDate, setTimeFromDate] = useState('');
  const [timeToDate, setTimeToDate] = useState('');

  const activeMatterId = initialMatterId || openedMatterId;
  const [matterOffset, setMatterOffset] = useState(0);
  const [invoiceOffset, setInvoiceOffset] = useState(0);
  const [taskOffset, setTaskOffset] = useState(0);
  const [documentOffset, setDocumentOffset] = useState(0);
  const scope = {
    taskOffset: activeMatterId && activeMatterTab === 'tasks' ? taskOffset : 0,
    documentOffset: activeMatterId && activeMatterTab === 'documents' ? documentOffset : 0,
    matterId: activeMatterId || undefined, matterOffset: activeMatterId ? 0 : matterOffset, invoiceOffset };
  const profile = useQuery({
    queryKey: ['crm', firmId, 'client', clientId, scope, activeMatterTab === 'preparation'],
    ...(activeMatterTab === 'preparation' ? { staleTime: 0 } : {}),
    queryFn: ({ signal }) => getProfile({ data: { firmId, clientId, ...scope }, signal }),
    enabled: !!firmId && !!clientId,
  });
  useEffect(() => {
    if (!matterOpen || reference || !firmId) return;
    let cancelled = false;
    suggestReference({ data: { firmId } }).then(result => { if (!cancelled) setReference(current => current || result.reference); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [matterOpen, firmId]); // eslint-disable-line react-hooks/exhaustive-deps
  const matters = (profile.data?.matters ?? []) as Matter[];

  const workspaceMatters = activeMatterId ? matters.filter(matter => matter.id === activeMatterId) : matters;
  const visibleMatters = activeMatterId ? workspaceMatters : filterClientMatters(workspaceMatters, matterSearch, matterStatusFilter);
  const focusedMatter = workspaceMatters[0];
  const tasks = (profile.data?.tasks ?? []) as Task[];
  const documents = ((profile.data as { documents?: DocumentRecord[] } | undefined)?.documents ?? []) as DocumentRecord[];
  const members = ((profile.data as { members?: Member[] } | undefined)?.members ?? []) as Member[];
  const invoices = ((profile.data as { invoices?: Invoice[] } | undefined)?.invoices ?? []) as Invoice[];
  const payments = ((profile.data as { payments?: Payment[] } | undefined)?.payments ?? []) as Payment[];
  const timeEntries = useMemo(() => ((profile.data as { timeEntries?: TimeEntry[] } | undefined)?.timeEntries ?? []) as TimeEntry[], [profile.data]);
  const disclosureItems = ((profile.data as { disclosureItems?: DisclosureActivity[] } | undefined)?.disclosureItems ?? []) as DisclosureActivity[];
  const evidenceItems = ((profile.data as { evidenceItems?: EvidenceActivity[] } | undefined)?.evidenceItems ?? []) as EvidenceActivity[];
  const matterParties = ((profile.data as { matterParties?: MatterPartyActivity[] } | undefined)?.matterParties ?? []) as MatterPartyActivity[];
  const preparationAvailability = ((profile.data as { preparationAvailability?: PreparationAvailability } | undefined)?.preparationAvailability ?? { disclosure: true, evidence: true, custody: true, parties: true }) as PreparationAvailability;
  const evidenceCustodyEvents = ((profile.data as { evidenceCustodyEvents?: CustodyActivity[] } | undefined)?.evidenceCustodyEvents ?? []) as CustodyActivity[];
  const invoiceIds = invoices.map(invoice => invoice.id).sort();
  const paymentTotalsQuery = useQuery({
    queryKey: ['crm', firmId, 'matter-invoice-payment-totals', invoiceIds],
    queryFn: () => getPaymentTotals({ data: { firmId, invoiceIds } }),
    enabled: !!firmId && canManage && invoiceIds.length > 0,
  });
  const paidByInvoice = new Map((paymentTotalsQuery.data ?? []).map(row => [row.invoice_id, Number(row.paid_cents)]));
  const paymentTotalsReady = invoiceIds.length === 0 || paymentTotalsQuery.isSuccess;
  const selectedPaymentInvoice = invoices.find(invoice => invoice.id === paymentInvoice);
  const selectedPaymentBalanceCents = selectedPaymentInvoice && paymentTotalsReady
    ? Math.max(0, Number(selectedPaymentInvoice.amount_cents) - (paidByInvoice.get(selectedPaymentInvoice.id) ?? 0))
    : 0;
  const communications = ((profile.data as { communications?: Communication[] } | undefined)?.communications ?? []) as Communication[];
  const matterEvents = ((profile.data as { matterEvents?: MatterEvent[] } | undefined)?.matterEvents ?? []) as MatterEvent[];
  const partialTasks = scope.taskOffset > 0 || (profile.data?.taskCount ?? 0) > tasks.length;
  const partialDocuments = scope.documentOffset > 0 || (profile.data?.documentCount ?? 0) > documents.length;
  const focusedTasks = activeMatterId ? tasks.filter(task => task.matter_id === activeMatterId) : [];
  const focusedDocuments = activeMatterId ? documents.filter(document => document.matter_id === activeMatterId) : [];
  const focusedTimeEntries = useMemo(() => activeMatterId ? timeEntries.filter(entry => entry.matter_id === activeMatterId) : [], [activeMatterId, timeEntries]);
  const visibleTimeEntries = useMemo(() => filterMatterTimeEntries(focusedTimeEntries, { search: timeSearch, billing: timeBillingFilter, from: timeFromDate, to: timeToDate }), [focusedTimeEntries, timeSearch, timeBillingFilter, timeFromDate, timeToDate]);
  const timeEntrySummary = useMemo(() => summarizeMatterTimeEntries(visibleTimeEntries), [visibleTimeEntries]);
  const refreshBilling = async () => {
    await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['firm', firmId] })]);
  };
  const matterActivity = [
    ...matterEvents.filter(item => !activeMatterId || item.matter_id === activeMatterId).map(item => ({ id: `court-event-${item.id}`, at: item.starts_at, title: `${item.title} · ${item.kind.replaceAll('_', ' ')}`, detail: [item.court, item.location, item.status.replaceAll('_', ' '), item.outcome].filter(Boolean).join(' · '), kind: 'court' })),
    ...communications.filter(item => item.matter_id && (!activeMatterId || item.matter_id === activeMatterId)).map(item => ({ id: `communication-${item.id}`, at: item.occurred_at, title: item.subject || (item.channel === 'internal_note' ? 'Internal note' : item.channel.replaceAll('_', ' ')), detail: item.body || '', kind: item.channel })),
    ...tasks.filter(item => item.matter_id && (!activeMatterId || item.matter_id === activeMatterId)).map(item => ({ id: `task-${item.id}`, at: item.created_at, title: `Task: ${item.title}`, detail: `${item.completed ? 'Completed' : 'Open'} · ${item.due_at ? `Due ${dateLabel(item.due_at)}` : 'No due date'}`, kind: 'task' })),
    ...documents.filter(item => item.matter_id && (!activeMatterId || item.matter_id === activeMatterId)).map(item => ({ id: `document-${item.id}`, at: item.created_at, title: `Document record: ${item.name}`, detail: `${item.category || 'Uncategorised'} · ${item.status}`, kind: 'document' })),
    ...disclosureItems.filter(item => !activeMatterId || item.matter_id === activeMatterId).map(item => ({ id: `disclosure-${item.id}`, at: item.created_at, title: `Disclosure: ${item.title}`, detail: `${item.source.replaceAll('_', ' ')} · ${item.status.replaceAll('_', ' ')}${item.due_on ? ' · Due ' + dateLabel(item.due_on) : ''}`, kind: 'disclosure' })),
    ...evidenceItems.filter(item => !activeMatterId || item.matter_id === activeMatterId).map(item => ({ id: `evidence-${item.id}`, at: item.created_at, title: `Evidence registered: ${item.exhibit_reference ? item.exhibit_reference + ' · ' : ''}${item.title}`, detail: item.evidence_type.replaceAll('_', ' '), kind: 'evidence' })),
    ...evidenceCustodyEvents.filter(item => !activeMatterId || item.matter_id === activeMatterId).map(item => ({ id: `custody-${item.id}`, at: item.occurred_at, title: `Evidence handling: ${item.event_type.replaceAll('_', ' ')}`, detail: [evidenceItems.find(evidence => evidence.id === item.evidence_id)?.title, item.to_person ? 'To ' + item.to_person : '', item.location, item.notes].filter(Boolean).join(' · '), kind: 'custody' })),
    ...invoices.filter(item => item.matter_id && (!activeMatterId || item.matter_id === activeMatterId)).map(item => ({ id: `invoice-${item.id}`, at: item.created_at, title: `Invoice created: ${item.number}`, detail: `${money(item.amount_cents, item.currency)} · ${item.status.replaceAll('_', ' ')}`, kind: 'invoice' })),
    ...timeEntries.filter(item => item.matter_id && (!activeMatterId || item.matter_id === activeMatterId)).map(item => ({ id: `time-${item.id}`, at: item.created_at, title: `Time recorded · ${item.duration_minutes} min`, detail: `${item.description} · ${item.billable ? 'Billable' : 'Non-billable'}`, kind: 'time' })),
    ...payments.filter(item => !activeMatterId || invoices.some(invoice => invoice.id === item.invoice_id && invoice.matter_id === activeMatterId)).map(item => { const invoice = invoices.find(candidate => candidate.id === item.invoice_id); return invoice ? { id: `payment-${item.id}`, at: item.paid_on, title: `Payment recorded: ${invoice.number}`, detail: `${money(item.amount_cents, invoice.currency)} · ${(item.method ?? 'Payment').replaceAll('_', ' ')}`, kind: 'payment' } : null; }).filter((item): item is { id: string; at: string; title: string; detail: string; kind: string } => !!item),
  ].filter(item => !!item.at).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 15);
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client', clientId] });
    await queryClient.invalidateQueries({ queryKey: ['crm', firmId] });
  };
  const memberLabel = (id: string) => { const member = members.find(item => item.user_id === id); return id === userId ? 'You' : member?.full_name || member?.email || member?.role || 'Firm member'; };

  const matterMutation = useMutation({
    mutationFn: () => createMatter({ data: { firmId, clientId, title: matterTitle, reference, practiceArea, status, responsibleUserId: assignee, court: matterCourt, charges: matterCharges, bailStatus: matterBailStatus, legalAidStatus: matterLegalAidStatus, legalAidReference: matterLegalAidReference, confirmExistingMatter: matterDuplicateConfirmed } }),
    onSuccess: async () => { await refresh(); setMatterOpen(false); setMatterTitle(''); setReference(''); setPracticeArea(''); setMatterCourt(''); setMatterCharges(''); setMatterBailStatus('n/a'); setMatterLegalAidStatus('none'); setMatterLegalAidReference(''); setAssignee(''); setStatus('new'); toast.success('Matter opened.'); },
    onError: error => toast.error(error.message),
  });
  const statusMutation = useMutation({
    mutationFn: (matter: Matter & { status: (typeof statuses)[number] }) => updateMatter({ data: { firmId, matterId: matter.id, title: matter.title, reference: matter.reference ?? '', practiceArea: matter.practice_area ?? '', status: matter.status, responsibleUserId: matter.responsible_user_id ?? '' } }),
    onSuccess: refresh,
    onError: error => toast.error(error.message),
  });
  const editMatterMutation = useMutation({
    mutationFn: () => {
      if (!focusedMatter) throw new Error('Matter not found.');
      return updateMatter({ data: { firmId, matterId: focusedMatter.id, title: editMatterTitle, reference: editMatterReference, practiceArea: editMatterPracticeArea, status: editMatterStatus, responsibleUserId: editMatterAssignee, court: editMatterCourt, charges: editMatterCharges, bailStatus: editMatterBailStatus, legalAidStatus: editMatterLegalAidStatus, legalAidReference: editMatterLegalAidReference } });
    },
    onSuccess: async () => { await refresh(); setEditMatterOpen(false); toast.success('Matter details updated.'); },
    onError: error => toast.error(error.message),
  });
  const taskMutation = useMutation({
    mutationFn: () => createTask({ data: { firmId, matterId: taskMatter, title: taskTitle, dueAt: taskDue ? deadlineInstant(taskDue, draftZone) : '', assigneeId: taskAssignee } }),
    onSuccess: async () => { await refresh(); setTaskOpen(false); setTaskTitle(''); setTaskDue(''); setTaskAssignee(''); toast.success('Matter task created.'); },
    onError: error => toast.error(error.message),
  });
  const documentMutation = useMutation({
    mutationFn: () => createDocument({ data: { firmId, matterId: documentMatter, name: documentName, category: documentCategory, status: documentStatus as 'draft' | 'received' | 'reviewed' | 'final' | 'archived' } }),
    onSuccess: async () => { await refresh(); setDocumentOpen(false); setDocumentName(''); setDocumentCategory(''); setDocumentStatus('received'); toast.success('Document record added.'); },
    onError: error => toast.error(error.message),
  });
  const invoiceMutation = useMutation({
    mutationFn: () => {
      const draft = { firmId, clientId, matterId: invoiceMatter, issuedOn, dueOn: invoiceDue || null,
        items: [{ description: invoiceDescription.trim(), quantity: 1, unitPriceCents: parseCents(invoiceAmount) }] };
      const signature = JSON.stringify(draft);
      if (invoiceRequest.current?.signature !== signature) invoiceRequest.current = { signature, key: crypto.randomUUID() };
      return createInvoice({ data: { ...draft, idempotencyKey: invoiceRequest.current.key } });
    },
    onSuccess: async () => {
      invoiceRequest.current = null;
      setInvoiceOpen(false); setInvoiceDescription('Professional services'); setInvoiceAmount(''); setInvoiceDue('');
      toast.success('Invoice created as a draft.');
      await refreshBilling();
    },
    onError: error => toast.error(error.message),
  });
  const paymentMutation = useMutation({
    mutationFn: () => {
      const amountCents = parseCents(paymentAmount);
      const method = paymentMethod as 'bank_transfer' | 'card' | 'cash' | 'cheque' | 'other';
      const signature = JSON.stringify([paymentInvoice, amountCents, method, paymentDate]);
      const previous = paymentRequestKeys.current.get(paymentInvoice);
      const idempotencyKey = previous?.signature === signature ? previous.key : crypto.randomUUID();
      paymentRequestKeys.current.set(paymentInvoice, { signature, key: idempotencyKey });
      return addPayment({ data: { firmId, invoiceId: paymentInvoice, amountCents, method, paidOn: paymentDate, idempotencyKey } });
    },
    onSuccess: async () => {
      paymentRequestKeys.current.delete(paymentInvoice);
      await refreshBilling(); setPaymentOpen(false); setPaymentAmount(''); toast.success('Payment recorded.');
    },
    onError: error => toast.error(error.message),
  });
  const timeEntryMutation = useMutation({
    mutationFn: () => {
      if (!activeMatterId) throw new Error('Open a matter before recording time.');
      const input = { firmId, matterId: activeMatterId, description: timeDescription, durationMinutes: Number(timeDuration), workDate: timeDate, billable: timeBillable };
      return editingTimeEntryId
        ? updateTimeEntry({ data: { ...input, entryId: editingTimeEntryId } })
        : addTimeEntry({ data: input });
    },
    onSuccess: async () => {
      await refresh();
      setTimeEntryOpen(false); setEditingTimeEntryId(''); setTimeDescription(''); setTimeDuration('30'); setTimeDate(today); setTimeBillable(true);
      toast.success(editingTimeEntryId ? 'Time entry corrected.' : 'Time entry recorded.');
    },
    onError: error => toast.error(error.message),
  });
  const deleteTimeMutation = useMutation({
    mutationFn: (entry: TimeEntry) => {
      if (!activeMatterId) throw new Error('Open a matter before removing time.');
      return deleteTimeEntry({ data: { firmId, matterId: activeMatterId, entryId: entry.id } });
    },
    onSuccess: async () => { await refresh(); toast.success('Time entry removed.'); },
    onError: error => toast.error(error.message),
  });
  const taskCompletion = useMutation({
    mutationFn: (task: Task) => completeTask({ data: { firmId, taskId: task.id, expectedUpdatedAt: task.updated_at, completed: !task.completed } }),
    onSettled: () => refreshTaskViews(queryClient, firmId),
    onError: error => toast.error(error.message),
  });
  const submitMatter = (event: FormEvent) => { event.preventDefault(); if ((profile.data?.matterCount ?? 0) > 0 && !matterDuplicateConfirmed) { toast.error('Review the existing matters and confirm that this is a separate matter.'); return; } matterMutation.mutate(); };
  const submitEditMatter = (event: FormEvent) => { event.preventDefault(); editMatterMutation.mutate(); };
  const openMatterEditor = () => { if (!focusedMatter) return; setEditMatterTitle(focusedMatter.title); setEditMatterReference(focusedMatter.reference ?? ''); setEditMatterPracticeArea(focusedMatter.practice_area ?? ''); setEditMatterStatus(focusedMatter.status as (typeof statuses)[number]); setEditMatterAssignee(focusedMatter.responsible_user_id ?? ''); setEditMatterCourt(focusedMatter.court ?? ''); setEditMatterCharges(focusedMatter.charges ?? ''); setEditMatterBailStatus(focusedMatter.bail_status as typeof editMatterBailStatus); setEditMatterLegalAidStatus(focusedMatter.legal_aid_status as typeof editMatterLegalAidStatus); setEditMatterLegalAidReference(focusedMatter.legal_aid_reference ?? ''); setEditMatterOpen(true); };
  const submitTask = (event: FormEvent) => { event.preventDefault(); taskMutation.mutate(); };
  const submitDocument = (event: FormEvent) => { event.preventDefault(); documentMutation.mutate(); };
  const submitInvoice = (event: FormEvent) => { event.preventDefault(); if (!preview || !defaults.isSuccess || !invoiceDescription.trim() || !(parseCents(invoiceAmount) > 0)) { toast.error('Enter a valid invoice amount.'); return; } invoiceMutation.mutate(); };
  const submitPayment = (event: FormEvent) => { event.preventDefault(); if (!(parseCents(paymentAmount) > 0)) { toast.error('Enter a valid payment amount.'); return; } if (parseCents(paymentAmount) > selectedPaymentBalanceCents) { toast.error('Payment cannot exceed the outstanding invoice balance.'); return; } paymentMutation.mutate(); };

  if (profile.isPending) return <div className="notice-band">Loading matter workspace…</div>;
  if (profile.error || !profile.data) return <div className="notice-band" role="alert">{profile.error?.message ?? 'Matter workspace unavailable.'}
    <Button variant="outline" onClick={() => void profile.refetch()}>Retry</Button>
    {(invoiceOffset > 0 || scope.matterOffset > 0 || scope.taskOffset > 0 || scope.documentOffset > 0) && <Button onClick={() => {setMatterOffset(0);setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0);}}>Return to first page</Button>}
    {openedMatterId && !initialMatterId && <Button onClick={() => {setOpenedMatterId('');setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0);}}>Back to matters</Button>}
  </div>;

  return <section className="profile-section client-matter-workspace">
    <div className="section-heading"><div><h2>{activeMatterId ? 'Matter workspace' : 'Matters & work'}</h2><p>{activeMatterId ? 'A focused workspace for this matter’s legal work, documents, deadlines and billing.' : `${profile.data.matterCount} matter ${profile.data.matterCount === 1 ? 'record' : 'records'} · manage legal work and responsibility.`}</p></div><div className="heading-actions">{activeMatterId && !initialMatterId && <Button size="sm" variant="ghost" onClick={() => { setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0); setOpenedMatterId(''); setActiveMatterTab('overview'); }}><ArrowLeft size={14}/> Back to matters</Button>}{canManage && activeMatterId && <Button size="sm" variant="outline" onClick={openMatterEditor}><Pencil size={14}/> Edit matter</Button>}{canManage && !activeMatterId && <Button size="sm" onClick={() => { setMatterDuplicateConfirmed(false); setMatterOpen(true); }}><Plus size={14}/> Open matter</Button>}</div></div>
    {(partialTasks || partialDocuments || profile.data.eventCount > matterEvents.length) && <p role="status" className="notice-band">
      Some records are outside this view. Counts below cover loaded rows unless marked as totals.
      {partialTasks && ' Open the matter’s Tasks tab to page through tasks.'}
      {partialDocuments && ' Open its Documents tab to browse documents.'}
      {profile.data.eventCount > matterEvents.length && ' Only the latest 200 court dates are included.'}
    </p>}
    {activeMatterId && focusedMatter && <div className="matter-focus-summary">
      <div className="matter-focus-primary">
        <div><span>MATTER</span><strong>{focusedMatter.title}</strong><small>{focusedMatter.reference || 'No reference'} · {focusedMatter.practice_area || 'Practice area not set'}</small></div>
        <Status value={focusedMatter.status.replaceAll('_', ' ')}/>
      </div>
      <div><span>CLIENT</span><strong>{profile.data.client.name}</strong></div>
      <div><span>RESPONSIBLE</span><strong>{focusedMatter.responsible_user_id ? memberLabel(focusedMatter.responsible_user_id) : 'Unassigned'}</strong></div>
      <div><span>OPEN TASKS</span><strong>{focusedTasks.filter(task => !task.completed).length}</strong><small>{partialTasks ? 'Loaded records only' : 'All recorded tasks'}</small></div>
      <div><span>OVERDUE TASKS</span><strong className={focusedTasks.some(task => isTaskOverdue(task)) ? 'matter-focus-overdue' : ''}>{focusedTasks.filter(task => isTaskOverdue(task)).length}</strong><small>{partialTasks ? 'Loaded records only' : 'All recorded tasks'}</small></div>
      <div><span>DOCUMENT RECORDS</span><strong>{profile.data.documentCount}</strong></div>
      <ClientFees clientId={clientId} matterId={activeMatterId}/>
    </div>}
    {activeMatterId && <nav className="section-tabs matter-workspace-tabs" aria-label="Matter workspace sections">
      {canManage && <Link className="text-link px-3 py-2" to="/drafting" search={{matter:activeMatterId}}>Drafting</Link>}
      {([{ id: 'overview', label: 'Overview' }, ...(canManage ? [{ id: 'ai' as const, label: 'Matter AI' }] : []), { id: 'preparation', label: 'Preparation' }, ...(canManage ? [{ id: 'brief' as const, label: 'Brief builder' }] : []), { id: 'dates', label: 'Dates' }, { id: 'people', label: 'People' }, { id: 'disclosure', label: 'Disclosure' }, { id: 'evidence', label: 'Evidence' }, { id: 'tasks', label: 'Tasks' }, { id: 'documents', label: 'Documents' }, { id: 'chronology', label: 'Chronology' }, { id: 'activity', label: 'Activity' }, { id: 'billing', label: 'Billing' }, { id: 'time', label: 'Time' }] as const).map(tab => <Button key={tab.id} variant="ghost" className={activeMatterTab === tab.id ? 'selected' : ''} aria-pressed={activeMatterTab === tab.id} onClick={() => setActiveMatterTab(tab.id)}>{tab.label}{tab.id === 'tasks' ? ` (${focusedTasks.filter(task => !task.completed).length})` : tab.id === 'documents' ? ` (${focusedDocuments.length})` : tab.id === 'time' ? ` (${focusedTimeEntries.length})` : ''}</Button>)}
    </nav>}
    {activeMatterId && focusedMatter && activeMatterTab === 'overview' && <section className="profile-section matter-case-snapshot">
      <div className="section-heading"><div><h2>Case snapshot</h2><p>Core defence details at a glance. Confirm important information against filed source documents.</p></div></div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div><span className="muted-copy text-xs font-semibold uppercase tracking-wide">Charges / allegations</span><p className="mt-1 whitespace-pre-wrap">{focusedMatter.charges || 'No charges or allegations recorded.'}</p></div>
        <div><span className="muted-copy text-xs font-semibold uppercase tracking-wide">Court / registry</span><p className="mt-1">{focusedMatter.court || 'Not recorded'}</p></div>
        <div><span className="muted-copy text-xs font-semibold uppercase tracking-wide">Bail position</span><p className="mt-1">{focusedMatter.bail_status === 'n/a' ? 'Not applicable / not recorded' : focusedMatter.bail_status === 'bail' ? 'On bail' : focusedMatter.bail_status === 'remand' ? 'On remand' : 'No bail'}</p></div>
        <div><span className="muted-copy text-xs font-semibold uppercase tracking-wide">Legal aid</span><p className="mt-1">{focusedMatter.legal_aid_status.replaceAll('_', ' ')}{focusedMatter.legal_aid_reference ? ' · ' + focusedMatter.legal_aid_reference : ''}</p></div>
        <div><span className="muted-copy text-xs font-semibold uppercase tracking-wide">Matter opened</span><p className="mt-1">{dateLabel(focusedMatter.opened_on)}</p></div>
      </div>
    </section>}
    {!activeMatterId && <section className="profile-section client-related-information">
      <div className="section-heading"><div><h2>Related Information</h2><p>People connected to this client through their matters, including witnesses, family members, co-accused and support contacts. Matter access restrictions continue to apply.</p></div></div>
      {!preparationAvailability.parties ? <p className="muted-copy">The related-people register is unavailable until the matter-parties database migration is applied.</p> : <>{!preparationAvailability.partyContactDetails && <p className="muted-copy">Email and phone fields will appear after the related-person contact migration is applied.</p>}{matterParties.length ? <div className="task-list mt-3">{matterParties.map(person => {
        const relatedMatter = matters.find(item => item.id === person.matter_id);
        return <article className="task-item" key={person.id}>
          <div className="min-w-0 flex-1"><h3>{person.name} <small className="muted-copy">· {partyRoleLabel(person.role)}</small></h3>
            <p className="muted-copy">{relatedMatter?.title ?? 'Matter unavailable'}{relatedMatter?.reference ? ' · ' + relatedMatter.reference : ''}</p>
            {person.email && <p><a className="text-link" href={`mailto:${person.email}`}>{person.email}</a></p>}
            {person.phone && <p><a className="text-link" href={`tel:${person.phone}`}>{person.phone}</a></p>}
            {person.notes && <p className="muted-copy">{person.notes}</p>}
          </div>
          {relatedMatter && <Button size="sm" variant="outline" onClick={() => { setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0); setOpenedMatterId(relatedMatter.id); setActiveMatterTab('people'); }}>Open matter</Button>}
        </article>;
      })}</div> : <div className="empty-state compact"><p>No related people have been recorded against this client’s matters yet.</p><p className="muted-copy">Open a matter and use its People section to add witnesses, family members, co-accused and other contacts.</p></div>}</>}
    </section>}
    {canManage && activeMatterId && focusedMatter && activeMatterTab === "ai" && <MatterSearch key={[userId,firmId,activeMatterId].join('-')} firmId={firmId} matterId={activeMatterId}/>}
    {!activeMatterId && <ClientMatterFinder firmId={firmId} clientId={clientId} action="Open workspace" choose={item=>{setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0);setOpenedMatterId(item.id);setActiveMatterTab("overview");}}/>}
    {!activeMatterId && <ProfilePages label="Matters" offset={matterOffset} size={100} shown={matters.length} total={profile.data.matterCount}
      change={offset => {setMatterOffset(offset);setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0);}}/>}
    {workspaceMatters.length > 0 && !activeMatterId && <div className="filter-bar"><div className="directory-search"><Search size={14}/><input className="field" aria-label="Search client matters" placeholder="Search this page by title, reference or practice area…" value={matterSearch} onChange={event => setMatterSearch(event.target.value)}/></div><select className="select-field" aria-label="Filter matters by status" value={matterStatusFilter} onChange={event => setMatterStatusFilter(event.target.value as ClientMatterStatusFilter)}><option value="all">All statuses</option><option value="open">All open matters</option>{statuses.map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></div>}
    {workspaceMatters.length === 0 ? (
      <div className="empty-state compact">
        <BriefcaseBusiness size={22}/>
        <h2>{activeMatterId ? 'Matter unavailable' : matterOffset ? 'No matters on this page' : 'No matters yet'}</h2>
        <p>{activeMatterId ? 'This matter could not be found in the selected client workspace. Return to the matter directory and refresh the record list.' : 'Create a matter to connect legal work, tasks and documents to this client.'}</p>
        {canManage && !activeMatterId && <Button size="sm" onClick={() => { setMatterDuplicateConfirmed(false); setMatterOpen(true); }}><Plus size={14}/> Open first matter</Button>}
      </div>
    ) : (
      <>
        {visibleMatters.length > 0 ? (
          <div className={activeMatterId && !['overview', 'tasks', 'documents'].includes(activeMatterTab) ? 'profile-list matter-tab-hidden' : 'profile-list'}>
            {visibleMatters.map(matter => {
              const matterTasks = tasks.filter(task => task.matter_id === matter.id);
              const matterDocuments = documents.filter(document => document.matter_id === matter.id);
              return (
                <article className="matter-management-card" key={matter.id}>
                  <div className="matter-management-heading">
                    <div>
                      <strong>{matter.title}</strong>
                      <span>{matter.reference || 'No reference'} · {matter.practice_area || 'Practice area not set'}</span>
                      {matter.responsible_user_id && <span>Responsible: {memberLabel(matter.responsible_user_id)}</span>}
                    </div>
                    {canManage ? (
                      <div className="matter-controls">
                        <select className="select-field matter-inline-status" aria-label={'Status for ' + matter.title} value={matter.status} disabled={statusMutation.isPending} onChange={event => statusMutation.mutate({ ...matter, status: event.target.value as (typeof statuses)[number] })}>
                          {statuses.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
                        </select>
                        <select className="select-field matter-inline-status" aria-label={'Responsible solicitor for ' + matter.title} value={matter.responsible_user_id ?? ''} disabled={statusMutation.isPending} onChange={event => statusMutation.mutate({ ...matter, responsible_user_id: event.target.value || null, status: matter.status as (typeof statuses)[number] })}>
                          <option value="">Unassigned</option>
                          {members.filter(member => member.role === 'owner' || member.role === 'solicitor').map(member => <option key={member.user_id} value={member.user_id}>{memberLabel(member.user_id)}</option>)}
                        </select>
                      </div>
                    ) : <span className="status-text">{matter.status.replaceAll('_', ' ')}</span>}
                    {!activeMatterId && <Button size="sm" variant="outline" onClick={() => { setTaskOffset(0);setDocumentOffset(0);setInvoiceOffset(0); setOpenedMatterId(matter.id); setActiveMatterTab('overview'); }}>Open workspace</Button>}
                  </div>
                  <div className="matter-management-content">
                    {(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'tasks') && <div>
                      <h3>Tasks <small>({matterTasks.filter(task => !task.completed).length} open · {matterTasks.filter(task => isTaskOverdue(task)).length} overdue)</small></h3>
                      {activeMatterId && activeMatterTab === 'tasks' && <ProfilePages label="Tasks" offset={scope.taskOffset} size={200} shown={tasks.length} total={profile.data!.taskCount} change={setTaskOffset}/>}
                      {matterTasks.length ? sortTasksByPriority(matterTasks).map(task => {
                        const overdue = isTaskOverdue(task);
                        return <label className={'task-item ' + (task.completed ? 'completed' : '')} key={task.id}>
                          <input type="checkbox" checked={task.completed} disabled={taskCompletion.isPending} onChange={() => taskCompletion.mutate(task)}/>
                          <span><strong>{task.title}</strong><small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{task.completed ? (task.completed_at ? 'Completed ' + new Date(task.completed_at).toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }) : 'Completed · date not recorded') : overdue ? 'Overdue · ' + taskDueLabel(task, zone) : taskDueLabel(task, zone)} · {task.assignee_id ? memberLabel(task.assignee_id) : 'Unassigned'}</small></span>
                        </label>;
                      }) : <p className="muted-copy">{partialTasks ? 'No tasks on this page.' : 'No tasks for this matter.'}</p>}
                    </div>}
                    {(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'documents') && <div>
                      <h3>Documents</h3>
                      {activeMatterId && activeMatterTab === 'documents' && <ProfilePages label="Documents" offset={scope.documentOffset} size={200} shown={documents.length} total={profile.data!.documentCount} change={setDocumentOffset}/>}
                      {matterDocuments.length ? matterDocuments.map(document => (
                        <div className="matter-document-row" key={document.id}>
                          <FileText size={15}/>
                          <span><strong>{document.name}</strong><small>{document.category || 'Uncategorised'} · {document.status}</small></span>
                        </div>
                      )) : <p className="muted-copy">{partialDocuments ? 'No documents on this page.' : 'No document records for this matter.'}</p>}
                    </div>}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state compact">
            <Search size={20}/>
            <p>No matters match the current search or status filter.</p>
            <Button size="sm" variant="outline" onClick={() => { setMatterSearch(''); setMatterStatusFilter('all'); }}>Clear filters</Button>
          </div>
        )}
        {activeMatterId && activeMatterTab === 'time' && <section className="profile-section matter-time-section">
          <div className="section-heading"><div><h2>Time recording</h2><p>Review, filter and export the work recorded against this matter. Use Quick Add → Time for a live timer that follows you across LegalOS.</p></div><div className="heading-actions"><Button size="sm" variant="outline" onClick={() => {
            const csv = buildCrmCsv(['Work date', 'Description', 'Duration minutes', 'Duration', 'Billing', 'Recorded by', 'Created at'], visibleTimeEntries.map(entry => [
              entry.work_date, entry.description, entry.duration_minutes, `${Math.floor(entry.duration_minutes / 60)}h ${entry.duration_minutes % 60}m`,
              entry.billable ? 'Billable' : 'Non-billable', memberLabel(entry.user_id), entry.created_at,
            ]));
            const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
            const link = document.createElement('a'); link.href = url; link.download = 'legalos-matter-time.csv'; link.click(); URL.revokeObjectURL(url);
          }} disabled={!visibleTimeEntries.length}><Download size={14}/> Export</Button><Button size="sm" onClick={() => setTimeEntryOpen(true)}><Plus size={14}/> Record time</Button></div></div>
          <div className="filter-bar">
            <div className="directory-search"><Search size={14}/><input className="field" aria-label="Search time entries" placeholder="Search work descriptions…" value={timeSearch} onChange={event => setTimeSearch(event.target.value)}/></div>
            <select className="select-field" aria-label="Filter time entries by billing status" value={timeBillingFilter} onChange={event => setTimeBillingFilter(event.target.value as MatterTimeBillingFilter)}><option value="all">All time</option><option value="billable">Billable only</option><option value="non_billable">Non-billable only</option></select>
            <label className="text-sm">From <input className="field" aria-label="Time entries from date" type="date" value={timeFromDate} max={timeToDate || undefined} onChange={event => setTimeFromDate(event.target.value)}/></label>
            <label className="text-sm">To <input className="field" aria-label="Time entries to date" type="date" value={timeToDate} min={timeFromDate || undefined} onChange={event => setTimeToDate(event.target.value)}/></label>
            {(timeSearch || timeBillingFilter !== 'all' || timeFromDate || timeToDate) && <Button size="sm" variant="ghost" onClick={() => { setTimeSearch(''); setTimeBillingFilter('all'); setTimeFromDate(''); setTimeToDate(''); }}>Clear filters</Button>}
          </div>
          {visibleTimeEntries.length ? <>
            <div className="stats-row">
              <div className="stat"><div className="stat-label">Selected time</div><div className="stat-number">{Math.floor(timeEntrySummary.totalMinutes / 60)}h {timeEntrySummary.totalMinutes % 60}m</div></div>
              <div className="stat"><div className="stat-label">Billable</div><div className="stat-number">{Math.floor(timeEntrySummary.billableMinutes / 60)}h {timeEntrySummary.billableMinutes % 60}m</div></div>
              <div className="stat"><div className="stat-label">Non-billable</div><div className="stat-number">{Math.floor(timeEntrySummary.nonBillableMinutes / 60)}h {timeEntrySummary.nonBillableMinutes % 60}m</div></div>
              <div className="stat"><div className="stat-label">Entries</div><div className="stat-number">{timeEntrySummary.entryCount}</div></div>
            </div>
            <div className="profile-list">{visibleTimeEntries.map(entry => <article className="matter-invoice-card" key={entry.id}>
              <div className="matter-invoice-heading"><div><strong>{entry.description}</strong><span>{dateLabel(entry.work_date)} · {memberLabel(entry.user_id)}</span></div><span className={'invoice-status ' + (entry.billable ? 'partially_paid' : 'draft')}>{entry.billable ? 'Billable' : 'Non-billable'}</span></div>
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-medium tabular-nums">{Math.floor(entry.duration_minutes / 60)}h {entry.duration_minutes % 60}m</div>
                <div className="heading-actions">
                  {(entry.user_id === userId || canManage) && <Button size="sm" variant="outline" onClick={() => {
                    setEditingTimeEntryId(entry.id); setTimeDescription(entry.description);
                    setTimeDuration(String(entry.duration_minutes)); setTimeDate(entry.work_date);
                    setTimeBillable(entry.billable); setTimeEntryOpen(true);
                  }}><Pencil size={13}/> Correct</Button>}
                  {(entry.user_id === userId || canManage) && <Button size="sm" variant="ghost" disabled={deleteTimeMutation.isPending} onClick={() => {
                    if (window.confirm('Remove this time entry? The change will be recorded in the matter audit history.')) deleteTimeMutation.mutate(entry);
                  }} aria-label="Remove time entry"><Trash2 size={13}/></Button>}
                </div>
              </div>
            </article>)}</div>
          </> : <div className="empty-state compact"><CheckCircle2 size={20}/><p>{focusedTimeEntries.length ? 'No time entries match these filters.' : 'No time has been recorded for this matter.'}</p>{focusedTimeEntries.length > 0 && <Button size="sm" variant="outline" onClick={() => { setTimeSearch(''); setTimeBillingFilter('all'); setTimeFromDate(''); setTimeToDate(''); }}>Clear filters</Button>}</div>}
        </section>}
        {activeMatterId && activeMatterTab === 'preparation' && focusedMatter && <MatterPreparation firmId={firmId} communications={communications.filter(item => item.matter_id === activeMatterId)} matter={focusedMatter} events={matterEvents.filter(item => item.matter_id === activeMatterId)}
          checkedAt={profile.data.checkedAt} refreshing={profile.isFetching} refresh={() => void profile.refetch()}
          partial={[...profile.data.partialRegisters, ...(partialTasks ? ['tasks'] : []), ...(partialDocuments ? ['documents'] : [])]}
          tasks={focusedTasks} disclosures={disclosureItems.filter(item => item.matter_id === activeMatterId)} evidence={evidenceItems.filter(item => item.matter_id === activeMatterId)} parties={matterParties.filter(item => item.matter_id === activeMatterId)} documents={focusedDocuments} members={members} availability={preparationAvailability} onNavigate={tab => setActiveMatterTab(tab)}/>}
        {canManage && activeMatterId && activeMatterTab === 'brief' && <BriefBuilder key={[firmId,userId,clientId,activeMatterId].join('-')} userId={userId} firmId={firmId} clientId={clientId} matterId={activeMatterId}/>}
        {activeMatterId && activeMatterTab === 'dates' && <MatterDates matterId={activeMatterId}/>}
        {activeMatterId && activeMatterTab === 'people' && <MatterParties matterId={activeMatterId} onChanged={refresh}/>}
        {activeMatterId && activeMatterTab === 'disclosure' && (preparationAvailability.disclosure ? <MatterDisclosure matterId={activeMatterId} documents={focusedDocuments}/> : <div role="status" className="profile-section"><h2>Disclosure register unavailable</h2><p className="muted-copy">Apply the disclosure-register database migration before using this section.</p></div>)}
        {activeMatterId && activeMatterTab === 'evidence' && (preparationAvailability.evidence && preparationAvailability.custody ? <MatterEvidence matterId={activeMatterId} documents={focusedDocuments}/> : <div role="status" className="profile-section"><h2>Evidence register unavailable</h2><p className="muted-copy">Apply the evidence-register and custody-history database migrations before using this section.</p></div>)}
        {activeMatterId && activeMatterTab === 'chronology' && <MatterChronology key={[userId,firmId,clientId,activeMatterId,zone].join('-')} firmId={firmId} clientId={clientId} matterId={activeMatterId} zone={zone}/>}
        {activeMatterId && activeMatterTab === 'activity' &&
          <MatterCorrespondence key={activeMatterId} firmId={firmId} clientId={clientId} matterId={activeMatterId} />}
        {(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'activity') && <section className="profile-section matter-activity-section">
          <div className="section-heading">
            <div><h2>{activeMatterId ? 'Matter activity' : 'Recent matter activity'}</h2><p>{activeMatterId ? 'Up to 15 entries from the loaded matter records. The correspondence list in Activity pages through linked records.' : 'Up to 15 entries from the loaded records across this client’s matters.'}</p></div>
          </div>
          {matterActivity.length ? (
            <div className="activity-timeline">
              {matterActivity.map(item => (
                <article className="activity-item" key={item.id}>
                  <div className="activity-icon">{item.kind === 'payment' || item.kind === 'invoice' ? <Receipt size={15}/> : item.kind === 'task' ? <CheckCircle2 size={15}/> : item.kind === 'court' ? <BriefcaseBusiness size={15}/> : item.kind === 'disclosure' ? <ClipboardList size={15}/> : item.kind === 'evidence' || item.kind === 'custody' ? <ShieldCheck size={15}/> : <FileText size={15}/>}</div>
                  <div className="activity-content"><div className="activity-meta"><strong>{item.title}</strong><time>{dateLabel(item.at)}</time></div><p>{item.detail}</p></div>
                </article>
              ))}
            </div>
          ) : <p className="muted-copy">Matter activity will appear here as work is recorded.</p>}
        </section>}
      </>
    )}
    {workspaceMatters.length > 0 && (!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'tasks' || activeMatterTab === 'documents') && <div className="heading-actions matter-work-actions">{(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'tasks') && <Button size="sm" variant="outline" onClick={() => { setTaskMatter(activeMatterId || ''); setTaskAssignee(userId); setTaskOpen(true); }}><Plus size={14}/> Add task</Button>}{(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'documents') && <Button size="sm" variant="outline" onClick={() => { setDocumentMatter(activeMatterId || ''); setDocumentOpen(true); }}><FilePlus size={14}/> Add document record</Button>}</div>}
    {(!activeMatterId || activeMatterTab === 'overview' || activeMatterTab === 'documents') && <p className="sample-note">Add a document record here to track its name and status. To upload a file, open the Document Centre and choose this matter.</p>}
    {canManage && (!activeMatterId || activeMatterTab === 'billing') && <section className="profile-section matter-billing-section">
      <div className="section-heading"><div><h2>{activeMatterId ? 'Matter billing' : 'Invoices & payments'}</h2><p>{activeMatterId ? 'Invoices and payments associated with this matter.' : 'Invoices for this client and their matters.'}</p></div><Button size="sm" variant="outline" disabled={!workspaceMatters.length} onClick={() => { setInvoiceMatter(activeMatterId || ''); setIssuedOn(today); setInvoiceOpen(true); }}><Receipt size={14}/> Create invoice</Button></div>
      {!activeMatterId && (profile.data?.matterCount ?? 0) > workspaceMatters.length && <p role="status">This list includes invoices for this page of matters and all client-only invoices. Client-only invoices repeat across matter pages.</p>}
      {activeMatterId && canManage && <CostReview key={activeMatterId} firmId={firmId} matterId={activeMatterId} clientId={clientId}/> }
      <ProfilePages label="Invoices" offset={invoiceOffset} size={200} shown={invoices.length} total={profile.data.invoiceCount} change={setInvoiceOffset}/>
      {(profile.data?.paymentCount ?? 0) > payments.length && <p role="status">Recent payments only. Open the invoice in Billing for its full payment history.</p>}
      {invoices.filter(invoice => !activeMatterId || invoice.matter_id === activeMatterId).length ? <div className="profile-list">{invoices.filter(invoice => !activeMatterId || invoice.matter_id === activeMatterId).map(invoice => {
        const paid = paidByInvoice.get(invoice.id) ?? 0;
        const balance = ['paid','draft','void'].includes(invoice.status) ? 0 : Math.max(0, Number(invoice.amount_cents) - paid);
        const displayStatus = paymentTotalsReady && balance > 0 && invoice.due_on && invoice.due_on < today ? 'overdue' : invoice.status;
        return <article className="matter-invoice-card" key={invoice.id}>
          <div className="matter-invoice-heading"><div><strong>{invoice.number}</strong><span>{workspaceMatters.find(matter => matter.id === invoice.matter_id)?.title ?? (invoice.matter_id ? 'Matter' : 'Client invoice')} · Due {dateLabel(invoice.due_on)}</span></div><span className={'invoice-status ' + displayStatus}>{displayStatus.replaceAll('_',' ')}</span></div>
          <div className="invoice-amount-grid"><div><small>Invoice total</small><strong>{money(Number(invoice.amount_cents), invoice.currency)}</strong></div><div><small>Paid</small><strong>{paymentTotalsReady && !paymentTotalsQuery.isError ? money(paid, invoice.currency) : '—'}</strong></div><div><small>Outstanding</small><strong>{paymentTotalsReady && !paymentTotalsQuery.isError ? money(balance, invoice.currency) : '—'}</strong></div></div>
          {payments.filter(payment => payment.invoice_id === invoice.id).length > 0 && <div className="invoice-payment-history">{payments.filter(payment => payment.invoice_id === invoice.id).map(payment => <div key={payment.id}><span>{dateLabel(payment.paid_on)} · {(payment.method ?? 'Payment').replaceAll('_',' ')}</span><strong>{money(Number(payment.amount_cents), invoice.currency)}</strong><ReceiptButton firmId={firmId} invoiceId={payment.invoice_id} paymentId={payment.id}/></div>)}</div>}
          {!paymentTotalsReady && <p className="muted-copy" role="status">Loading complete payment totals…</p>}
          {paymentTotalsQuery.isError && <p className="text-sm text-destructive" role="alert">Payment totals could not be verified. Refresh before recording a payment.</p>}
          {paymentTotalsReady && !paymentTotalsQuery.isError && balance > 0 && !['paid','draft','void'].includes(invoice.status) && <div className="invoice-actions"><Button size="sm" variant="outline" onClick={() => { setPaymentInvoice(invoice.id); setPaymentAmount(decimalAmount(balance)); setPaymentDate(today); setPaymentOpen(true); }}><Wallet size={14}/> Record payment</Button></div>}
        </article>;
      })}</div> : <div className="empty-state compact"><Receipt size={20}/><p>No invoices have been created for these matters.</p></div>}
      <p className="sample-note">This records invoices and payments inside LegalOS. It does not yet send invoices, take card payments or connect to accounting software.</p>
    </section>}
    {activeMatterId && activeMatterTab === 'billing' && !canManage && <div className="notice-band">Billing records are restricted to firm owners and solicitors.</div>}


    {timeEntryOpen && activeMatterId && <Modal title={editingTimeEntryId ? "Correct matter time" : "Record matter time"} onClose={() => { if (!timeEntryMutation.isPending) { setTimeEntryOpen(false); setEditingTimeEntryId(""); } }}>
      <form className="form-stack" onSubmit={event => { event.preventDefault(); timeEntryMutation.mutate(); }}>
        <label>Work description<textarea className="field" required maxLength={1000} rows={3} value={timeDescription} onChange={event => setTimeDescription(event.target.value)} placeholder="Describe the work completed"/></label>
        <label>Duration (minutes)<input className="field" type="number" min="1" max="1440" step="1" required value={timeDuration} onChange={event => setTimeDuration(event.target.value)}/></label>
        <label>Work date<input className="field" type="date" required max={today} value={timeDate} onChange={event => setTimeDate(event.target.value)}/></label>
        <label className="inline-check"><input type="checkbox" checked={timeBillable} onChange={event => setTimeBillable(event.target.checked)}/> Billable work</label>
        <p className="sample-note">Corrections are permission-checked and added to the matter audit history. Time is not automatically added to an invoice.</p>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setTimeEntryOpen(false)}>Cancel</Button><Button type="submit" disabled={timeEntryMutation.isPending}>{timeEntryMutation.isPending ? 'Saving…' : editingTimeEntryId ? 'Save correction' : 'Save time entry'}</Button></div>
      </form>
    </Modal>}
    {editMatterOpen && focusedMatter && <Modal title="Edit matter details" onClose={() => setEditMatterOpen(false)} wide>
      <form className="form-stack" onSubmit={submitEditMatter}>
        <label>Matter name<input className="field" required maxLength={200} value={editMatterTitle} onChange={event => setEditMatterTitle(event.target.value)}/></label>
        <label>Reference<input className="field" maxLength={80} value={editMatterReference} onChange={event => setEditMatterReference(event.target.value)} placeholder="Matter reference"/></label>
        <label>Practice area<input className="field" maxLength={120} value={editMatterPracticeArea} onChange={event => setEditMatterPracticeArea(event.target.value)} placeholder="Practice area"/></label>
        <label>Status<select className="select-field" value={editMatterStatus} onChange={event => setEditMatterStatus(event.target.value as (typeof statuses)[number])}>{statuses.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
        <label>Court / registry<input className="field" maxLength={200} value={editMatterCourt} onChange={event => setEditMatterCourt(event.target.value)} placeholder="e.g. Brisbane Magistrates Court"/></label>
        <label>Charges / allegations<textarea className="field" rows={3} maxLength={4000} value={editMatterCharges} onChange={event => setEditMatterCharges(event.target.value)} placeholder="Record the charges as provided; verify against source documents."/></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label>Bail status<select className="select-field" value={editMatterBailStatus} onChange={event => setEditMatterBailStatus(event.target.value as typeof editMatterBailStatus)}><option value="n/a">Not applicable / not recorded</option><option value="bail">On bail</option><option value="remand">On remand</option><option value="none">No bail</option></select></label><label>Legal aid status<select className="select-field" value={editMatterLegalAidStatus} onChange={event => setEditMatterLegalAidStatus(event.target.value as typeof editMatterLegalAidStatus)}><option value="none">None / not recorded</option><option value="applied">Applied</option><option value="granted">Granted</option><option value="refused">Refused</option></select></label></div>
        <label>Legal aid reference<input className="field" maxLength={120} value={editMatterLegalAidReference} onChange={event => setEditMatterLegalAidReference(event.target.value)} placeholder="Application or grant reference"/></label>
        <label>Responsible solicitor<select className="select-field" value={editMatterAssignee} onChange={event => setEditMatterAssignee(event.target.value)}><option value="">Unassigned</option>{members.filter(member => member.role === 'owner' || member.role === 'solicitor').map(member => <option key={member.user_id} value={member.user_id}>{memberLabel(member.user_id)}</option>)}</select></label>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setEditMatterOpen(false)}>Cancel</Button><Button type="submit" disabled={editMatterMutation.isPending}>{editMatterMutation.isPending ? 'Saving…' : 'Save matter'}</Button></div>
      </form></Modal>}
    {invoiceOpen && <Modal title="Create invoice" onClose={() => setInvoiceOpen(false)}><form className="form-stack" onSubmit={submitInvoice}>
      {activeMatterId ? <p>Matter · {focusedMatter?.title}</p> : <RelatedMatter required firmId={firmId} clientId={clientId} value={invoiceMatter} change={setInvoiceMatter} matters={workspaceMatters}/>}
      {defaults.isError ? <p role="alert">Could not load billing settings. <button type="button" onClick={() => void defaults.refetch()}>Retry</button></p>
        : !defaults.data ? <p role="status">Loading billing settings…</p> : <>
          <label>Line item<input className="field" required maxLength={500} value={invoiceDescription} onChange={event => setInvoiceDescription(event.target.value)}/></label>
          <label>Amount before tax ({defaults.data.currency})<input className="field" required type="number" min="0.01" step="0.01" value={invoiceAmount} onChange={event => setInvoiceAmount(event.target.value)}/></label>
          <label>Invoice date<input className="field" required type="date" value={issuedOn} onChange={event => setIssuedOn(event.target.value)}/></label>
          <label>Due date<input className="field" min={issuedOn} type="date" value={invoiceDue} onChange={event => setInvoiceDue(event.target.value)}/></label>
          <p>{defaults.data.taxLabel} {defaults.data.taxRate}% · Total {preview ? money(preview.total, defaults.data.currency) : '—'}</p>
          <p className="sample-note">Billing assigns the invoice number automatically.</p>
        </>}
      <p className="sample-note">The invoice will be saved as a draft. No email or payment request is sent.</p>
      <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setInvoiceOpen(false)}>Cancel</Button><Button type="submit" disabled={invoiceMutation.isPending || !invoiceMatter || !preview || !defaults.isSuccess}>{invoiceMutation.isPending ? 'Saving…' : 'Create draft invoice'}</Button></div>
    </form></Modal>}
    {paymentOpen && <Modal title="Record payment" onClose={() => setPaymentOpen(false)}><form className="form-stack" onSubmit={submitPayment}>
      <label>Amount received ({selectedPaymentInvoice?.currency})<input className="field" required type="number" min="0.01" max={selectedPaymentBalanceCents > 0 ? decimalAmount(selectedPaymentBalanceCents) : undefined} step="0.01" value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)}/></label>
      <label>Payment method<select className="select-field" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label>
      <label>Date received<input className="field" type="date" required value={paymentDate} onChange={event => setPaymentDate(event.target.value)}/></label>
      <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setPaymentOpen(false)}>Cancel</Button><Button type="submit" disabled={paymentMutation.isPending}>{paymentMutation.isPending ? 'Saving…' : 'Record payment'}</Button></div>
    </form></Modal>}
    {matterOpen && <Modal title={`Open matter for ${profile.data.client.name}`} onClose={() => setMatterOpen(false)} wide><form className="form-stack" onSubmit={submitMatter}>
      {profile.data.matterCount > 0 && <div className="notice-band" role="group" aria-label="Existing matters confirmation">
        <strong>This client already has {profile.data.matterCount} matter{profile.data.matterCount === 1 ? '' : 's'}.</strong>
        <p>Before opening another matter, check that it is genuinely a separate legal engagement and not work that belongs in an existing matter.</p>
        <ul className="mt-2 list-disc pl-5">{matters.slice(0, 8).map(existing => <li key={existing.id}>{existing.title}{existing.reference ? ' · ' + existing.reference : ''} · {existing.status.replaceAll('_', ' ')}</li>)}</ul>
        <label className="inline-check mt-3"><input type="checkbox" checked={matterDuplicateConfirmed} onChange={event => setMatterDuplicateConfirmed(event.target.checked)}/> I have reviewed these matters and understand this will create an additional matter for this client.</label>
      </div>}
      <label>Matter name<input className="field" required maxLength={200} value={matterTitle} onChange={event => setMatterTitle(event.target.value)} placeholder="e.g. Sale of residential property"/></label>
      <label>Matter number<input className="field" maxLength={80} value={reference} onChange={event => setReference(event.target.value)} placeholder="e.g. 2026-001"/></label>
      <label>Practice area<input className="field" maxLength={120} value={practiceArea} onChange={event => setPracticeArea(event.target.value)} placeholder="e.g. Criminal defence"/></label>
      <label>Court / registry<input className="field" maxLength={200} value={matterCourt} onChange={event => setMatterCourt(event.target.value)} placeholder="e.g. Brisbane Magistrates Court"/></label>
      <label>Charges / allegations<textarea className="field" rows={3} maxLength={4000} value={matterCharges} onChange={event => setMatterCharges(event.target.value)} placeholder="Record charges as provided; verify against source documents."/></label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label>Bail status<select className="select-field" value={matterBailStatus} onChange={event => setMatterBailStatus(event.target.value as typeof matterBailStatus)}><option value="n/a">Not applicable / not recorded</option><option value="bail">On bail</option><option value="remand">On remand</option><option value="none">No bail</option></select></label><label>Legal aid status<select className="select-field" value={matterLegalAidStatus} onChange={event => setMatterLegalAidStatus(event.target.value as typeof matterLegalAidStatus)}><option value="none">None / not recorded</option><option value="applied">Applied</option><option value="granted">Granted</option><option value="refused">Refused</option></select></label></div>
      <label>Legal aid reference<input className="field" maxLength={120} value={matterLegalAidReference} onChange={event => setMatterLegalAidReference(event.target.value)} placeholder="Application or grant reference"/></label>
      <label>Responsible solicitor<select className="select-field" value={assignee} onChange={event => setAssignee(event.target.value)}><option value="">Assign to me</option>{members.filter(member => member.role === 'owner' || member.role === 'solicitor').map(member => <option key={member.user_id} value={member.user_id}>{memberLabel(member.user_id)} ({member.role})</option>)}</select></label>
      <label>Initial status<select className="select-field" value={status} onChange={event => setStatus(event.target.value as (typeof statuses)[number])}>{statuses.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
      <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setMatterOpen(false)}>Cancel</Button><Button type="submit" disabled={matterMutation.isPending || (profile.data.matterCount > 0 && !matterDuplicateConfirmed)}>{matterMutation.isPending ? 'Opening…' : matters.length > 0 ? 'Open additional matter' : 'Open matter'}</Button></div>
    </form></Modal>}
    {taskOpen && <Modal title="Add matter task" onClose={() => setTaskOpen(false)}><form className="form-stack" onSubmit={submitTask}>
      <label>Matter<select required className="select-field" value={taskMatter} onChange={event => setTaskMatter(event.target.value)}><option value="">Choose a matter</option>{workspaceMatters.map(matter => <option key={matter.id} value={matter.id}>{matter.title}</option>)}</select></label>
      <label>Task<input className="field" required maxLength={200} value={taskTitle} onChange={event => setTaskTitle(event.target.value)} placeholder="e.g. Prepare and send draft contract"/></label>
      <label>Due date and time ({draftZone})<input className="field" type="datetime-local" value={taskDue} onChange={event => setTaskDue(event.target.value)}/></label>
      <label>Assign to<select className="select-field" value={taskAssignee} onChange={event => setTaskAssignee(event.target.value)}><option value="">Me</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{memberLabel(member.user_id)} ({member.role})</option>)}</select></label>
      <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setTaskOpen(false)}>Cancel</Button><Button type="submit" disabled={taskMutation.isPending || !taskMatter}>{taskMutation.isPending ? 'Saving…' : 'Create task'}</Button></div>
    </form></Modal>}
    {documentOpen && <Modal title="Add document record" onClose={() => setDocumentOpen(false)}><form className="form-stack" onSubmit={submitDocument}>
      <label>Matter<select required className="select-field" value={documentMatter} onChange={event => setDocumentMatter(event.target.value)}><option value="">Choose a matter</option>{workspaceMatters.map(matter => <option key={matter.id} value={matter.id}>{matter.title}</option>)}</select></label>
      <label>Document name<input className="field" required maxLength={240} value={documentName} onChange={event => setDocumentName(event.target.value)} placeholder="e.g. Signed costs agreement"/></label>
      <label>Category<input className="field" maxLength={120} value={documentCategory} onChange={event => setDocumentCategory(event.target.value)} placeholder="e.g. Costs agreement, correspondence"/></label>
      <label>Status<select className="select-field" value={documentStatus} onChange={event => setDocumentStatus(event.target.value)}><option value="draft">Draft</option><option value="received">Received</option><option value="reviewed">Reviewed</option><option value="final">Final</option><option value="archived">Archived</option></select></label>
      <p className="sample-note">This creates a document register entry only; it does not upload or store the file.</p>
      <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setDocumentOpen(false)}>Cancel</Button><Button type="submit" disabled={documentMutation.isPending || !documentMatter}>{documentMutation.isPending ? 'Saving…' : 'Add record'}</Button></div>
    </form></Modal>}
  </section>;
}

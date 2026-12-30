import { releaseNotice } from '@/lib/legalos/quarantine';
import { parseCents, parseQuantity } from '@/lib/legalos/billing-decimal';
import { useScheduleZone } from './schedule-zone';
import { dateKeyAt, deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Camera, CalendarPlus, Clock3, ListPlus, Plus, Trash2, UserRoundPlus, Pause, Play, RotateCcw, BriefcaseBusiness, MessageSquare, Receipt, Inbox, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { uploadLegalDocument } from '@/lib/legalos/resumable-document-upload';
import * as Dialog from '@radix-ui/react-dialog';
import { useFirm } from './firm-context';
import { createFirmDocumentUpload, createFirmTask, failFirmDocumentVersion, finalizeFirmDocumentVersion, getFirmMatterDirectory, markFirmDocumentUploadFailed, recordFirmDocumentVersionChecksum } from '@/lib/legalos/firm.functions';
import { createMatterEvent } from '@/lib/legalos/events.functions';
import { createFirmInvoice, getFirmBillingDefaults } from '@/lib/legalos/billing.functions';
import { addClientActivity, addMatterTimeEntry, createClientMatter, getExistingClientMatters, createCrmClient, createCrmEnquiry, findContactMatches, getMatterCreationClients } from '@/lib/legalos/crm.functions';
import { EVENT_KINDS, EVENT_KIND_LABELS, type EventKind } from '@/lib/legalos/event-utils';
import { imagesToPdf, scanFileName } from '@/lib/legalos/scan-utils';
import { useInvalidateDates } from './use-invalidate-dates';

type Mode = 'date' | 'task' | 'scan' | 'time' | 'client' | 'enquiry' | 'note' | 'matter' | 'communication' | 'invoice';
type TimerState = { matterId: string; description: string; accumulatedSeconds: number; startedAt: number | null };

const timerStorageKey = (firmId: string) => `legalos:quick-add-timer:${firmId}`;
const emptyTimer: TimerState = { matterId: '', description: '', accumulatedSeconds: 0, startedAt: null };

const formatTimerElapsed = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hours, minutes, secs].map(value => String(value).padStart(2, '0')).join(':');
};

export function QuickAdd({taskDraft='',dismissDraft}:{taskDraft?:string;dismissDraft?:()=>void}={}) {
  const { firm, role } = useFirm();
  const canOpenMatters = role === 'owner' || role === 'solicitor';
  const firmId = firm?.id ?? '';
  const [open, setOpen] = useState(false);
  const [timer, setTimer] = useState<TimerState>(emptyTimer);
  const [timerReady, setTimerReady] = useState(false);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    if (!firmId) return;
    try {
      const stored = localStorage.getItem(timerStorageKey(firmId));
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<TimerState>;
        if (typeof parsed.accumulatedSeconds === 'number' && (parsed.startedAt === null || typeof parsed.startedAt === 'number')) {
          setTimer({ matterId: '', description: '', accumulatedSeconds: Math.max(0, parsed.accumulatedSeconds), startedAt: parsed.startedAt ?? null });
        }
      }
    } catch { /* A damaged local timer must never block the workspace. */ }
    setTimerReady(true);
  }, [firmId]);

  useEffect(() => {
    if (!firmId || !timerReady) return;
    try { localStorage.setItem(timerStorageKey(firmId), JSON.stringify({ accumulatedSeconds: timer.accumulatedSeconds, startedAt: timer.startedAt })); } catch { /* Timer remains usable for this session. */ }
  }, [firmId, timer, timerReady]);

  useEffect(() => {
    if (!timer.startedAt) return;
    const interval = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [timer.startedAt]);

  const timerElapsedSeconds = timer.accumulatedSeconds + (timer.startedAt ? Math.max(0, Math.floor((clock - timer.startedAt) / 1000)) : 0);
  if (!firmId) return null;
  const close=()=>{setOpen(false);dismissDraft?.()};
  return <Dialog.Root open={open||!!taskDraft} onOpenChange={next=>next?setOpen(true):close()}>
    <Dialog.Trigger asChild>
      <Button size="sm" title="Quick add" className="quick-add-trigger" aria-label={timer.startedAt ? `Quick add, timer running ${formatTimerElapsed(timerElapsedSeconds)}` : timer.accumulatedSeconds ? `Quick add, timer paused ${formatTimerElapsed(timerElapsedSeconds)}` : 'Quick add'}>
        <Plus size={14}/><span className="quick-add-label">Quick add</span>
        {(timer.startedAt || timer.accumulatedSeconds > 0) && <span className="ml-2 inline-flex items-center gap-1 text-xs font-mono tabular-nums"><Clock3 size={13}/><span className="quick-add-label">{formatTimerElapsed(timerElapsedSeconds)}{timer.startedAt ? ' · Running' : ' · Paused'}</span></span>}
      </Button>
    </Dialog.Trigger>
    {(open||taskDraft) && <QuickAddDialog taskDraft={taskDraft} firmId={firmId} canOpenMatters={canOpenMatters} timer={timer} setTimer={setTimer} clock={clock} onClose={close}/>}
  </Dialog.Root>;
}

function QuickAddDialog({ taskDraft, firmId, canOpenMatters, timer, setTimer, clock, onClose }: { taskDraft:string; firmId: string; canOpenMatters: boolean; timer: TimerState; setTimer: (value: TimerState | ((current: TimerState) => TimerState)) => void; clock: number; onClose: () => void }) {
  const zone = useScheduleZone(true);
  const queryClient = useQueryClient();
  const invalidateDates = useInvalidateDates();
  const loadMatters = useServerFn(getFirmMatterDirectory);
  const addEvent = useServerFn(createMatterEvent);
  const addTask = useServerFn(createFirmTask);
  const addTimeEntry = useServerFn(addMatterTimeEntry);
  const addClient = useServerFn(createCrmClient);
  const addEnquiry = useServerFn(createCrmEnquiry);
  const loadContactMatches = useServerFn(findContactMatches);
  const createMatter = useServerFn(createClientMatter);
  const addNote = useServerFn(addClientActivity);
  const loadClients = useServerFn(getMatterCreationClients);
  const createInvoice = useServerFn(createFirmInvoice);
  const loadBillingDefaults = useServerFn(getFirmBillingDefaults);
  const invoiceCreationKey = useRef('');
  const startUpload = useServerFn(createFirmDocumentUpload);
  const finalize = useServerFn(finalizeFirmDocumentVersion);
  const failVersion = useServerFn(failFirmDocumentVersion);
  const markFailed = useServerFn(markFirmDocumentUploadFailed);
  const [mode, setMode] = useState<Mode>(() => taskDraft?'task':timer.startedAt || timer.accumulatedSeconds > 0 ? 'time' : 'date');
  const [search, setSearch] = useState('');
  const [matterId, setMatterId] = useState('');
  const [kind, setKind] = useState<EventKind>('mention');
  const [startsAt, setStartsAt] = useState('');
  const [court, setCourt] = useState('');
  const [taskTitle, setTaskTitle] = useState(taskDraft);
  const [dueAt, setDueAt] = useState('');
  const [pages, setPages] = useState<File[]>([]);
  const [scanLabel, setScanLabel] = useState('');
  const [timeDescription, setTimeDescription] = useState('');
  const [timeMinutes, setTimeMinutes] = useState('15');
  const [timeDate, setTimeDate] = useState(dateKeyAt(new Date(), zone));
  const [billable, setBillable] = useState(true);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientType, setClientType] = useState<'individual' | 'business'>('individual');
  const [enquiryName, setEnquiryName] = useState('');
  const [enquiryEmail, setEnquiryEmail] = useState('');
  const [enquiryPhone, setEnquiryPhone] = useState('');
  const [enquiryPracticeArea, setEnquiryPracticeArea] = useState('');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [enquiryLeadSource, setEnquiryLeadSource] = useState<'website' | 'phone' | 'email' | 'referral' | 'repeat_client' | 'walk_in' | 'other'>('phone');
  const [enquiryReferralDetails, setEnquiryReferralDetails] = useState('');
  const [enquiryUrgency, setEnquiryUrgency] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [enquiryMatchInput, setEnquiryMatchInput] = useState({ email: '', phone: '' });
  const [noteClientId, setNoteClientId] = useState('');
  const [noteMatterId, setNoteMatterId] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [communicationClientId, setCommunicationClientId] = useState('');
  const [communicationMatterId, setCommunicationMatterId] = useState('');
  const [communicationChannel, setCommunicationChannel] = useState<'email' | 'phone' | 'meeting' | 'other'>('email');
  const [communicationDirection, setCommunicationDirection] = useState<'inbound' | 'outbound'>('outbound');
  const [communicationSubject, setCommunicationSubject] = useState('');
  const [communicationBody, setCommunicationBody] = useState('');
  const [communicationOccurredAt, setCommunicationOccurredAt] = useState(() => wallInput(new Date().toISOString(), zone));
  const [matterClientId, setMatterClientId] = useState('');
  const [newMatterTitle, setNewMatterTitle] = useState('');
  const [newMatterReference, setNewMatterReference] = useState('');
  const [newMatterPracticeArea, setNewMatterPracticeArea] = useState('');
  const [confirmSeparateMatter, setConfirmSeparateMatter] = useState(false);
  const [invoiceClientId, setInvoiceClientId] = useState('');
  const [invoiceDescription, setInvoiceDescription] = useState('Professional services');
  const [invoiceQuantity, setInvoiceQuantity] = useState('1');
  const [invoiceUnitPrice, setInvoiceUnitPrice] = useState('');
  const [invoiceIssuedOn, setInvoiceIssuedOn] = useState(dateKeyAt(new Date(), zone));
  const [invoiceDueOn, setInvoiceDueOn] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');

  const [lookupTerm, setLookupTerm] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setLookupTerm(search.trim().slice(0, 200)), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const matters = useQuery({
    queryKey: ['firm', firmId, 'quick-add-matters', lookupTerm, mode === 'invoice' ? 'all' : 'open'],
    queryFn: () => loadMatters({ data: { firmId, limit: 30, search: lookupTerm || undefined, openOnly: mode !== 'invoice' } }),
    enabled: !!firmId && !['client', 'matter', 'enquiry'].includes(mode),
  });
  const matterRows = matters.data?.matters ?? [];
  const billingDefaultsQuery = useQuery({
    queryKey: ['firm', firmId, 'billing-defaults'],
    queryFn: () => loadBillingDefaults({ data: { firmId } }),
    enabled: mode === 'invoice',
    staleTime: 60_000,
  });
  const getExisting = useServerFn(getExistingClientMatters);
  const existing = useQuery({
    queryKey: ['firm', firmId, 'existing-matters', matterClientId],
    queryFn: () => getExisting({ data: { firmId, clientId: matterClientId } }),
    enabled: mode === 'matter' && !!firmId && !!matterClientId,
  });
  const clientsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'matter-creation-clients', lookupTerm],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadClients({ data: { firmId, offset: pageParam, search: lookupTerm } }),
    getNextPageParam: (page, pages) => page.length === 50 ? pages.length * 50 : undefined,
    enabled: mode === 'note' || mode === 'matter' || mode === 'communication' || mode === 'invoice',
  });
  const clientOptions = clientsQuery.data?.pages.flat() ?? [];
  const clientPaging = clientsQuery.isError
    ? <Button type="button" onClick={() => clientsQuery.refetch()}>Retry loading clients</Button>
    : clientsQuery.hasNextPage && <Button type="button" disabled={clientsQuery.isFetching} onClick={() => clientsQuery.fetchNextPage()}>Load more clients</Button>;
  const getClientName = (clientId: string | null) => matters.data?.clients.find(client => client.id === clientId)?.name;
  useEffect(() => {
    const timeout = window.setTimeout(() => setEnquiryMatchInput({ email: enquiryEmail.trim(), phone: enquiryPhone.trim() }), 400);
    return () => window.clearTimeout(timeout);
  }, [enquiryEmail, enquiryPhone]);
  const enquiryMatches = useQuery({
    queryKey: ['firm', firmId, 'quick-add-enquiry-matches', enquiryMatchInput.email, enquiryMatchInput.phone],
    queryFn: () => loadContactMatches({ data: { firmId, email: enquiryMatchInput.email, phone: enquiryMatchInput.phone } }),
    enabled: mode === 'enquiry' && (!!enquiryMatchInput.email || !!enquiryMatchInput.phone),
    staleTime: 30_000,
  });
  const enquiryMatchesCurrentInput = enquiryMatchInput.email === enquiryEmail.trim() && enquiryMatchInput.phone === enquiryPhone.trim();
  const possibleExistingClientsForEnquiry = enquiryMatchesCurrentInput ? enquiryMatches.data?.clients ?? [] : [];
  const possibleExistingEnquiries = enquiryMatchesCurrentInput
    ? (enquiryMatches.data?.enquiries ?? []).filter(item => !['converted', 'declined'].includes(item.status))
    : [];
  const enquiryMatchCheckPending = !!(enquiryEmail.trim() || enquiryPhone.trim()) && (!enquiryMatchesCurrentInput || enquiryMatches.isFetching);
  const invoiceClientRows: Array<{ id: string; name: string }> = clientOptions.map(client => ({ id: client.id, name: client.name }));
  if (invoiceClientId && !invoiceClientRows.some(client => client.id === invoiceClientId)) {
    const linkedClient = matters.data?.clients.find(client => client.id === invoiceClientId);
    if (linkedClient) invoiceClientRows.push({ id: linkedClient.id, name: linkedClient.name });
  }
  const matterOptions = matterRows.map(matter => <option key={matter.id} value={matter.id}>{[getClientName(matter.client_id), matter.reference, matter.title].filter(Boolean).join(' · ')}</option>);
  const elapsedSeconds = timer.accumulatedSeconds + (timer.startedAt ? Math.max(0, Math.floor((clock - timer.startedAt) / 1000)) : 0);


  const save = useMutation({
    mutationFn: async () => {
      if (mode === 'date') {
        if (!matterId) throw new Error('Choose a matter first.');
        const start = new Date(deadlineInstant(startsAt, zone));
        if (Number.isNaN(start.getTime())) throw new Error('Enter the date and time.');
        await addEvent({ data: { firmId, matterId, kind, title: EVENT_KIND_LABELS[kind], startsAt: start.toISOString(), court } });
        return 'Date added.';
      }
      if (mode === 'task') {
        if (!taskTitle.trim()) throw new Error('Enter what needs doing.');
        const due = dueAt ? new Date(deadlineInstant(dueAt, zone)) : null;
        if (due && Number.isNaN(due.getTime())) throw new Error('Enter a valid due time.');
        await addTask({ data: { firmId, title: taskTitle.trim(), matterId, dueAt: due ? due.toISOString() : '' } });
        return 'Task added.';
      }
      if (mode === 'time') {
        const selectedMatter = timer.matterId || matterId;
        const description = (timer.description || timeDescription).trim();
        const manualMinutes = Number(timeMinutes);
        if (elapsedSeconds === 0 && (!Number.isInteger(manualMinutes) || manualMinutes < 1 || manualMinutes > 1440)) throw new Error('Enter a whole number of minutes between 1 and 1440.');
        const seconds = elapsedSeconds > 0 ? elapsedSeconds : manualMinutes * 60;
        const durationMinutes = Math.ceil(seconds / 60);
        if (!selectedMatter) throw new Error('Choose a matter for this time entry.');
        if (!description) throw new Error('Describe the work performed.');
        if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) throw new Error('Time must be between 1 minute and 24 hours.');
        if (timer.startedAt) setTimer(current => ({ ...current, accumulatedSeconds: seconds, startedAt: null }));
        await addTimeEntry({ data: { firmId, matterId: selectedMatter, description, durationMinutes, workDate: timeDate, billable } });
        setTimer(emptyTimer);
        return `Recorded ${durationMinutes} minute${durationMinutes === 1 ? '' : 's'}.`;
      }
      if (mode === 'invoice') {
        if (!canOpenMatters) throw new Error('Billing access is restricted to firm owners and solicitors.');
        if (!invoiceClientId) throw new Error('Choose a client for this invoice.');
        const description = invoiceDescription.trim();
        const quantity = parseQuantity(invoiceQuantity);
        const unitPriceCents = parseCents(invoiceUnitPrice);
        if (!description || description.length > 500) throw new Error('Enter a line-item description of up to 500 characters.');
        if (!Number.isFinite(quantity)) throw new Error('Enter a quantity greater than zero and at most 1,000,000 with up to three decimal places.');
        if (!Number.isFinite(unitPriceCents)) throw new Error('Enter a valid unit price with up to two decimal places.');
        if (!invoiceIssuedOn) throw new Error('Choose an invoice date.');
        if (invoiceDueOn && invoiceDueOn < invoiceIssuedOn) throw new Error('The due date cannot be earlier than the invoice date.');
        if (!invoiceCreationKey.current) invoiceCreationKey.current = crypto.randomUUID();
        const selectedMatter = matterId ? matterRows.find(item => item.id === matterId) : null;
        if (matterId && (!selectedMatter || selectedMatter.client_id !== invoiceClientId)) throw new Error('Choose a matter belonging to the selected client.');
        await createInvoice({ data: {
          firmId, matterId: matterId || null, clientId: invoiceClientId,
          issuedOn: invoiceIssuedOn, dueOn: invoiceDueOn || null,
          notes: invoiceNotes.trim(), idempotencyKey: invoiceCreationKey.current,
          items: [{ description, quantity, unitPriceCents }],
        } });
        return 'Draft invoice created. Review it in Billing before issuing it to the client.';
      }
      if (mode === 'matter') {
        if (!canOpenMatters) throw new Error('Only firm owners and solicitors can open matters.');
        if (matterClientId && (!existing.isSuccess || existing.isFetching)) throw new Error('Check existing matters first.');
        if (!matterClientId) throw new Error('Choose a client for this matter.');
        if (!newMatterTitle.trim()) throw new Error('Enter a matter title.');
        await createMatter({ data: { firmId, clientId: matterClientId, title: newMatterTitle.trim(), reference: newMatterReference.trim(), practiceArea: newMatterPracticeArea.trim(), status: 'new', confirmExistingMatter: confirmSeparateMatter } });
        return 'Matter opened.';
      }
      if (mode === 'communication') {
        if (!communicationClientId) throw new Error('Choose the client this communication relates to.');
        if (!communicationBody.trim()) throw new Error('Enter the communication details.');
        const occurred = new Date(deadlineInstant(communicationOccurredAt, zone));
        if (!Number.isFinite(occurred.getTime())) throw new Error('Enter a valid date and time.');
        await addNote({ data: {
          firmId, clientId: communicationClientId, matterId: communicationMatterId,
          channel: communicationChannel, direction: communicationDirection,
          subject: communicationSubject.trim(), body: communicationBody.trim(),
          occurredAt: occurred.toISOString(),
        } });
        return 'Communication added to the client history.';
      }
      if (mode === 'note') {
        if (!noteClientId) throw new Error('Choose a client for this note.');
        if (!noteBody.trim()) throw new Error('Enter the note before saving.');
        await addNote({ data: { firmId, clientId: noteClientId, matterId: noteMatterId, channel: 'internal_note', body: noteBody.trim(), occurredAt: new Date().toISOString() } });
        return 'Note saved to the client activity history.';
      }
      if (mode === 'enquiry') {
        if (!enquiryName.trim()) throw new Error("Enter the enquirer's name.");
        await addEnquiry({ data: {
          firmId, name: enquiryName.trim(), email: enquiryEmail.trim(), phone: enquiryPhone.trim(),
          practice_area: enquiryPracticeArea.trim(), message: enquiryMessage.trim(), status: 'new',
          lead_source: enquiryLeadSource, referral_details: enquiryLeadSource === 'referral' ? enquiryReferralDetails.trim() : '',
          urgency: enquiryUrgency, conflict_check_status: 'not_started',
        } });
        return 'Enquiry recorded. Complete the conflict check in Clients & enquiries before proceeding.';
      }
      if (mode === 'client') {
        if (!clientName.trim()) throw new Error('Enter the client name.');
        await addClient({ data: { firmId, name: clientName.trim(), email: clientEmail.trim(), phone: clientPhone.trim(), client_type: clientType, status: 'active' } });
        return 'Client created.';
      }
      if (!matterId) throw new Error('Choose a matter first.');
      const pdfBytes = await imagesToPdf(pages);
      const name = scanFileName(new Date(), scanLabel);
      const file = new File([pdfBytes as BlobPart], name, { type: 'application/pdf' });
      const record = await startUpload({ data: { firmId, name, category: 'Scans', status: 'received', clientId: '', matterId, folderId: '', fileSize: file.size } });
      if (!record?.storage_path || !record.id || !record.version_id || !record.mime_type) {
        if (record?.id) {
          try { await markFailed({ data: { firmId, documentId: record.id } }); } catch { /* preserve preparation error */ }
        }
        throw new Error('The secure upload could not be prepared.');
      }
      let contentSha256: string;
      try {
        // Scans must use the same signature validation, checksum and resumable
        // upload pipeline as files added through the Document Centre.
        contentSha256 = await uploadLegalDocument(file, record.storage_path, record.mime_type);
      } catch (uploadError) {
        try { await failVersion({ data: { firmId, versionId: record.version_id } }); } catch { /* keep original error */ }
        try { await markFailed({ data: { firmId, documentId: record.id } }); } catch { /* keep original error */ }
        throw uploadError;
      }
      try {
        await recordFirmDocumentVersionChecksum({ data: { firmId, versionId: record.version_id, contentSha256 } });
        const { quarantine } = await finalize({ data: { firmId, versionId: record.version_id } });
        const notice = releaseNotice(quarantine);
        if (notice) return notice;
      } catch (finalizeError) {
        try { await failVersion({ data: { firmId, versionId: record.version_id } }); } catch { /* keep original error */ }
        throw finalizeError;
      }
      return `Scan filed (${pages.length} page${pages.length === 1 ? '' : 's'}).`;
    },
    onSuccess: async message => {
      if (message === releaseNotice('pending') || message === releaseNotice('blocked')) toast.warning(message);
      else toast.success(message);
      if (message.startsWith('Draft invoice created')) invoiceCreationKey.current = '';
      await Promise.all([
        invalidateDates(),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'crm-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'client-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'communications'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-creation-clients'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
      ]);
      onClose();
    },
    onError: error => toast.error(error.message),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); if (mode === 'scan' && !pages.length) { toast.error('Take at least one photo.'); return; } save.mutate(); };
  const modes = [
    { id: 'date' as const, label: 'Date or deadline', icon: CalendarPlus },
    { id: 'task' as const, label: 'Task', icon: ListPlus },
    { id: 'time' as const, label: 'Time', icon: Clock3 },
    { id: 'client' as const, label: 'Client', icon: UserRoundPlus },
    { id: 'enquiry' as const, label: 'Enquiry', icon: Inbox },
    { id: 'note' as const, label: 'Note', icon: ListPlus },
    { id: 'communication' as const, label: 'Communication', icon: MessageSquare },
    ...(canOpenMatters ? [{ id: 'matter' as const, label: 'Matter', icon: BriefcaseBusiness }, { id: 'invoice' as const, label: 'Invoice', icon: Receipt }] : []),
    { id: 'scan' as const, label: 'Scan', icon: Camera },
  ];

  const updateTimer = (patch: Partial<TimerState>) => setTimer(current => ({ ...current, ...patch }));
  const startTimer = () => {
    if (!(timer.matterId || matterId)) { toast.error('Choose a matter before starting the timer.'); return; }
    if (!(timer.description || timeDescription).trim()) { toast.error('Add a short description before starting the timer.'); return; }
    if (!timer.startedAt) updateTimer({ matterId: matterId || timer.matterId, description: timeDescription || timer.description, startedAt: Date.now() });
  };
  const pauseTimer = () => {
    if (!timer.startedAt) return;
    updateTimer({ accumulatedSeconds: elapsedSeconds, startedAt: null });
  };
  const resetTimer = () => {
    if (timer.startedAt && !window.confirm('Discard the running timer?')) return;
    setTimer(emptyTimer);
  };

  const fields = useRef<HTMLDivElement>(null);
  const changeMode = (next: Mode) => {
    if (next === mode || save.isPending) return;
    save.reset();
    setMode(next);
    if (fields.current) fields.current.scrollTop = 0;
  };

  return <Dialog.Portal>
    <Dialog.Overlay className="quick-add-overlay">
      <Dialog.Content className="quick-add-panel" aria-describedby={undefined}
        onEscapeKeyDown={event => { if (save.isPending) event.preventDefault(); }}
        onInteractOutside={event => event.preventDefault()}>
        <header>
          <Dialog.Title>Quick add</Dialog.Title>
          <Dialog.Close asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Close quick add" disabled={save.isPending}><X/></Button>
          </Dialog.Close>
        </header>
        <div className="quick-add-modes" role="group" aria-label="Choose what to add">
          {modes.map(({ id, label, icon: Icon }) =>
            <Button key={id} type="button" variant="ghost" disabled={save.isPending}
              aria-pressed={mode === id} onClick={() => changeMode(id)}>
              <Icon size={16}/> {label}
            </Button>)}
        </div>
        <label className="quick-add-picker">Add
          <select className="select-field" value={mode} disabled={save.isPending}
            onChange={event => changeMode(event.target.value as Mode)}>
            {modes.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
        <form className="quick-add-form" onSubmit={submit} aria-busy={save.isPending}>
          <div ref={fields} className="form-stack quick-add-fields">
            {['date', 'scan'].includes(mode) && <>
              <label>Find matter<input className="field" placeholder="Client name, reference or title" value={search} onChange={event => setSearch(event.target.value)}/></label>
              <label>Matter<select className="select-field" required value={matterId} onChange={event => setMatterId(event.target.value)}><option value="">{matters.isPending ? 'Loading…' : matterRows.length ? 'Choose a matter' : 'No matters found'}</option>{matterOptions}</select></label>
            </>}
            {mode === 'date' && <>
              <label>What is it<select className="select-field" value={kind} onChange={event => { const nextKind = event.target.value as EventKind; setKind(nextKind); if (nextKind === 'filing_deadline' || nextKind === 'disclosure_due') setCourt(''); }}>{EVENT_KINDS.map(value => <option key={value} value={value}>{EVENT_KIND_LABELS[value]}</option>)}</select></label>
              <label>Date and time ({zone})<input className="field" type="datetime-local" required value={startsAt} onChange={event => setStartsAt(event.target.value)}/></label>
              {kind !== 'filing_deadline' && kind !== 'disclosure_due' && <label>Court or location (optional)<input className="field" maxLength={200} value={court} onChange={event => setCourt(event.target.value)}/></label>}
            </>}
            {mode === 'task' && <>
              <label>What needs doing<input className="field" required maxLength={200} autoFocus value={taskTitle} onChange={event => setTaskTitle(event.target.value)}/></label>
              <label>Matter (optional)<select className="select-field" value={matterId} onChange={event => setMatterId(event.target.value)}><option value="">General task</option>{matterOptions}</select></label>
              <label>Due (optional, {zone})<input className="field" type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)}/></label>
            </>}
            {mode === 'time' && <>
              <label>Find matter<input className="field" placeholder="Client name, reference or title" value={search} onChange={event => setSearch(event.target.value)}/></label>
              <label>Matter<select className="select-field" required value={timer.matterId || matterId} onChange={event => { setMatterId(event.target.value); updateTimer({ matterId: event.target.value }); }}><option value="">{matters.isPending ? 'Loading…' : matterRows.length ? 'Choose a matter' : 'No matters found'}</option>{matterOptions}</select></label>
              <label>Work description<input className="field" required maxLength={1000} placeholder="e.g. Reviewed brief and prepared advice" value={timer.description || timeDescription} onChange={event => { setTimeDescription(event.target.value); updateTimer({ description: event.target.value }); }}/></label>
              <div className="rounded-lg border p-3 space-y-3">
                <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">Matter timer</span><strong className="font-mono text-xl tabular-nums" aria-live="off">{formatTimerElapsed(elapsedSeconds)}</strong></div>
                <div className="flex flex-wrap gap-2">
                  {!timer.startedAt ? <Button type="button" size="sm" onClick={startTimer}><Play size={14}/> {elapsedSeconds ? 'Resume' : 'Start timer'}</Button> : <Button type="button" size="sm" variant="outline" onClick={pauseTimer}><Pause size={14}/> Pause</Button>}
                  <Button type="button" size="sm" variant="ghost" onClick={resetTimer}><RotateCcw size={14}/> Reset</Button>
                </div>
                <p className="muted-copy">The timer continues while you navigate elsewhere in LegalOS. Its duration survives a refresh; for privacy, matter details and work descriptions are not stored in browser storage, so reselect them after a full reload.</p>
              </div>
              {!timer.startedAt && <label>Manual duration (minutes)<input className="field" type="number" min="1" max="1440" step="1" value={timeMinutes} onChange={event => setTimeMinutes(event.target.value)}/></label>}
              <label>Work date<input className="field" type="date" max={dateKeyAt(new Date(), zone)} required value={timeDate} onChange={event => setTimeDate(event.target.value)}/></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={billable} onChange={event => setBillable(event.target.checked)}/> Billable time</label>
            </>}
            {mode === 'invoice' && <>
              <label>Find client or matter<input className="field" placeholder="Client name, email, matter reference or title" value={search} onChange={event => setSearch(event.target.value)}/></label>
              <label>Client<select className="select-field" required value={invoiceClientId} onChange={event => { invoiceCreationKey.current = ''; setInvoiceClientId(event.target.value); if (matterRows.some(item => item.id === matterId && item.client_id !== event.target.value)) setMatterId(''); }}><option value="">{clientsQuery.isPending ? 'Loading clients…' : 'Choose a client'}</option>{invoiceClientRows.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
              {clientPaging}
              <label>Matter (optional)<select className="select-field" value={matterId} onChange={event => { invoiceCreationKey.current = ''; const selected = matterRows.find(item => item.id === event.target.value); setMatterId(event.target.value); if (selected?.client_id) setInvoiceClientId(selected.client_id); }}><option value="">Client-level invoice (no matter)</option>{matterRows.filter(item => item.client_id === invoiceClientId).map(item => <option key={item.id} value={item.id}>{[item.reference, item.title].filter(Boolean).join(' · ')}</option>)}</select></label>
              <div className="rounded-lg border p-3 space-y-1">
                <strong className="text-sm">{billingDefaultsQuery.data?.currency ?? 'Firm currency'} · {billingDefaultsQuery.data?.taxLabel ?? 'Tax'} {billingDefaultsQuery.data ? `${billingDefaultsQuery.data.taxRate}%` : 'defaults'}</strong>
                <p className="muted-copy">The draft uses the firm’s saved billing settings. The database calculates tax, invoice numbering and totals.</p>
              </div>
              <label>Line item description<input className="field" required maxLength={500} value={invoiceDescription} onChange={event => { invoiceCreationKey.current = ''; setInvoiceDescription(event.target.value); }}/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Quantity<input className="field" type="number" min="0.001" max="1000000" step="0.001" required value={invoiceQuantity} onChange={event => { invoiceCreationKey.current = ''; setInvoiceQuantity(event.target.value); }}/></label>
                <label>Unit price ({billingDefaultsQuery.data?.currency ?? 'currency'})<input className="field" type="number" min="0" step="0.01" required value={invoiceUnitPrice} onChange={event => { invoiceCreationKey.current = ''; setInvoiceUnitPrice(event.target.value); }}/></label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Invoice date<input className="field" type="date" required value={invoiceIssuedOn} onChange={event => { invoiceCreationKey.current = ''; setInvoiceIssuedOn(event.target.value); }}/></label>
                <label>Due date (optional)<input className="field" type="date" min={invoiceIssuedOn} value={invoiceDueOn} onChange={event => { invoiceCreationKey.current = ''; setInvoiceDueOn(event.target.value); }}/></label>
              </div>
              <label>Internal invoice notes (optional)<textarea className="field" rows={3} maxLength={5000} value={invoiceNotes} onChange={event => { invoiceCreationKey.current = ''; setInvoiceNotes(event.target.value); }}/></label>
              <p className="muted-copy">Quick Add creates a draft only. It does not issue, email or send the invoice. Review the draft in Billing before issuing it.</p>
            </>}
            {mode === 'matter' && <>
              <label>Find client<input className="field" placeholder="Client name, email or phone" value={search} onChange={event => { setSearch(event.target.value); setMatterClientId(''); setConfirmSeparateMatter(false); }}/></label>
              <label>Client<select disabled={lookupTerm !== search.trim().slice(0, 200)} className="select-field" required value={matterClientId} onChange={event => { setMatterClientId(event.target.value); setConfirmSeparateMatter(false); }}><option value="">Choose a client</option>{clientOptions.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
              {clientPaging}
              <label>Matter title<input className="field" required maxLength={200} value={newMatterTitle} onChange={event => setNewMatterTitle(event.target.value)} placeholder="e.g. Smith — Property settlement"/></label>
              <label>Reference (optional)<input className="field" maxLength={80} value={newMatterReference} onChange={event => setNewMatterReference(event.target.value)} placeholder="File reference"/></label>
              <label>Practice area (optional)<input className="field" maxLength={120} value={newMatterPracticeArea} onChange={event => setNewMatterPracticeArea(event.target.value)}/></label>
              {matterClientId && (existing.isError ? <Button type="button" onClick={() => existing.refetch()}>Retry checking matters</Button> : existing.isPending || existing.isFetching ? <p role="status">Checking existing matters…</p> : existing.data.length > 0 && <>
                <p>Recent matters for this client (up to 50)</p>
                <ul>{existing.data.map(row => <li key={row.id}>{row.reference} {row.title}</li>)}</ul>
                <label className="flex items-start gap-2"><input required type="checkbox" checked={confirmSeparateMatter} onChange={event => setConfirmSeparateMatter(event.target.checked)}/> I have checked this client’s existing matters and confirm this is a separate matter.</label>
              </>)}
              <p className="muted-copy">Opening matters is restricted to firm owners and solicitors. LegalOS will also check for existing matters before creating this one.</p>
            </>}
            {mode === 'communication' && <>
              <label>Find client<input className="field" placeholder="Client name, email or phone" value={search} onChange={event => setSearch(event.target.value)}/></label>
              <label>Client<select className="select-field" required value={communicationClientId} onChange={event => { setCommunicationClientId(event.target.value); setCommunicationMatterId(''); }}><option value="">{clientsQuery.isPending ? 'Loading clients…' : 'Choose a client'}</option>{clientOptions.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
              {clientPaging}
              <label>Matter (optional)<select className="select-field" value={communicationMatterId} onChange={event => setCommunicationMatterId(event.target.value)}><option value="">Client-level communication</option>{matterRows.filter(matter => matter.client_id === communicationClientId).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Channel<select className="select-field" value={communicationChannel} onChange={event => setCommunicationChannel(event.target.value as typeof communicationChannel)}><option value="email">Email</option><option value="phone">Phone call</option><option value="meeting">Meeting</option><option value="other">Other</option></select></label>
                <label>Direction<select className="select-field" value={communicationDirection} onChange={event => setCommunicationDirection(event.target.value as typeof communicationDirection)}><option value="outbound">Outgoing</option><option value="inbound">Incoming</option></select></label>
              </div>
              <label>Date and time ({zone})<input className="field" type="datetime-local" required value={communicationOccurredAt} onChange={event => setCommunicationOccurredAt(event.target.value)}/></label>
              <label>Subject (optional)<input className="field" maxLength={200} value={communicationSubject} onChange={event => setCommunicationSubject(event.target.value)} placeholder="e.g. Follow-up on settlement documents"/></label>
              <label>Communication details<textarea className="field" required rows={4} maxLength={10000} value={communicationBody} onChange={event => setCommunicationBody(event.target.value)} placeholder="Summarise the discussion, advice or correspondence…"/></label>
              <p className="muted-copy">Saved to the client communication history. LegalOS does not send an email or place a call from this form.</p>
            </>}
            {mode === 'note' && <>
              <label>Find client<input className="field" placeholder="Client name, email or phone" value={search} onChange={event => setSearch(event.target.value)}/></label>
              <label>Client<select className="select-field" required value={noteClientId} onChange={event => { setNoteClientId(event.target.value); setNoteMatterId(''); }}><option value="">Choose a client</option>{clientOptions.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
              {clientPaging}
              <label>Matter (optional)<select className="select-field" value={noteMatterId} onChange={event => setNoteMatterId(event.target.value)}><option value="">Client-level note</option>{matterRows.filter(matter => matter.client_id === noteClientId).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
              <label>Internal note<textarea className="field" required rows={4} maxLength={10000} placeholder="Record a useful client interaction or internal update…" value={noteBody} onChange={event => setNoteBody(event.target.value)}/></label>
              <p className="muted-copy">Saved as an internal note in the client's activity history, not sent to the client.</p>
            </>}
            {mode === 'enquiry' && <>
              <label>Enquirer name<input className="field" required maxLength={200} autoFocus value={enquiryName} onChange={event => setEnquiryName(event.target.value)}/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Email (optional)<input className="field" type="email" maxLength={254} value={enquiryEmail} onChange={event => setEnquiryEmail(event.target.value)}/></label>
                <label>Phone (optional)<input className="field" type="tel" maxLength={50} value={enquiryPhone} onChange={event => setEnquiryPhone(event.target.value)}/></label>
              </div>
              {(enquiryEmail.trim() || enquiryPhone.trim()) && enquiryMatchesCurrentInput && enquiryMatches.isPending && <p className="muted-copy" role="status">Checking for matching clients and enquiries…</p>}
              {(enquiryEmail.trim() || enquiryPhone.trim()) && enquiryMatchesCurrentInput && enquiryMatches.isError && <p className="text-sm text-destructive" role="alert">Could not check for existing records. Search Clients & enquiries before recording this enquiry.</p>}
              {possibleExistingClientsForEnquiry.length > 0 && <div className="notice-band" role="status"><strong>Possible existing client</strong><p>These client records share this email address or phone number. Check the CRM before creating another record.</p><ul>{possibleExistingClientsForEnquiry.map(client => <li key={client.id}>{client.name}{client.email ? ' · ' + client.email : ''}{client.phone ? ' · ' + client.phone : ''}</li>)}</ul></div>}
              {possibleExistingEnquiries.length > 0 && <div className="notice-band" role="status"><strong>Possible duplicate enquiry</strong><p>These open enquiries share this email address or phone number. Check whether this is an existing conversation before adding another.</p><ul>{possibleExistingEnquiries.map(item => <li key={item.id}>{item.name} · {item.status.replaceAll('_', ' ')}</li>)}</ul></div>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label>How did they contact the firm?
                  <select className="select-field" value={enquiryLeadSource} onChange={event => setEnquiryLeadSource(event.target.value as typeof enquiryLeadSource)}>
                    <option value="phone">Phone call</option><option value="email">Email</option><option value="website">Website</option><option value="referral">Referral</option><option value="repeat_client">Existing client / repeat contact</option><option value="walk_in">Walk-in</option><option value="other">Other / unknown</option>
                  </select>
                </label>
                <label>Priority
                  <select className="select-field" value={enquiryUrgency} onChange={event => setEnquiryUrgency(event.target.value as typeof enquiryUrgency)}>
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </label>
              </div>
              {enquiryLeadSource === 'referral' && <label>Who referred them? (optional)<input className="field" maxLength={500} value={enquiryReferralDetails} onChange={event => setEnquiryReferralDetails(event.target.value)}/></label>}
              <label>Practice area (optional)<input className="field" maxLength={120} placeholder="e.g. Criminal defence" value={enquiryPracticeArea} onChange={event => setEnquiryPracticeArea(event.target.value)}/></label>
              <label>Brief enquiry notes (optional)<textarea className="field" rows={3} maxLength={5000} value={enquiryMessage} onChange={event => setEnquiryMessage(event.target.value)}/></label>
              <p className="muted-copy">This records a new enquiry, not a client or matter. Conflict check starts as Not started; LegalOS does not run an automated conflict search. The enquiry is assigned to you and placed in the configured practice-area or default pipeline. Review it in Clients & enquiries before proceeding.</p>
            </>}
            {mode === 'client' && <>
              <label>Client name<input className="field" required maxLength={200} autoFocus value={clientName} onChange={event => setClientName(event.target.value)}/></label>
              <label>Client type<select className="select-field" value={clientType} onChange={event => setClientType(event.target.value as 'individual' | 'business')}><option value="individual">Individual</option><option value="business">Business / organisation</option></select></label>
              <label>Email (optional)<input className="field" type="email" maxLength={254} value={clientEmail} onChange={event => setClientEmail(event.target.value)}/></label>
              <label>Phone (optional)<input className="field" maxLength={50} value={clientPhone} onChange={event => setClientPhone(event.target.value)}/></label>
            </>}
            {mode === 'scan' && <>
              <label>Name (optional)<input className="field" maxLength={80} placeholder="e.g. Police facts" value={scanLabel} onChange={event => setScanLabel(event.target.value)}/></label>
              <label className="btn-like">Take a photo or choose images<input type="file" accept="image/*" capture="environment" multiple hidden onChange={event => { const picked = Array.from(event.target.files ?? []).filter(file => file.type.startsWith('image/')); setPages(current => [...current, ...picked]); event.target.value = ''; }}/></label>
              {pages.length > 0 && <ul className="muted-copy">{pages.map((page, index) => <li key={page.name + index} className="flex items-center gap-2">Page {index + 1} · {Math.max(1, Math.round(page.size / 1024))} KB <Button type="button" size="sm" variant="ghost" aria-label={`Remove page ${index + 1}`} onClick={() => setPages(current => current.filter((_, position) => position !== index))}><Trash2 size={13}/></Button></li>)}</ul>}
              <p className="muted-copy">Pages are combined into one PDF on this device, then saved to the matter&rsquo;s documents in private storage.</p>
            </>}
          </div>
          <footer>
            <Dialog.Close asChild><Button type="button" variant="outline" disabled={save.isPending}>Cancel</Button></Dialog.Close>
            <Button type="submit" disabled={save.isPending || (mode === 'time' && !!timer.startedAt) || (mode === 'enquiry' && enquiryMatchCheckPending)}>{save.isPending ? 'Saving…' : mode === 'scan' ? 'Save scan' : mode === 'time' ? 'Record time' : mode === 'client' ? 'Create client' : mode === 'enquiry' ? 'Record enquiry' : mode === 'note' ? 'Save note' : mode === 'communication' ? 'Log communication' : mode === 'matter' ? 'Open matter' : mode === 'invoice' ? 'Create draft invoice' : mode === 'task' ? 'Save task' : 'Save date'}</Button>
          </footer>
        </form>
      </Dialog.Content>
    </Dialog.Overlay>
  </Dialog.Portal>;
}

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Camera, CalendarPlus, ListPlus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { Modal } from './primitives';
import { useFirm } from './firm-context';
import { createFirmDocumentUpload, createFirmTask, failFirmDocumentVersion, finalizeFirmDocumentVersion, getFirmMatterDirectory, markFirmDocumentUploadFailed } from '@/lib/legalos/firm.functions';
import { createMatterEvent } from '@/lib/legalos/events.functions';
import { EVENT_KINDS, EVENT_KIND_LABELS, type EventKind } from '@/lib/legalos/event-utils';
import { imagesToPdf, scanFileName } from '@/lib/legalos/scan-utils';
import { useInvalidateDates } from './matter-dates';

type Mode = 'date' | 'task' | 'scan';

export function QuickAdd() {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const [open, setOpen] = useState(false);
  if (!firmId) return null;
  return <>
    <Button size="sm" className="quick-add-trigger" aria-label="Quick add" onClick={() => setOpen(true)}><Plus size={14}/> Quick add</Button>
    {open && <QuickAddDialog firmId={firmId} onClose={() => setOpen(false)}/>}
  </>;
}

function QuickAddDialog({ firmId, onClose }: { firmId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const invalidateDates = useInvalidateDates();
  const loadMatters = useServerFn(getFirmMatterDirectory);
  const addEvent = useServerFn(createMatterEvent);
  const addTask = useServerFn(createFirmTask);
  const startUpload = useServerFn(createFirmDocumentUpload);
  const finalize = useServerFn(finalizeFirmDocumentVersion);
  const failVersion = useServerFn(failFirmDocumentVersion);
  const markFailed = useServerFn(markFirmDocumentUploadFailed);
  const [mode, setMode] = useState<Mode>('date');
  const [search, setSearch] = useState('');
  const [matterId, setMatterId] = useState('');
  const [kind, setKind] = useState<EventKind>('mention');
  const [startsAt, setStartsAt] = useState('');
  const [court, setCourt] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [pages, setPages] = useState<File[]>([]);
  const [scanLabel, setScanLabel] = useState('');

  const matters = useQuery({
    queryKey: ['firm', firmId, 'quick-add-matters', search],
    queryFn: () => loadMatters({ data: { firmId, limit: 30, search: search.trim() || undefined, openOnly: true } }),
    enabled: !!firmId,
  });
  const matterRows = matters.data?.matters ?? [];
  const clientName = (clientId: string | null) => matters.data?.clients.find(client => client.id === clientId)?.name;
  const matterOptions = matterRows.map(matter => <option key={matter.id} value={matter.id}>{[clientName(matter.client_id), matter.reference, matter.title].filter(Boolean).join(' · ')}</option>);
  const needMatter = mode !== 'task';

  const save = useMutation({
    mutationFn: async () => {
      if (needMatter && !matterId) throw new Error('Choose a matter first.');
      if (mode === 'date') {
        const start = new Date(startsAt);
        if (Number.isNaN(start.getTime())) throw new Error('Enter the date and time.');
        await addEvent({ data: { firmId, matterId, kind, title: EVENT_KIND_LABELS[kind], startsAt: start.toISOString(), court } });
        return 'Date added.';
      }
      if (mode === 'task') {
        if (!taskTitle.trim()) throw new Error('Enter what needs doing.');
        const due = dueAt ? new Date(dueAt) : null;
        if (due && Number.isNaN(due.getTime())) throw new Error('Enter a valid due time.');
        await addTask({ data: { firmId, title: taskTitle.trim(), matterId, dueAt: due ? due.toISOString() : '' } });
        return 'Task added.';
      }
      const pdfBytes = await imagesToPdf(pages);
      const name = scanFileName(new Date(), scanLabel);
      const file = new File([pdfBytes as BlobPart], name, { type: 'application/pdf' });
      const record = await startUpload({ data: { firmId, name, category: 'Scans', status: 'received', clientId: '', matterId, folderId: '', fileSize: file.size } });
      if (!record?.storage_path || !record.id || !record.mime_type) throw new Error('The secure upload could not be prepared.');
      const { error } = await supabase.storage.from('legal-documents').upload(record.storage_path, file, { contentType: record.mime_type, upsert: false });
      if (error) {
        try { await failVersion({ data: { firmId, versionId: record.version_id } }); } catch { /* keep original error */ }
        try { await markFailed({ data: { firmId, documentId: record.id } }); } catch { /* keep original error */ }
        throw new Error(error.message);
      }
      try { await finalize({ data: { firmId, versionId: record.version_id } }); } catch (finalizeError) {
        try { await failVersion({ data: { firmId, versionId: record.version_id } }); } catch { /* keep original error */ }
        throw finalizeError;
      }
      return `Scan filed (${pages.length} page${pages.length === 1 ? '' : 's'}).`;
    },
    onSuccess: async message => {
      toast.success(message);
      await Promise.all([
        invalidateDates(),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
      ]);
      onClose();
    },
    onError: error => toast.error(error.message),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); if (mode === 'scan' && !pages.length) { toast.error('Take at least one photo.'); return; } save.mutate(); };
  const modes = [{ id: 'date' as const, label: 'Court date', icon: CalendarPlus }, { id: 'task' as const, label: 'Task', icon: ListPlus }, { id: 'scan' as const, label: 'Scan', icon: Camera }];

  return <Modal title="Quick add" onClose={() => { if (!save.isPending) onClose(); }}>
    <div className="section-tabs" role="tablist">{modes.map(({ id, label, icon: Icon }) => <Button key={id} type="button" variant="ghost" role="tab" aria-selected={mode === id} className={mode === id ? 'selected' : ''} onClick={() => setMode(id)}><Icon size={14}/> {label}</Button>)}</div>
    <form className="form-stack" onSubmit={submit}>
      {needMatter && <>
        <label>Find matter<input className="field" placeholder="Client name, reference or title" value={search} onChange={event => setSearch(event.target.value)}/></label>
        <label>Matter<select className="select-field" required value={matterId} onChange={event => setMatterId(event.target.value)}><option value="">{matters.isPending ? 'Loading…' : matterRows.length ? 'Choose a matter' : 'No matters found'}</option>{matterOptions}</select></label>
      </>}
      {mode === 'date' && <>
        <label>What is it<select className="select-field" value={kind} onChange={event => setKind(event.target.value as EventKind)}>{EVENT_KINDS.map(value => <option key={value} value={value}>{EVENT_KIND_LABELS[value]}</option>)}</select></label>
        <label>Date and time<input className="field" type="datetime-local" required value={startsAt} onChange={event => setStartsAt(event.target.value)}/></label>
        <label>Court (optional)<input className="field" maxLength={200} value={court} onChange={event => setCourt(event.target.value)}/></label>
      </>}
      {mode === 'task' && <>
        <label>What needs doing<input className="field" required maxLength={200} autoFocus value={taskTitle} onChange={event => setTaskTitle(event.target.value)}/></label>
        <label>Matter (optional)<select className="select-field" value={matterId} onChange={event => setMatterId(event.target.value)}><option value="">General task</option>{matterOptions}</select></label>
        <label>Due (optional)<input className="field" type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)}/></label>
      </>}
      {mode === 'scan' && <>
        <label>Name (optional)<input className="field" maxLength={80} placeholder="e.g. Police facts" value={scanLabel} onChange={event => setScanLabel(event.target.value)}/></label>
        <label className="btn-like">Take a photo or choose images<input type="file" accept="image/*" capture="environment" multiple hidden onChange={event => { const picked = Array.from(event.target.files ?? []).filter(file => file.type.startsWith('image/')); setPages(current => [...current, ...picked]); event.target.value = ''; }}/></label>
        {pages.length > 0 && <ul className="muted-copy">{pages.map((page, index) => <li key={page.name + index} className="flex items-center gap-2">Page {index + 1} · {Math.max(1, Math.round(page.size / 1024))} KB <Button type="button" size="sm" variant="ghost" aria-label={`Remove page ${index + 1}`} onClick={() => setPages(current => current.filter((_, position) => position !== index))}><Trash2 size={13}/></Button></li>)}</ul>}
        <p className="muted-copy">Pages are combined into one PDF on this device, then saved to the matter&rsquo;s documents in private storage.</p>
      </>}
      <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : mode === 'scan' ? 'Save scan' : 'Save'}</Button>
    </form>
  </Modal>;
}

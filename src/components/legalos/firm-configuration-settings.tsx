import { PreferenceList } from './preference-list';
import { useSettingsEdit } from './settings-edits';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, Check, Clock3, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { getFirmAuditHistory, getFirmSettings, getFirmSettingsHistory, saveFirmSettings } from '@/lib/legalos/firm.functions';
import { SectionHeading } from './primitives';

import { sectionDefinitions, type FieldValue, type FirmSettingsSection } from './settings-fields';
export function FirmConfigurationSettings({ section }: { section: FirmSettingsSection }) {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const definition = sectionDefinitions[section];
  const client = useQueryClient();
  const getSettings = useServerFn(getFirmSettings);
  const saveSettings = useServerFn(saveFirmSettings);
  const query = useQuery({
    queryKey: ['firm', firmId, 'settings'],
    queryFn: () => getSettings({ data: { firmId } }),
    enabled: !!firmId,
    staleTime: 15_000,
  });
  const [values, setValues] = useState<Record<string, FieldValue>>(definition.defaults);
  const [savedSnapshot, setSavedSnapshot] = useState('');
  useEffect(()=>{
    if (!query.isSuccess) return;
    const id = window.location.hash.slice(1);
    if (!definition.fields.some(field=>'setting-'+field.key===id)) return;
    const label = document.getElementById(id);
    label?.scrollIntoView?.({block:'center'});
    label?.querySelector<HTMLElement>('input,select,textarea')?.focus({preventScroll:true});
  }, [definition,query.isSuccess]);
  const stored = query.data?.[section];
  const baseline = JSON.stringify({...definition.defaults,...(stored && typeof stored==='object' && !Array.isArray(stored)?stored:{})});
  const configured = !!stored && Object.keys(stored).length>0;
  const [drafts,setDrafts] = useState<Record<string,string>>({});
  const pending = Object.values(drafts).some(v=>v.trim());
  const dirty = !!savedSnapshot && (pending || JSON.stringify(values) !== savedSnapshot);
  useSettingsEdit(section, dirty);
  const conflict = dirty && savedSnapshot !== baseline;
  function loadSaved() { setDrafts({});
    setValues(JSON.parse(baseline));
    setSavedSnapshot(baseline);
  }
  useEffect(() => {
    if (!dirty && savedSnapshot!==baseline && query.data) {
      setValues(JSON.parse(baseline));
      setSavedSnapshot(baseline);
    }
  }, [baseline, dirty, savedSnapshot, query.data]);
  const changes = definition.fields.filter(field=>savedSnapshot && values[field.key]!==JSON.parse(savedSnapshot)[field.key]);
  const mutation = useMutation({
    mutationFn: () => saveSettings({ data: { firmId, section, value: values } }),
    onSuccess: async () => {
      client.setQueryData(['firm',firmId,'settings'], (current:typeof query.data)=>current && {...current,[section]:values});
      setSavedSnapshot(JSON.stringify(values));
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'settings'] });
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'settings-history'] });
    },
  });
  const update = (key: string, value: FieldValue) => setValues(current => ({ ...current, [key]: value }));

  return <div className="space-y-5">
    <section className="rounded-xl border border-border bg-card p-5">
      <SectionHeading title={definition.title} subtitle={definition.description}/>
      <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-xs leading-5"><ShieldCheck size={16} className="mt-0.5 shrink-0"/><div><strong className="block">{['security','workflows','branding','client_experience'].includes(section)?'For reference only':'How these defaults work'}</strong>{definition.notice}</div></div>
      {query.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading firm configuration…</p> : query.error && !query.data ? <p role="alert" className="mt-4 text-sm text-destructive">{query.error.message} <Button type="button" variant="outline" onClick={()=>void query.refetch()}>Retry</Button></p> : <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); if(!pending && (dirty || !configured) && !conflict && !mutation.isPending) mutation.mutate(); }}>
        <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
          {definition.fields.map(field => field.type==='list' ? <PreferenceList key={field.key} field={field}
            draft={drafts[field.key]??''} onDraft={v=>setDrafts(current=>({...current,[field.key]:v}))}
            value={String(values[field.key]??'')} disabled={mutation.isPending} onChange={v=>update(field.key,v)}/> : <label id={'setting-'+field.key} key={field.key} className={`flex min-w-0 flex-col gap-1.5 text-sm ${field.type === 'textarea' ? 'md:col-span-2' : ''}`}>
            <span className="font-medium">{field.label}</span>
            <span className="block flex-1 text-xs leading-5 text-muted-foreground">{field.description}</span>
            {field.type === 'textarea' ? <textarea className="field min-h-24 w-full" rows={3} maxLength={12000} disabled={mutation.isPending} value={String(values[field.key] ?? '')} placeholder={field.placeholder} onChange={event => update(field.key, event.target.value)}/> :
              field.type === 'select' ? <select className="select-field w-full" disabled={mutation.isPending} value={String(values[field.key] ?? '')} onChange={event => update(field.key, event.target.value)}>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
              field.type === 'checkbox' ? <span className="flex items-center gap-2 pt-2"><input type="checkbox" disabled={mutation.isPending} checked={Boolean(values[field.key])} onChange={event => update(field.key, event.target.checked)}/><span className="text-xs text-muted-foreground">{values[field.key]?'Included in':'Excluded from'} the written policy</span></span> :
              <input type={field.type ?? 'text'} className={`field w-full ${field.type === 'color' ? 'h-11 cursor-pointer p-1' : ''}`} disabled={mutation.isPending} maxLength={field.type === 'color' ? undefined : 2000} min={field.min} max={field.max} step={field.step} value={String(values[field.key] ?? '')} placeholder={field.placeholder} onChange={event => update(field.key, event.target.value)}/>}
          </label>)}
        </div>
        {conflict && <div role="alert" className="space-y-2 rounded-lg border border-border p-4 text-sm"><strong>Someone saved new settings. Review before continuing.</strong>
          {definition.fields.filter(field=>values[field.key]!==JSON.parse(baseline)[field.key]).map(field=><p className="break-words whitespace-pre-wrap" key={field.key}>{field.label} · Saved value · {String(JSON.parse(baseline)[field.key])||'Empty'}</p>)}
          <Button type="button" variant="outline" onClick={()=>setSavedSnapshot(baseline)}>Keep my version for review</Button></div>}
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-sm">
          {pending ? <span role="status" className="text-sm">Confirm or clear pending entries before saving.</span> : dirty ? <span role="status" className="text-sm">{changes.length} unsaved {changes.length===1?'change':'changes'}</span> :
          <p className="text-xs text-muted-foreground">{configured && query.data?.updated_at ? `Last firm configuration update: ${new Date(String(query.data.updated_at)).toLocaleString('en-AU')}` : 'Review these suggested values before saving.'}</p>}
          <div className="flex flex-wrap items-center gap-3">{!dirty && configured && savedSnapshot && <span role="status" className="flex items-center gap-1 text-xs text-emerald-700"><Check size={14}/>Saved</span>}<Button type="button" variant="outline" disabled={mutation.isPending || JSON.stringify(values) === JSON.stringify(definition.defaults)} onClick={() => {setDrafts({});setValues(definition.defaults)}}>Restore defaults</Button>{dirty && <Button type="button" variant="ghost" disabled={mutation.isPending} onClick={()=>{mutation.reset();loadSaved()}}>Discard edits</Button>}<Button type="submit" disabled={pending || conflict || !savedSnapshot || (configured && !dirty) || mutation.isPending || query.isPending}>{mutation.isPending ? 'Saving…' : 'Save firm settings'}</Button></div>
        </div>
        {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
      </form>}
    </section>

  </div>;
}

export function FirmSettingsHistory() {
  const { firm, role, userId } = useFirm();
  const firmId = firm?.id ?? '';
  const getHistory = useServerFn(getFirmSettingsHistory);
  const query = useQuery({
    queryKey: ['firm', firmId, 'settings-history', userId],
    queryFn: () => getHistory({ data: { firmId } }),
    enabled: role === 'owner' && !!firmId,
    staleTime: 10_000,
  });
  const [log,setLog] = useState<'configuration'|'activity'>('configuration');
  const [search,setSearch] = useState('');
  const readable = (value:string) => value.replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2');
  const matches = (values:unknown[]) => readable(values.join(' ')).toLowerCase().includes(search.trim().toLowerCase());
  const rows = (query.data ?? []).map(row=>{
    const keys = new Set([...Object.keys(row.previous_value), ...Object.keys(row.new_value)]);
    const fields = sectionDefinitions[row.section as FirmSettingsSection]?.fields;
    const changes = [...keys].filter(key=>row.previous_value[key]!==row.new_value[key])
      .map(key=>fields?.find(field=>field.key===key)?.label??readable(key));
    return {...row,changes};
  }).filter(row=>matches([row.section,row.actor_name,...row.changes]));
  const getAudit = useServerFn(getFirmAuditHistory);
  const auditQuery = useQuery({
    queryKey: ['firm', firmId, 'audit-history', userId],
    queryFn: () => getAudit({ data: { firmId, limit: 50 } }),
    enabled: role === 'owner' && !!firmId && log==='activity',
    staleTime: 10_000,
  });
  if (role !== 'owner') return null;
  const auditRows = (auditQuery.data ?? []).filter(event=>matches([event.actor_name,event.table_name,event.action,...event.changed_fields]));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      {(['configuration','activity'] as const).map(key=><Button key={key} aria-pressed={key===log} variant={key===log?'default':'outline'} onClick={()=>{setLog(key);setSearch('')}}>{key==='configuration'?'Settings changes':'Firm activity'}</Button>)}
      <input type="search" aria-label="Filter recent history" className="field min-w-0 flex-1" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter by person, section or field"/>
      <Button variant="outline" disabled={query.isFetching||auditQuery.isFetching} onClick={()=>void (log==='activity'?auditQuery:query).refetch()}>Refresh</Button>
    </div>
    {log==='configuration' ?
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Configuration change history" subtitle="Owner-only history of changes saved through the Settings workspace."/>
      {query.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading configuration history…</p> : query.error && !query.data ? <p role="alert" className="mt-4 text-sm text-destructive">{query.error.message} <Button type="button" variant="outline" onClick={()=>void query.refetch()}>Retry</Button></p> : rows.length ? <div className="mt-4 divide-y divide-border">{rows.map(row => {
        const changedSummary = row.changes.length ? 'Changed: '+row.changes.join(', ') : 'Configuration recorded';
        return <div key={String(row.id)} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 rounded-lg bg-muted p-2"><Activity size={15}/></span><div><p className="text-sm font-medium capitalize">{String(row.section).replaceAll('_', ' ')} settings updated</p><p className="text-xs text-muted-foreground">By {String(row.actor_name ?? 'Former member or unavailable account')} · {changedSummary}</p></div></div>
          <time className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" dateTime={String(row.created_at)}><Clock3 size={13}/>{new Date(String(row.created_at)).toLocaleString('en-AU')}</time>
        </div>;
      })}</div> : <div className="mt-5 rounded-lg bg-muted/30 p-5 text-center"><Activity size={20} className="mx-auto text-muted-foreground"/><p className="mt-2 text-sm font-medium">{search?'No matching changes':'No configuration changes yet'}</p><p className="mt-1 text-xs text-muted-foreground">Saved firm configuration changes will appear here with a timestamp and section.</p></div>}
      <p className="mt-4 text-xs text-muted-foreground">Showing the 100 most recent configuration changes. Membership history remains available in Team & access.</p>
    </section> :
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Firm activity audit log" subtitle="Owner-only record of audited changes across firm records. Sensitive field values are not displayed here."/>
      {auditQuery.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading firm audit history…</p> : auditQuery.error ? <p role="alert" className="mt-4 text-sm text-destructive">{auditQuery.error.message}</p> : auditRows.length ? <div className="mt-4 divide-y divide-border">{auditRows.map(event => <div key={String(event.id)} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0"><p className="text-sm font-medium capitalize">{String(event.action)} · {String(event.table_name).replaceAll('_', ' ')}</p><p className="mt-1 text-xs text-muted-foreground">By {event.actor_name} · {event.changed_fields.length ? `Fields: ${event.changed_fields.join(', ')}${event.additional_field_count ? ` +${event.additional_field_count} more` : ''}` : 'Record activity'}</p></div>
        <time className="shrink-0 text-xs text-muted-foreground" dateTime={String(event.created_at)}>{new Date(String(event.created_at)).toLocaleString('en-AU')}</time>
      </div>)}</div> : <div className="mt-5 rounded-lg bg-muted/30 p-5 text-center"><Activity size={20} className="mx-auto text-muted-foreground"/><p className="mt-2 text-sm font-medium">{search?'No matching events':'No firm audit events yet'}</p><p className="mt-1 text-xs text-muted-foreground">Audited record changes will appear here as they occur.</p></div>}
      <p className="mt-4 text-xs text-muted-foreground">Showing up to 50 recent events. Audit details are read-only and are not editable from Settings.</p>
    </section>}
  </div>;
}

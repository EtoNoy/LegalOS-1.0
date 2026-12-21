import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, FilePlus2, Plus, RefreshCw, Save, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  createFirmRequirementTemplate,
  createFirmRequirementTemplateVersion,
  getFirmRequirementTemplates,
  publishFirmRequirementTemplateVersion,
  updateFirmRequirementTemplateDraft,
} from '@/lib/legalos/requirements.functions';
import type { RequirementTemplateAppearanceType, RequirementTemplateItem } from '@/lib/legalos/requirements-utils';

type Template = {
  id: string; template_key: string; name: string; description: string | null;
  jurisdiction: string; court: string | null; matter_type: string | null;
  appearance_type: string; procedural_stage: string | null; current_version: number | null;
};
type Version = { id: string; template_id: string; version: number; items: RequirementTemplateItem[]; status: 'draft' | 'published'; published_at: string | null };
type Editor = {
  templateId: string | null; version: number | null;
  templateKey: string; name: string; description: string; jurisdiction: string;
  court: string; matterType: string; appearanceType: RequirementTemplateAppearanceType | ''; proceduralStage: string;
  items: RequirementTemplateItem[];
};
const APPEARANCE_TYPES = [
  { value: 'mention', label: 'Mention' },
  { value: 'hearing', label: 'Hearing' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'bail', label: 'Bail application' },
  { value: 'trial', label: 'Trial' },
  { value: 'conference', label: 'Conference' },
  { value: 'filing_deadline', label: 'Filing deadline' },
  { value: 'disclosure_due', label: 'Disclosure due' },
  { value: 'other', label: 'Other' },
] as const;
const appearanceTypeValue = (value: string): RequirementTemplateAppearanceType => {
  const normalized = value.trim().toLowerCase().replace(/[ -]+/g, '_');
  const canonical = normalized === 'bail_application' ? 'bail' : normalized;
  return APPEARANCE_TYPES.find(item => item.value === canonical)?.value ?? 'other';
};
const appearanceTypeLabel = (value: string) =>
  APPEARANCE_TYPES.find(item => item.value === appearanceTypeValue(value))?.label ?? value;
const blankItem = (): RequirementTemplateItem => ({ key: '', title: '', description: '' });
const blankEditor = (): Editor => ({
  templateId: null, version: null, templateKey: '', name: '', description: '',
  jurisdiction: 'NSW', court: '', matterType: 'Criminal', appearanceType: '',
  proceduralStage: '', items: [blankItem()],
});
const slug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
function errorText(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }

export function FirmRequirementTemplates({ firmId }: { firmId: string }) {
  const client = useQueryClient();
  const load = useServerFn(getFirmRequirementTemplates);
  const create = useServerFn(createFirmRequirementTemplate);
  const createVersion = useServerFn(createFirmRequirementTemplateVersion);
  const updateDraft = useServerFn(updateFirmRequirementTemplateDraft);
  const publish = useServerFn(publishFirmRequirementTemplateVersion);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [keyTouched, setKeyTouched] = useState(false);
  const queryKey = ['firm', firmId, 'requirement-templates'];
  const query = useQuery({
    queryKey,
    queryFn: () => load({ data: { firmId } }),
    enabled: !!firmId,
    staleTime: 30_000,
  });
  const refresh = () => client.invalidateQueries({ queryKey });
  const createMutation = useMutation({
    mutationFn: (value: Editor) => create({ data: {
      firmId, templateKey: value.templateKey, name: value.name, description: value.description || undefined,
      jurisdiction: value.jurisdiction, court: value.court || undefined,
      matterType: value.matterType || undefined, appearanceType: value.appearanceType as RequirementTemplateAppearanceType,
      proceduralStage: value.proceduralStage || undefined, items: value.items,
    } }),
    onSuccess: async id => {
      toast.success('Template draft created. Review and publish it when ready.');
      setEditor(current => current ? { ...current, templateId: id, version: 1 } : null);
      await refresh();
    },
    onError: error => toast.error(errorText(error)),
  });
  const versionMutation = useMutation({
    mutationFn: (value: Editor) => createVersion({ data: { firmId, templateId: value.templateId!, items: value.items } }),
    onSuccess: async version => {
      setEditor(current => current ? { ...current, version } : null);
      toast.success('New template draft saved.');
      await refresh();
    },
    onError: error => toast.error(errorText(error)),
  });
  const updateMutation = useMutation({
    mutationFn: (value: Editor) => updateDraft({ data: { firmId, templateId: value.templateId!, version: value.version!, items: value.items } }),
    onSuccess: async () => { toast.success('Draft updated.'); await refresh(); },
    onError: error => toast.error(errorText(error)),
  });
  const publishMutation = useMutation({
    mutationFn: (value: { templateId: string; version: number }) => publish({ data: { firmId, ...value } }),
    onSuccess: async () => { toast.success('Template version published.'); setEditor(null); await refresh(); },
    onError: error => toast.error(errorText(error)),
  });

  const templates = (query.data?.templates ?? []) as Template[];
  const versions = (query.data?.versions ?? []) as Version[];
  const openNew = () => { setKeyTouched(false); setEditor(blankEditor()); };
  const openVersion = (template: Template) => {
    const latest = versions.filter(item => item.template_id === template.id && item.status === 'published').sort((a,b)=>b.version-a.version)[0];
    setEditor({
      templateId: template.id, version: null, templateKey: template.template_key, name: template.name,
      description: template.description ?? '', jurisdiction: template.jurisdiction, court: template.court ?? '',
      matterType: template.matter_type ?? '', appearanceType: appearanceTypeValue(template.appearance_type),
      proceduralStage: template.procedural_stage ?? '',
      items: latest?.items?.map(item => ({ ...item })) ?? [blankItem()],
    });
  };
  const openDraft = (template: Template, version: Version) => setEditor({
    templateId: template.id, version: version.version, templateKey: template.template_key, name: template.name,
    description: template.description ?? '', jurisdiction: template.jurisdiction, court: template.court ?? '',
    matterType: template.matter_type ?? '', appearanceType: appearanceTypeValue(template.appearance_type),
    proceduralStage: template.procedural_stage ?? '', items: version.items.map(item => ({ ...item })),
  });
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!editor || !editor.appearanceType) return;
    const items = editor.items.map(item => ({
      key: item.key.trim(), title: item.title.trim(),
      ...(item.description?.trim() ? { description: item.description.trim() } : {}),
      ...(item.category?.trim() ? { category: item.category.trim() } : {}),
    }));
    const value = { ...editor, items };
    if (!value.templateId) createMutation.mutate(value);
    else if (value.version === null) versionMutation.mutate(value);
    else updateMutation.mutate(value);
  };
  const saving = createMutation.isPending || versionMutation.isPending || updateMutation.isPending;
  const canPublish = !!editor?.templateId && editor.version !== null;

  return <section className="space-y-5">
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="flex items-center gap-2"><ShieldCheck size={17} className="text-primary"/><h3 className="font-semibold">Court preparation templates</h3></div><p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Create firm-owned starting points for particular court appearances and procedural stages. Templates are workflow guidance, not universal legal checklists or court directions.</p></div>
        <Button size="sm" onClick={openNew}><Plus size={14}/> New template</Button>
      </div>
      <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">New template items are created as unassessed and not yet active when applied to a matter. A lawyer decides whether each item applies. Publishing a new version never overwrites or removes requirements already reviewed on a matter.</div>
      {query.isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading firm templates…</p>}
      {query.error && <div role="alert" className="mt-4 text-sm text-destructive">Could not load templates: {errorText(query.error)} <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>}
      {!query.isLoading && !query.error && templates.length === 0 && <div className="mt-4 rounded-lg border border-dashed p-5 text-center"><FilePlus2 size={22} className="mx-auto text-muted-foreground"/><p className="mt-2 text-sm font-medium">No firm templates yet</p><p className="mt-1 text-xs text-muted-foreground">Create a starting point for an appearance your firm regularly handles.</p></div>}
      <div className="mt-4 space-y-3">
        {templates.map(template => {
          const templateVersions = versions.filter(item => item.template_id === template.id).sort((a,b)=>b.version-a.version);
          const published = templateVersions.find(item => item.version === template.current_version && item.status === 'published');
          const draft = templateVersions.find(item => item.status === 'draft');
          return <article key={template.id} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h4 className="font-medium">{template.name}</h4><p className="mt-1 text-xs text-muted-foreground">{[template.jurisdiction,template.court,template.matter_type,appearanceTypeLabel(template.appearance_type),template.procedural_stage].filter(Boolean).join(' · ')}</p>{template.description&&<p className="mt-2 text-sm text-muted-foreground">{template.description}</p>}</div>
              <div className="flex flex-wrap items-center gap-2">
                {published&&<span className="rounded-full border px-2 py-1 text-xs">Published v{published.version}</span>}
                {draft&&<span className="rounded-full border border-amber-500/40 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">Draft v{draft.version}</span>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {draft&&<Button size="sm" variant="outline" onClick={()=>openDraft(template,draft)}>Edit draft</Button>}
              {!draft&&<Button size="sm" variant="outline" onClick={()=>openVersion(template)}>Create new version</Button>}
              {draft&&<Button size="sm" onClick={()=>publishMutation.mutate({templateId:template.id,version:draft.version})} disabled={publishMutation.isPending}><Check size={14}/> Publish v{draft.version}</Button>}
              <span className="self-center text-xs text-muted-foreground">{published?.items.length ?? 0} published items · {templateVersions.length} versions</span>
            </div>
          </article>;
        })}
      </div>
      <div className="mt-4 flex justify-end"><Button size="sm" variant="ghost" onClick={()=>void query.refetch()} disabled={query.isFetching}><RefreshCw size={13}/> Refresh templates</Button></div>
    </div>

    {editor&&<form onSubmit={save} className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{!editor.templateId?'New preparation template':editor.version===null?'New template version':'Edit draft version '+editor.version}</h3><p className="mt-1 text-sm text-muted-foreground">Keep the scope specific. Only include items your firm wants to consider for this appearance.</p></div><Button type="button" size="icon" variant="ghost" aria-label="Close template editor" onClick={()=>setEditor(null)}><X size={16}/></Button></div>
      {!editor.templateId&&<div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Template name<input required maxLength={160} className="field mt-1 w-full" value={editor.name} onChange={e=>setEditor(v=>v?{...v,name:e.target.value,...(!keyTouched?{templateKey:slug(e.target.value)}:{})}:v)}/></label>
        <label className="text-sm">Stable key<input required maxLength={50} pattern="[a-z0-9]+([.-][a-z0-9]+)*" className="field mt-1 w-full" value={editor.templateKey} onChange={e=>{setKeyTouched(true);setEditor(v=>v?{...v,templateKey:e.target.value}:v)}} placeholder="local-court-mention"/></label>
      </div>}
      {!editor.templateId&&<div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Jurisdiction<input required maxLength={100} className="field mt-1 w-full" value={editor.jurisdiction} onChange={e=>setEditor(v=>v?{...v,jurisdiction:e.target.value}:v)}/></label>
        <label className="text-sm">Court / registry<input maxLength={160} className="field mt-1 w-full" value={editor.court} onChange={e=>setEditor(v=>v?{...v,court:e.target.value}:v)} placeholder="Local Court"/></label>
        <label className="text-sm">Matter type<input maxLength={100} className="field mt-1 w-full" value={editor.matterType} onChange={e=>setEditor(v=>v?{...v,matterType:e.target.value}:v)} placeholder="Criminal"/></label>
        <label className="text-sm">Appearance type<select required disabled={!!editor.templateId} className="field mt-1 w-full" value={editor.appearanceType} onChange={e=>setEditor(v=>v?{...v,appearanceType:e.target.value as RequirementTemplateAppearanceType}:v)}><option value="">Choose an appearance type</option>{APPEARANCE_TYPES.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="text-sm sm:col-span-2">Procedural stage<input maxLength={100} className="field mt-1 w-full" value={editor.proceduralStage} onChange={e=>setEditor(v=>v?{...v,proceduralStage:e.target.value}:v)} placeholder="Pre-hearing"/></label>
        <label className="text-sm sm:col-span-2">Purpose and scope<textarea maxLength={2000} className="field mt-1 w-full" rows={2} value={editor.description} onChange={e=>setEditor(v=>v?{...v,description:e.target.value}:v)} placeholder="Describe when this workflow is useful and its limitations."/></label>
      </div>}
      {editor.templateId&&<div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">Template identity and scope remain unchanged across versions. This draft will become the next immutable published version.</div>}
      <div><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-medium">Preparation items</h4><p className="text-xs text-muted-foreground">Stable keys let LegalOS recognise the same item across versions.</p></div><Button type="button" size="sm" variant="outline" onClick={()=>setEditor(v=>v&&v.items.length<50?{...v,items:[...v.items,blankItem()]}:v)} disabled={editor.items.length>=50}><Plus size={13}/> Add item</Button></div>
        <div className="mt-3 space-y-3">
          {editor.items.map((item,index)=><div key={index} className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-muted-foreground">{'Item '+(index+1)}</span><Button type="button" size="icon" variant="ghost" aria-label={'Remove item '+(index+1)} disabled={editor.items.length===1} onClick={()=>setEditor(v=>v?{...v,items:v.items.filter((_,i)=>i!==index)}:v)}><X size={14}/></Button></div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-muted-foreground">Stable key<input required maxLength={60} pattern="[a-z0-9]+([.-][a-z0-9]+)*" className="field mt-1 w-full" value={item.key} onChange={e=>setEditor(v=>v?{...v,items:v.items.map((x,i)=>i===index?{...x,key:e.target.value}:x)}:v)} placeholder="confirm-instructions"/></label>
              <label className="text-xs text-muted-foreground">Item title<input required maxLength={200} className="field mt-1 w-full" value={item.title} onChange={e=>setEditor(v=>v?{...v,items:v.items.map((x,i)=>i===index?{...x,title:e.target.value}:x)}:v)} placeholder="Confirm client instructions"/></label>
              <label className="text-xs text-muted-foreground sm:col-span-2">Context / description<textarea maxLength={2000} rows={2} className="field mt-1 w-full" value={item.description??''} onChange={e=>setEditor(v=>v?{...v,items:v.items.map((x,i)=>i===index?{...x,description:e.target.value}:x)}:v)} placeholder="What should the lawyer consider?"/></label>
            </div>
          </div>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="max-w-xl text-xs leading-5 text-muted-foreground">Saving creates or updates an unpublished draft. It will not be available to the team until an owner publishes it.</p>
        <div className="flex gap-2"><Button type="button" size="sm" variant="ghost" onClick={()=>setEditor(null)}>Cancel</Button><Button size="sm" disabled={saving||!editor.name.trim()||!editor.appearanceType.trim()||editor.items.some(item=>!item.key.trim()||!item.title.trim())}><Save size={14}/>{saving?'Saving…':editor.version===null&&!editor.templateId?'Create draft':editor.version===null?'Save new version':'Save draft'}</Button></div>
      </div>
      {canPublish&&<div className="flex justify-end"><Button type="button" size="sm" onClick={()=>publishMutation.mutate({templateId:editor.templateId!,version:editor.version!})} disabled={publishMutation.isPending}><Check size={14}/> Publish version {editor.version}</Button></div>}
    </form>}
  </section>;
}

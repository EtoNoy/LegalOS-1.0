import { useState } from 'react';
import { useInfiniteQuery,useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getCrmStageRules,saveCrmStageRule,getCrmStageHistory } from '@/lib/legalos/crm-automation.functions';
import { useScheduleZone } from './schedule-zone';
type Stage={id:string;name:string;stage_type:string};
type Rule=Awaited<ReturnType<typeof getCrmStageRules>>[number];
export function CrmStageAutomation({firmId,pipelineId,stages}:{firmId:string;pipelineId:string;stages:Stage[]}) {
  const qc=useQueryClient(),load=useServerFn(getCrmStageRules),save=useServerFn(saveCrmStageRule);
  const query=useQuery({queryKey:['crm',firmId,'stage-rules',pipelineId],queryFn:()=>load({data:{firmId,pipelineId}})});
  const [editing,setEditing]=useState<{stage:Stage;rule:Rule|undefined}|null>(null);
  const [title,setTitle]=useState('');const [delay,setDelay]=useState(24);const [enabled,setEnabled]=useState(false);
  const open=(stage:Stage)=>{const rule=query.data?.find(row=>row.stage_id===stage.id);setEditing({stage,rule});setTitle(rule?.title??'Follow up enquiry');setDelay(rule?.delay_hours??24);setEnabled(rule?.enabled??false);};
  const mutation=useMutation({mutationFn:()=>{if(!editing)throw new Error('Choose a stage.');return save({data:{firmId,pipelineId,stageId:editing.stage.id,title,delayHours:delay,enabled,...(editing.rule?{expectedUpdatedAt:editing.rule.updated_at}:{})}});},onSuccess:async()=>{await qc.invalidateQueries({queryKey:['crm',firmId,'stage-rules',pipelineId]});setEditing(null);toast.success('Stage follow-up rule saved.');},onError:error=>toast.error(error.message)});
  return <section className="rounded-lg border p-4 space-y-3">
    <h3 className="font-semibold">Stage follow-up automation</h3><p className="muted-copy">Optionally create an internal task when an enquiry enters a stage, assigned to its active owner (or left unassigned). Existing enquiries are not processed retroactively. No duplicate unfinished rule task or external message is created.</p>
    {query.isPending?<p role="status">Loading rules…</p>:query.error?<p role="alert" className="text-destructive text-sm">{query.error.message}</p>:<div className="space-y-2">{stages.filter(stage=>['active','on_hold'].includes(stage.stage_type)).map(stage=>{const rule=query.data?.find(row=>row.stage_id===stage.id);return <div key={stage.id} className="flex flex-wrap items-center justify-between gap-2 border rounded p-3"><div><p className="font-medium text-sm">{stage.name}</p><p className="muted-copy">{rule?.enabled?rule.title+' · Due in '+rule.delay_hours+' hours':'No automatic task'}</p></div><Button size="sm" variant="outline" onClick={()=>open(stage)}>Configure</Button></div>;})}</div>}
    {editing&&<form className="form-stack border rounded-lg p-3" onSubmit={event=>{event.preventDefault();mutation.mutate();}}><h4 className="font-medium">{editing.stage.name}</h4><label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/> Enable follow-up task</label><label>Task title<input className="field" required maxLength={200} value={title} onChange={event=>setTitle(event.target.value)}/></label><label>Hours until task is due<input className="field" type="number" required min={1} max={720} value={delay} onChange={event=>setDelay(Number(event.target.value))}/></label><div className="heading-actions"><Button type="button" variant="outline" onClick={()=>setEditing(null)}>Cancel</Button><Button type="submit" disabled={mutation.isPending||!title.trim()||!Number.isInteger(delay)||delay<1||delay>720}>{mutation.isPending?'Saving…':'Save rule'}</Button></div></form>}
  </section>;
}
export function CrmStageHistory({firmId,enquiryId}:{firmId:string;enquiryId:string}) {
  const zone=useScheduleZone(),load=useServerFn(getCrmStageHistory);
  const query=useInfiniteQuery({queryKey:['crm',firmId,'stage-history',enquiryId],initialPageParam:0,queryFn:({pageParam})=>load({data:{firmId,enquiryId,offset:pageParam}}),getNextPageParam:p=>p.records.length&&p.offset+p.records.length<p.total?p.offset+p.records.length:undefined});
  const records=query.data?.pages.flatMap(p=>p.records)??[];
  return <section className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Stage history</h3><p className="muted-copy">Recorded movements since stage tracking was introduced. Older unrecorded movements are not reconstructed.</p>
    {query.isPending?<p role="status">Loading stage history…</p>:query.error?<p role="alert" className="text-destructive text-sm">{query.error.message}</p>:records.length?<ol className="space-y-2">{records.map(row=><li key={row.id} className="border-b pb-2 last:border-0"><div className="flex flex-wrap justify-between gap-1"><strong className="text-sm">{row.from_stage_name?row.from_stage_name+' → ':''}{row.to_stage_name}</strong><time className="text-xs text-muted-foreground">{new Date(row.entered_at).toLocaleString('en-AU',{timeZone:zone})}</time></div><p className="muted-copy">{row.actor_name}{row.previous_entered_at?' · Previous stage: '+Math.max(0,Math.round((Date.parse(row.entered_at)-Date.parse(row.previous_entered_at))/3600000))+' hours':''}{row.follow_up_task_id?' · Follow-up task created':''}</p></li>)}</ol>:<p className="muted-copy">No movements recorded since tracking began.</p>}
    {query.hasNextPage&&<Button type="button" size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Load earlier movements</Button>}
  </section>;
}

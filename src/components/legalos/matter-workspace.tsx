import { useState } from 'react';
import { CalendarDays, Check, FileText, Info, Plus, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { documents, invoices, matterProfiles, type DirectoryRow } from '@/lib/legalos/data';
import { Modal, SectionHeading, Status } from './primitives';

type MatterTab = 'Overview' | 'Activity' | 'Documents' | 'Billing';
type PreviewTask = { id: string; title: string; due: string; completed: boolean };

const stages = ['Intake', 'Active work', 'Review', 'Resolved'];

export function MatterWorkspace({ row, onClose }: { row: DirectoryRow; onClose: () => void }) {
  const profile = matterProfiles[row.id];
  const relatedDocuments = documents.filter(document => document.secondary.includes(row.id));
  const relatedInvoices = invoices.filter(invoice => invoice.secondary.includes(row.id));
  const [tab, setTab] = useState<MatterTab>('Overview');
  const [status, setStatus] = useState(row.status);
  const [addingTask, setAddingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [tasks, setTasks] = useState<PreviewTask[]>([
    { id: `${row.id}-next`, title: profile?.nextStep ?? 'Confirm the next step with the responsible solicitor.', due: row.date, completed: row.status === 'Closed' },
    { id: `${row.id}-review`, title: 'Review the matter summary and related records.', due: 'This week', completed: false },
  ]);
  const currentStage = status === 'Closed' ? 3 : ['In review', 'Awaiting client'].includes(status) ? 2 : status === 'In progress' ? 1 : 0;
  const addTask = (event: React.FormEvent) => {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;
    setTasks(current => [...current, { id: `preview-${current.length + 1}`, title, due: 'Preview task', completed: false }]);
    setTaskTitle('');
    setAddingTask(false);
  };

  return <Modal title={row.name} onClose={onClose} wide>
    <div className="matter-identity">
      <div><p className="eyebrow">{row.id} · {row.category}</p><p>{row.secondary}</p></div>
      <label className="matter-status-control">Preview status
        <select aria-label="Matter preview status" className="select-field" value={status} onChange={event => setStatus(event.target.value)}>
          {Array.from(new Set([row.status, 'New', 'In progress', 'Awaiting client', 'In review', 'Closed'])).map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
    </div>
    <div className="matter-stage" aria-label={`Matter stage: ${stages[currentStage]}`}>
      {stages.map((stage, index) => <div key={stage} className={index < currentStage ? 'complete' : index === currentStage ? 'current' : ''}>
        <span>{index < currentStage ? <Check size={11}/> : index + 1}</span><small>{stage}</small>
      </div>)}
    </div>
    <div className="section-tabs matter-tabs" aria-label="Matter sections">
      {(['Overview', 'Activity', 'Documents', 'Billing'] as const).map(value => <Button variant="ghost" key={value} className={tab === value ? 'selected' : ''} aria-pressed={tab === value} onClick={() => setTab(value)}>
        {value}{value === 'Activity' && profile ? ` ${profile.activity.length}` : value === 'Documents' && relatedDocuments.length > 0 ? ` ${relatedDocuments.length}` : value === 'Billing' && relatedInvoices.length > 0 ? ` ${relatedInvoices.length}` : ''}
      </Button>)}
    </div>

    {tab === 'Overview' && <>
      <div className="matter-overview">
        <div>
          <SectionHeading title="Matter brief" subtitle={profile ? `Opened ${profile.opened}` : 'Preview matter record'}/>
          <p className="matter-summary">{profile?.summary ?? 'This preview matter has no detailed sample brief yet. Add a task below to review the intended workflow.'}</p>
          <div className="next-step"><span className="eyebrow">NEXT STEP</span><p>{profile?.nextStep ?? 'Confirm the scope and next step with the responsible solicitor.'}</p></div>
          <SectionHeading title="Key dates" subtitle="Appointments, requests and deadlines"/>
          {profile?.keyDates.length ? <div className="matter-date-list">{profile.keyDates.map(item => <div key={`${item.date}-${item.label}`}>
            <CalendarDays size={15}/><div><h3>{item.label}</h3><p>{item.kind}</p></div><time className="mono">{item.date}</time>
          </div>)}</div> : <p className="muted-copy">No key dates have been added to this preview matter.</p>}
        </div>
        <aside className="matter-aside">
          <SectionHeading title="Responsibility"/>
          <dl className="detail-list">
            <div><dt>Client</dt><dd>{row.secondary}</dd></div>
            <div><dt>Responsible solicitor</dt><dd>{row.owner}</dd></div>
            <div><dt>Practice area</dt><dd>{row.category}</dd></div>
            <div><dt>Current status</dt><dd><Status value={status}/></dd></div>
            <div><dt>Next recorded date</dt><dd className="mono">{row.date}</dd></div>
          </dl>
        </aside>
      </div>
      <section className="matter-tasks">
        <SectionHeading title="Tasks requiring attention" subtitle="Preview changes last only until this dialog is closed">
          <Button variant="ghost" size="sm" onClick={() => setAddingTask(value => !value)}><Plus/>Add preview task</Button>
        </SectionHeading>
        {addingTask && <form className="inline-task-form" onSubmit={addTask}>
          <input autoFocus aria-label="Preview task title" className="field" placeholder="Describe the next action" value={taskTitle} onChange={event => setTaskTitle(event.target.value)} required/>
          <Button type="submit" size="sm">Add task</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAddingTask(false)}>Cancel</Button>
        </form>}
        {tasks.map(task => <label className={`task-item ${task.completed ? 'completed' : ''}`} key={task.id}>
          <input type="checkbox" aria-label={task.title} checked={task.completed} onChange={event => setTasks(current => current.map(item => item.id === task.id ? { ...item, completed: event.target.checked } : item))}/>
          <div><h3>{task.title}</h3><p>{task.due} · {row.owner}</p></div>
        </label>)}
      </section>
    </>}

    {tab === 'Activity' && <section>
      <SectionHeading title="Matter activity" subtitle="A chronological sample history"/>
      {profile?.activity.length ? <div className="activity-timeline">{profile.activity.map(item => <article key={`${item.date}-${item.title}`}>
        <div className="activity-marker"/><time className="mono">{item.date}</time><div><h3>{item.title}</h3><p>{item.detail}</p><small>{item.actor}</small></div>
      </article>)}</div> : <div className="empty-state compact"><h2>No activity yet</h2><p>This preview matter has no sample history.</p></div>}
    </section>}

    {tab === 'Documents' && <section>
      <SectionHeading title="Related documents" subtitle={`${relatedDocuments.length} linked sample ${relatedDocuments.length === 1 ? 'record' : 'records'}`}/>
      {relatedDocuments.length ? <div className="table-wrap"><table className="data-table static-table"><thead><tr><th>Document</th><th>Category</th><th>Status</th><th>Modified</th></tr></thead><tbody>{relatedDocuments.map(document => <tr key={document.id}><td><div className="record-with-icon"><FileText size={15}/><div><div className="table-name">{document.name}</div><div className="table-subtext mono">{document.id}</div></div></div></td><td>{document.category}</td><td><Status value={document.status}/></td><td className="mono">{document.date}</td></tr>)}</tbody></table></div> : <div className="empty-state compact"><FileText className="mx-auto"/><h2>No linked documents</h2><p>Document storage is not connected in this foundation.</p></div>}
      <p className="sample-note">Document names and associations are sample metadata. Files cannot be opened, uploaded or shared.</p>
    </section>}

    {tab === 'Billing' && <section>
      <SectionHeading title="Related invoices" subtitle="AUD · Sample billing records"/>
      {relatedInvoices.length ? <div className="table-wrap"><table className="data-table static-table"><thead><tr><th>Invoice</th><th>Due date</th><th>Status</th><th>Amount</th></tr></thead><tbody>{relatedInvoices.map(invoice => <tr key={invoice.id}><td><div className="record-with-icon"><ReceiptText size={15}/><div><div className="table-name mono">{invoice.id}</div><div className="table-subtext">{invoice.category}</div></div></div></td><td className="mono">{invoice.date}</td><td><Status value={invoice.status}/></td><td className="mono">{invoice.amount}</td></tr>)}</tbody></table></div> : <div className="empty-state compact"><ReceiptText className="mx-auto"/><h2>No linked invoices</h2><p>There are no sample invoices for this matter.</p></div>}
      <p className="sample-note">Invoices are for interface review only. Payments, reminders and trust accounting are not enabled.</p>
    </section>}

    <div className="notice-band matter-notice"><Info/>Sample matter workspace. Status and task changes are temporary and are not saved or shared.</div>
  </Modal>;
}

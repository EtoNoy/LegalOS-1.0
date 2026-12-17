import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, Check, Clock3, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { getFirmAuditHistory, getFirmSettings, getFirmSettingsHistory, saveFirmSettings } from '@/lib/legalos/firm.functions';
import { SectionHeading } from './primitives';

export type FirmSettingsSection = 'branding' | 'practice' | 'workflows' | 'billing' | 'client_experience' | 'security' | 'documents';
type FieldOption = { value: string; label: string };
type FieldDefinition = {
  key: string;
  label: string;
  description: string;
  type?: 'text' | 'textarea' | 'select' | 'checkbox' | 'number' | 'date' | 'url' | 'email' | 'color';
  min?: number;
  max?: number;
  step?: number;
  options?: FieldOption[];
  placeholder?: string;
};
type FieldValue = string | boolean;
type SectionDefinition = {
  title: string;
  description: string;
  notice: string;
  fields: FieldDefinition[];
  defaults: Record<string, FieldValue>;
};

const sectionDefinitions: Record<FirmSettingsSection, SectionDefinition> = {
  branding: {
    title: 'Brand & correspondence',
    description: 'Keep the firm identity and correspondence conventions together.',
    notice: 'These details are stored centrally for the firm. Logo uploads, generated letterheads and automatic insertion into documents still require their respective media and document-template integrations.',
    fields: [
      { key: 'website', label: 'Firm website', description: 'Public website address used in firm correspondence.', type: 'url', placeholder: 'https://www.example.com' },
      { key: 'legalName', label: 'Registered legal name', description: 'The legal entity name where it differs from the trading name.', placeholder: 'Registered entity name' },
      { key: 'professionalBody', label: 'Professional body / jurisdiction', description: 'The regulator or professional body relevant to this practice.', placeholder: 'e.g. State or territory law society' },
      { key: 'brandColour', label: 'Primary brand colour', description: 'Hex colour reference for future branded templates.', type: 'color' },
      { key: 'letterheadFooter', label: 'Letterhead footer', description: 'Standard footer wording for future correspondence templates.', type: 'textarea' },
      { key: 'emailSignature', label: 'Firm-wide email signature', description: 'Shared signature wording for future communication templates.', type: 'textarea' },
    ],
    defaults: { website: '', legalName: '', professionalBody: '', brandColour: '#334155', letterheadFooter: '', emailSignature: '' },
  },
  practice: {
    title: 'Practice configuration',
    description: 'Define the legal work your firm accepts and the conventions used to organise it.',
    notice: 'Saved defaults are used when creating new matters: the default status is preselected and configured practice areas are offered as suggestions. Existing matters are not rewritten. Custom-field rendering and automatic numbering still require integration.',
    fields: [
      { key: 'practiceAreas', label: 'Practice areas', description: 'One practice area per line. Keep names consistent with the areas used by intake and matter records.', type: 'textarea', placeholder: 'Commercial law\nProperty law\nWills & estates' },
      { key: 'matterTypes', label: 'Matter types', description: 'Reusable matter classifications, one per line.', type: 'textarea', placeholder: 'Advisory\nDispute\nTransaction' },
      { key: 'defaultMatterStatus', label: 'Default matter status', description: 'The initial status to use when a new matter is opened.', type: 'select', options: [{ value: 'new', label: 'New' }, { value: 'in_progress', label: 'In progress' }, { value: 'awaiting_client', label: 'Awaiting client' }] },
      { key: 'matterReferencePrefix', label: 'Matter reference prefix', description: 'Proposed prefix for future matter references. Existing references remain unchanged.', placeholder: 'MAT' },
      { key: 'clientReferencePrefix', label: 'Client reference prefix', description: 'Proposed prefix for future client references.', placeholder: 'CLI' },
      { key: 'customFields', label: 'Custom field register', description: 'Describe firm-specific fields and the record types they belong to, one per line.', type: 'textarea', placeholder: 'Matter: Court file number\nClient: Preferred contact method' },
    ],
    defaults: { practiceAreas: 'Commercial law\nProperty law\nWills & estates', matterTypes: 'Advisory\nDispute\nTransaction', defaultMatterStatus: 'new', matterReferencePrefix: 'MAT', clientReferencePrefix: 'CLI', customFields: '' },
  },
  workflows: {
    title: 'Workflows & automation',
    description: 'Create consistent checklists and define the firm’s intended workflow standards.',
    notice: 'Saved workflow templates are currently a controlled reference library. They do not automatically create tasks, send communications or trigger approvals until the workflow engine is connected. No automation is represented as active by these settings.',
    fields: [
      { key: 'matterOpeningChecklist', label: 'Matter opening checklist', description: 'One step per line. Consider conflicts, engagement terms, identity checks and scope confirmation.', type: 'textarea' },
      { key: 'courtPreparationChecklist', label: 'Court preparation checklist', description: 'Standard preparation steps for hearings and court events.', type: 'textarea' },
      { key: 'matterClosureChecklist', label: 'Matter closure checklist', description: 'Closure, final correspondence, billing and document retention steps.', type: 'textarea' },
      { key: 'defaultTaskOwner', label: 'Default task assignment approach', description: 'The preferred owner when a workflow step is created.', type: 'select', options: [{ value: 'matter_responsible', label: 'Matter responsible solicitor' }, { value: 'creator', label: 'Person creating the task' }, { value: 'unassigned', label: 'Leave unassigned' }] },
      { key: 'requireApproval', label: 'Require supervisor review for completed matter-opening checks', description: 'Record the firm’s intended review standard. Workflow enforcement is not yet connected.', type: 'checkbox' },
    ],
    defaults: { matterOpeningChecklist: 'Complete conflict check\nConfirm client identity\nIssue costs disclosure and engagement terms\nRecord scope and responsible solicitor', courtPreparationChecklist: 'Confirm hearing details and deadlines\nReview pleadings and evidence\nPrepare hearing bundle\nConfirm client and witness availability', matterClosureChecklist: 'Confirm final work is complete\nIssue final invoice and reconcile payments\nSend closing correspondence\nReview document retention and legal holds', defaultTaskOwner: 'matter_responsible', requireApproval: true },
  },
  billing: {
    title: 'Billing & finance defaults',
    description: 'Set the firm’s standard invoice and payment conventions.',
    notice: 'Saved defaults are applied when creating new draft invoices, including currency, tax, invoice prefix and payment terms. Changes do not rewrite existing invoices or send payment reminders. Trust accounting is deliberately excluded: this configuration is not a trust ledger, reconciliation tool or compliance certification.',
    fields: [
      { key: 'currency', label: 'Operating currency', description: 'Currency used for ordinary firm invoices.', type: 'select', options: [{ value: 'AUD', label: 'AUD — Australian dollar' }, { value: 'NZD', label: 'NZD — New Zealand dollar' }, { value: 'USD', label: 'USD — US dollar' }, { value: 'GBP', label: 'GBP — Pound sterling' }] },
      { key: 'taxLabel', label: 'Tax label', description: 'The tax name displayed in ordinary billing templates.', placeholder: 'GST' },
      { key: 'taxRate', label: 'Standard tax rate (%)', description: 'Reference rate only. Confirm the correct treatment for each supply.', type: 'number', min: 0, max: 100, step: 0.01, placeholder: '10' },
      { key: 'paymentTermsDays', label: 'Standard payment terms (days)', description: 'Default number of days between invoice issue and due date.', type: 'number', min: 0, max: 365, step: 1, placeholder: '14' },
      { key: 'invoicePrefix', label: 'Invoice reference prefix', description: 'Proposed prefix for future invoices; does not alter existing invoice numbers.', placeholder: 'INV' },
      { key: 'paymentInstructions', label: 'Payment instructions', description: 'Standard payment wording for future invoice templates.', type: 'textarea' },
      { key: 'reminderSchedule', label: 'Preferred reminder schedule (days after due date)', description: 'One number per line. This is a proposed schedule, not an active sending rule.', type: 'textarea', placeholder: '3\n7\n14' },
    ],
    defaults: { currency: 'AUD', taxLabel: 'GST', taxRate: '10', paymentTermsDays: '14', invoicePrefix: 'INV', paymentInstructions: '', reminderSchedule: '3\n7\n14' },
  },
  client_experience: {
    title: 'Client experience standards',
    description: 'Document the standards that shape client intake, communication and service.',
    notice: 'These standards are saved for the firm and can guide future client-facing workflows. They do not send automatic replies, issue review requests or grant portal access. Review requests must be voluntary and must not be selectively sent only to clients expected to provide positive feedback.',
    fields: [
      { key: 'responseTargetHours', label: 'Target first response (business hours)', description: 'The service target for acknowledging a new enquiry.', type: 'number', min: 1, max: 168, step: 1, placeholder: '4' },
      { key: 'businessHours', label: 'Client contact hours', description: 'The hours clients should expect routine contact.', placeholder: 'Monday–Friday, 9:00 am–5:00 pm' },
      { key: 'preferredChannels', label: 'Preferred client communication channels', description: 'One channel per line.', type: 'textarea', placeholder: 'Email\nTelephone\nClient portal (when available)' },
      { key: 'enquiryAcknowledgement', label: 'Enquiry acknowledgement template', description: 'Draft wording for a future connected acknowledgement workflow.', type: 'textarea' },
      { key: 'reviewRequestPolicy', label: 'Review request policy', description: 'Document the firm’s neutral, voluntary review-request approach.', type: 'textarea' },
      { key: 'clientCareOwner', label: 'Client care escalation owner', description: 'Role or position responsible for unresolved service concerns.', placeholder: 'Practice manager' },
    ],
    defaults: { responseTargetHours: '4', businessHours: 'Monday–Friday, 9:00 am–5:00 pm', preferredChannels: 'Email\nTelephone', enquiryAcknowledgement: 'Thank you for contacting our firm. We have received your enquiry and will review the information provided before contacting you about the next steps.', reviewRequestPolicy: 'Invite clients to provide honest, voluntary feedback without incentives or selective targeting.', clientCareOwner: '' },
  },
  security: {
    title: 'Security & privacy policy register',
    description: 'Record the firm’s security ownership, review cadence and information-handling policies.',
    notice: 'This is a policy register, not an authentication or authorisation control panel. It does not change MFA, sessions, database permissions, ethical walls or data retention enforcement. Those safeguards must remain enforced by the identity provider and server/database layers.',
    fields: [
      { key: 'securityContact', label: 'Security and privacy contact', description: 'Role or position responsible for security and privacy escalation.', placeholder: 'Firm owner / Privacy Officer' },
      { key: 'accessReviewDays', label: 'Membership access review interval (days)', description: 'How often the firm intends to review active member access.', type: 'number', min: 1, max: 365, step: 1, placeholder: '90' },
      { key: 'incidentResponse', label: 'Incident response procedure', description: 'Record the internal escalation and containment steps.', type: 'textarea' },
      { key: 'dataHandling', label: 'Client information handling standard', description: 'Document classification, sharing and secure communication expectations.', type: 'textarea' },
      { key: 'exportApproval', label: 'Require owner approval before staff data exports', description: 'Policy declaration only; export enforcement must be implemented separately.', type: 'checkbox' },
      { key: 'retentionReview', label: 'Retention policy review date', description: 'Date for the next review of the firm’s retention schedule.', type: 'date' },
    ],
    defaults: { securityContact: '', accessReviewDays: '90', incidentResponse: '', dataHandling: '', exportApproval: true, retentionReview: '' },
  },
  documents: {
    title: 'Documents & data defaults',
    description: 'Define the filing conventions and metadata standards used by the firm.',
    notice: 'The default category is preselected in the upload form. New matters automatically receive this top-level folder structure; existing matters can use Apply matter template to add missing folders without moving documents. Folder and naming conventions remain visible as guidance, and LegalOS does not silently rename or move uploaded files. Retention execution and legal-hold enforcement still require integration with the storage lifecycle.',
    fields: [
      { key: 'folderTemplate', label: 'Default matter folder structure', description: 'One folder per line, in the preferred order.', type: 'textarea', placeholder: '01 - Instructions\n02 - Correspondence\n03 - Pleadings\n04 - Evidence\n05 - Court documents\n06 - Costs and invoices' },
      { key: 'fileNamingConvention', label: 'File naming convention', description: 'Describe the standard order of date, document type, subject and version.', placeholder: 'YYYY-MM-DD - Document type - Description - v01' },
      { key: 'defaultDocumentCategory', label: 'Default document category', description: 'Category used when a document is not yet classified.', placeholder: 'General correspondence' },
      { key: 'requiredMetadata', label: 'Recommended document metadata', description: 'One field per line.', type: 'textarea', placeholder: 'Document date\nDocument type\nAuthor\nConfidentiality\nRelated matter' },
      { key: 'retentionYears', label: 'Default retention review period (years)', description: 'Reference period only; not an automated deletion instruction.', type: 'number', min: 1, max: 100, step: 1, placeholder: '7' },
      { key: 'legalHoldPolicy', label: 'Legal hold procedure', description: 'Describe who can apply, review and release a legal hold.', type: 'textarea' },
    ],
    defaults: { folderTemplate: '01 - Instructions\n02 - Correspondence\n03 - Pleadings\n04 - Evidence\n05 - Court documents\n06 - Costs and invoices', fileNamingConvention: 'YYYY-MM-DD - Document type - Description - v01', defaultDocumentCategory: 'General correspondence', requiredMetadata: 'Document date\nDocument type\nAuthor\nConfidentiality\nRelated matter', retentionYears: '7', legalHoldPolicy: '' },
  },
};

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
  useEffect(() => {
    const stored = query.data?.[section];
    const safeStored = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Record<string, FieldValue> : {};
    const merged = { ...definition.defaults, ...safeStored };
    setValues(merged);
    setSavedSnapshot(JSON.stringify(merged));
  }, [query.data, section, definition.defaults]);
  const dirty = JSON.stringify(values) !== savedSnapshot;
  const mutation = useMutation({
    mutationFn: () => saveSettings({ data: { firmId, section, value: values } }),
    onSuccess: async () => {
      setSavedSnapshot(JSON.stringify(values));
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'settings'] });
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'settings-history'] });
    },
  });
  const update = (key: string, value: FieldValue) => setValues(current => ({ ...current, [key]: value }));

  return <div className="space-y-5">
    <section className="rounded-xl border border-border bg-card p-5">
      <SectionHeading title={definition.title} subtitle={definition.description}/>
      {query.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading firm configuration…</p> : query.error ? <p role="alert" className="mt-4 text-sm text-destructive">{query.error.message}</p> : <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
        <div className="grid gap-4 md:grid-cols-2">
          {definition.fields.map(field => <label key={field.key} className={`block space-y-1.5 text-sm ${field.type === 'textarea' ? 'md:col-span-2' : ''}`}>
            <span className="font-medium">{field.label}</span>
            <span className="block text-xs leading-5 text-muted-foreground">{field.description}</span>
            {field.type === 'textarea' ? <textarea className="field min-h-24 w-full" rows={4} maxLength={12000} disabled={mutation.isPending} value={String(values[field.key] ?? '')} placeholder={field.placeholder} onChange={event => update(field.key, event.target.value)}/> :
              field.type === 'select' ? <select className="select-field w-full" disabled={mutation.isPending} value={String(values[field.key] ?? '')} onChange={event => update(field.key, event.target.value)}>{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
              field.type === 'checkbox' ? <span className="flex items-center gap-2 pt-2"><input type="checkbox" disabled={mutation.isPending} checked={Boolean(values[field.key])} onChange={event => update(field.key, event.target.checked)}/><span className="text-xs text-muted-foreground">Enabled in the recorded firm policy</span></span> :
              <input type={field.type ?? 'text'} className={`field w-full ${field.type === 'color' ? 'h-11 cursor-pointer p-1' : ''}`} disabled={mutation.isPending} maxLength={field.type === 'color' ? undefined : 2000} min={field.min} max={field.max} step={field.step} value={String(values[field.key] ?? '')} placeholder={field.placeholder} onChange={event => update(field.key, event.target.value)}/>}
          </label>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">{query.data?.updated_at ? `Last firm configuration update: ${new Date(String(query.data.updated_at)).toLocaleString('en-AU')}` : 'No saved configuration yet.'}</p>
          <div className="flex flex-wrap items-center gap-3">{!dirty && savedSnapshot && <span role="status" className="flex items-center gap-1 text-xs text-emerald-700"><Check size={14}/>Saved</span>}<Button type="button" variant="outline" disabled={mutation.isPending || JSON.stringify(values) === JSON.stringify(definition.defaults)} onClick={() => setValues(definition.defaults)}>Restore defaults</Button><Button type="submit" disabled={!dirty || mutation.isPending || query.isPending}>{mutation.isPending ? 'Saving…' : 'Save firm settings'}</Button></div>
        </div>
        {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
      </form>}
    </section>
    <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs leading-5 text-muted-foreground"><ShieldCheck size={15} className="mb-2"/> {definition.notice}</div>
  </div>;
}

export function FirmSettingsHistory() {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const getHistory = useServerFn(getFirmSettingsHistory);
  const query = useQuery({
    queryKey: ['firm', firmId, 'settings-history'],
    queryFn: () => getHistory({ data: { firmId } }),
    enabled: !!firmId,
    staleTime: 10_000,
  });
  const rows = query.data ?? [];
  const getAudit = useServerFn(getFirmAuditHistory);
  const auditQuery = useQuery({
    queryKey: ['firm', firmId, 'audit-history'],
    queryFn: () => getAudit({ data: { firmId, limit: 50 } }),
    enabled: !!firmId,
    staleTime: 10_000,
  });
  const auditRows = auditQuery.data ?? [];
  return <div className="space-y-4">
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Configuration change history" subtitle="Owner-only history of changes saved through the Settings workspace."/>
      {query.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading configuration history…</p> : query.error ? <p role="alert" className="mt-4 text-sm text-destructive">{query.error.message}</p> : rows.length ? <div className="mt-4 divide-y divide-border">{rows.map(row => {
        const previousValue = row.previous_value;
        const newValue = row.new_value;
        const changedFields = [...new Set([...Object.keys(previousValue), ...Object.keys(newValue)])].filter(key => JSON.stringify(previousValue[key]) !== JSON.stringify(newValue[key]));
        const changedSummary = changedFields.length ? `Changed: ${changedFields.slice(0, 4).join(', ')}${changedFields.length > 4 ? ` +${changedFields.length - 4} more` : ''}` : 'Configuration recorded';
        return <div key={String(row.id)} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 rounded-lg bg-muted p-2"><Activity size={15}/></span><div><p className="text-sm font-medium capitalize">{String(row.section).replaceAll('_', ' ')} settings updated</p><p className="text-xs text-muted-foreground">By {String(row.actor_name ?? 'Former member or unavailable account')} · {changedSummary}</p></div></div>
          <time className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" dateTime={String(row.created_at)}><Clock3 size={13}/>{new Date(String(row.created_at)).toLocaleString('en-AU')}</time>
        </div>;
      })}</div> : <div className="mt-5 rounded-lg bg-muted/30 p-5 text-center"><Activity size={20} className="mx-auto text-muted-foreground"/><p className="mt-2 text-sm font-medium">No configuration changes yet</p><p className="mt-1 text-xs text-muted-foreground">Saved firm configuration changes will appear here with a timestamp and section.</p></div>}
      <p className="mt-4 text-xs text-muted-foreground">Showing the 100 most recent configuration changes. Membership history remains available in Team & access.</p>
    </section>
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Firm activity audit log" subtitle="Owner-only record of audited changes across firm records. Sensitive field values are not displayed here."/>
      {auditQuery.isPending ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading firm audit history…</p> : auditQuery.error ? <p role="alert" className="mt-4 text-sm text-destructive">{auditQuery.error.message}</p> : auditRows.length ? <div className="mt-4 divide-y divide-border">{auditRows.map(event => <div key={String(event.id)} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0"><p className="text-sm font-medium capitalize">{String(event.action)} · {String(event.table_name).replaceAll('_', ' ')}</p><p className="mt-1 text-xs text-muted-foreground">By {event.actor_name} · {event.changed_fields.length ? `Fields: ${event.changed_fields.join(', ')}${event.additional_field_count ? ` +${event.additional_field_count} more` : ''}` : 'Record activity'}</p></div>
        <time className="shrink-0 text-xs text-muted-foreground" dateTime={String(event.created_at)}>{new Date(String(event.created_at)).toLocaleString('en-AU')}</time>
      </div>)}</div> : <div className="mt-5 rounded-lg bg-muted/30 p-5 text-center"><Activity size={20} className="mx-auto text-muted-foreground"/><p className="mt-2 text-sm font-medium">No firm audit events yet</p><p className="mt-1 text-xs text-muted-foreground">Audited record changes will appear here as they occur.</p></div>}
      <p className="mt-4 text-xs text-muted-foreground">Showing up to 50 recent events. Audit details are read-only and are not editable from Settings.</p>
    </section>
  </div>;
}

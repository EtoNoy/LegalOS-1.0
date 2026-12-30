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
export type FieldValue = string | boolean;
type SectionDefinition = {
  title: string;
  description: string;
  notice: string;
  fields: FieldDefinition[];
  defaults: Record<string, FieldValue>;
};

export const sectionDefinitions: Record<FirmSettingsSection, SectionDefinition> = {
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

export function settingsLabels(key:string) {
  const aliases: Record<string,string[]> = {
    personal:['Dark mode','Light mode','Theme','Colour palette','Density','Timezone','Date format','Week starts on','Display name','Reduce motion','Higher contrast','Alerts','Notifications'],
    team:['Add member','Roles','Suspend','Access history'],
    experience:['Website enquiry form','Intake link'],
    profile:['Trading name','Contact email','Phone','Address'],
    audit:['Activity log','Change history'],
  };
  const section = key==='profile'?'branding':key==='experience'?'client_experience':key;
  return [...(aliases[key]??[]), ...(sectionDefinitions[section as FirmSettingsSection]?.fields ?? []).map(field=>field.label)];
}

export function settingsAnchor(key:string, label:string) {
  if(key==='personal'){
    if(/alerts|notifications/i.test(label)) return 'preferences-Notifications';
    if(/calendar|timezone|date format|week starts/i.test(label)) return 'preferences-Calendar';
    if(/display name/i.test(label)) return 'preferences-Account';
    return 'preferences-Appearance';
  }
  const section = key==='profile'?'branding':key==='experience'?'client_experience':key;
  const field = sectionDefinitions[section as FirmSettingsSection]?.fields.find(item=>item.label===label);
  return field ? 'setting-'+field.key : undefined;
}

export type TaskWorkflowTemplateItem = {
  title: string;
  dueDays: number;
};

export type TaskWorkflowTemplate = {
  id: string;
  title: string;
  description: string;
  tasks: TaskWorkflowTemplateItem[];
};

/**
 * Administrative starter checklists only. Firms must review and adapt each
 * checklist to their practice, client engagement and applicable requirements.
 */
export const taskWorkflowTemplates: TaskWorkflowTemplate[] = [
  {
    id: 'matter-opening',
    title: 'New matter opening',
    description: 'A general administrative checklist for setting up a new client matter.',
    tasks: [
      { title: 'Confirm client identity and contact details', dueDays: 0 },
      { title: 'Complete and record the conflict check', dueDays: 0 },
      { title: 'Confirm engagement terms and costs disclosure', dueDays: 1 },
      { title: 'Assign the responsible matter owner', dueDays: 1 },
      { title: 'Request initial documents and instructions', dueDays: 2 },
      { title: 'Record key dates and upcoming deadlines', dueDays: 2 },
    ],
  },
  {
    id: 'conveyancing-opening',
    title: 'Conveyancing — file opening',
    description: 'A customisable intake and file-setup checklist for a property transaction.',
    tasks: [
      { title: 'Confirm client and property details', dueDays: 0 },
      { title: 'Record transaction type and key parties', dueDays: 0 },
      { title: 'Request the contract and supporting documents', dueDays: 1 },
      { title: 'Record known finance, inspection and settlement dates', dueDays: 1 },
      { title: 'Confirm responsible team member and communication plan', dueDays: 2 },
      { title: 'Prepare an initial client update', dueDays: 2 },
      { title: 'Review the file for missing intake information', dueDays: 3 },
    ],
  },
  {
    id: 'wills-estates-intake',
    title: 'Wills & estates — client intake',
    description: 'A starter checklist for gathering instructions and organising an estate-related file.',
    tasks: [
      { title: 'Confirm client identity and scope of instructions', dueDays: 0 },
      { title: 'Request existing wills and relevant documents', dueDays: 1 },
      { title: 'Gather initial family and contact details', dueDays: 1 },
      { title: 'Record known assets, liabilities and key dates', dueDays: 2 },
      { title: 'Prepare questions for the client meeting', dueDays: 2 },
      { title: 'Send a follow-up summary and confirm next steps', dueDays: 3 },
    ],
  },
  {
    id: 'client-follow-up',
    title: 'Client follow-up',
    description: 'A short checklist for keeping a client informed and tracking agreed next steps.',
    tasks: [
      { title: 'Review the latest matter activity before contacting the client', dueDays: 0 },
      { title: 'Contact the client with an appropriate progress update', dueDays: 1 },
      { title: 'Record the outcome and any new instructions', dueDays: 1 },
      { title: 'Create follow-up tasks for outstanding actions', dueDays: 2 },
    ],
  },
];

export function getTaskTemplateDueDate(startDate: string, dueDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isInteger(dueDays) || dueDays < 0) {
    throw new Error('Choose a valid start date and non-negative due-day offset.');
  }
  const parts = startDate.split('-').map(Number);
  const year = parts[0] ?? Number.NaN;
  const month = parts[1] ?? Number.NaN;
  const day = parts[2] ?? Number.NaN;
  if (![year, month, day].every(Number.isInteger)) throw new Error('Choose a valid calendar date.');
  const dueDate = new Date(year, month - 1, day, 23, 59, 0, 0);
  if (dueDate.getFullYear() !== year || dueDate.getMonth() !== month - 1 || dueDate.getDate() !== day) {
    throw new Error('Choose a valid calendar date.');
  }
  dueDate.setDate(dueDate.getDate() + dueDays);
  return dueDate.toISOString();
}

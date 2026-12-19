import { checklistDeadline } from './scheduling';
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
    id: 'criminal-defence-opening',
    title: 'Criminal defence — new matter (first week)',
    description: 'A starter checklist for opening a criminal defence file. Adapt it to the matter and your own practice requirements.',
    tasks: [
      { title: 'Confirm client identity, contact details and a safe way to reach them', dueDays: 0 },
      { title: 'Run the conflict check, including co-accused and witnesses', dueDays: 0 },
      { title: 'Record the charges, court and next court date on the matter', dueDays: 0 },
      { title: 'Confirm bail status and any bail conditions with the client', dueDays: 0 },
      { title: 'Send the costs agreement and confirm Legal Aid status', dueDays: 1 },
      { title: 'Take initial instructions and record them on file', dueDays: 2 },
      { title: 'Request police facts, the brief of evidence and disclosure', dueDays: 2 },
      { title: 'Diarise filing and disclosure deadlines', dueDays: 3 },
      { title: 'Record co-accused, witnesses and prosecutor under People', dueDays: 3 },
    ],
  },
  {
    id: 'court-appearance-prep',
    title: 'Court appearance preparation',
    description: 'A checklist to run before and after a court date. Set the start date a few days before the appearance.',
    tasks: [
      { title: 'Confirm the date, time and courtroom, and tell the client', dueDays: 0 },
      { title: 'Review the brief and disclosure and update instructions', dueDays: 0 },
      { title: 'Prepare the court file and copies of documents', dueDays: 1 },
      { title: 'Remind the client of the appearance and any bail conditions', dueDays: 2 },
      { title: 'Confirm arrangements for any witnesses or material', dueDays: 2 },
      { title: 'After court: record the outcome and add the next date', dueDays: 4 },
      { title: 'After court: update the client on the outcome and next steps', dueDays: 4 },
    ],
  },
  {
    id: 'matter-finalisation',
    title: 'Finalising a matter',
    description: 'A starter checklist for wrapping up a matter once the outcome is known.',
    tasks: [
      { title: 'Record the final outcome and any orders on the matter', dueDays: 0 },
      { title: 'Advise the client of the outcome, any appeal rights and the time limits', dueDays: 1 },
      { title: 'Finalise the invoice or Legal Aid claim', dueDays: 3 },
      { title: 'Return original documents to the client', dueDays: 5 },
      { title: 'Close the matter and note the file retention date', dueDays: 7 },
    ],
  },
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

export function getTaskTemplateDueDate(startDate: string, dueDays: number, zone?: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isInteger(dueDays) || dueDays < 0) {
    throw new Error('Choose a valid start date and non-negative due-day offset.');
  }
  if (zone) return checklistDeadline(startDate, dueDays, zone);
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

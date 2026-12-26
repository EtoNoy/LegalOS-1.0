import { LayoutDashboard, PenLine, Users, BriefcaseBusiness, ListTodo, CalendarDays, MessagesSquare, Files, CreditCard, Star, PanelsTopLeft, ChartNoAxesCombined, Plug, Settings } from 'lucide-react';

export const navigation = [
  { title: 'Today', path: '/', icon: LayoutDashboard, group: 'main' },
  { title: 'Clients & enquiries', path: '/clients', icon: Users, group: 'main' },
  { title: 'Matters', path: '/matters', icon: BriefcaseBusiness, group: 'main' },
  { title: 'Tasks', path: '/tasks', icon: ListTodo, group: 'main' },
  { title: 'Calendar', path: '/calendar', icon: CalendarDays, group: 'main' },
  { title: 'Communications', path: '/communications', icon: MessagesSquare, group: 'main' },
  { title: 'Documents', path: '/documents', icon: Files, group: 'main' },
  { title: "Drafting", path: "/drafting", icon: PenLine, group: "main" },
  { title: 'Billing', path: '/payments', icon: CreditCard, group: 'main' },
  { title: 'Court list', path: '/court-list', icon: CalendarDays, group: 'hidden' },
  { title: 'Settings', path: '/settings', icon: Settings, group: 'management' },
  { title: 'Integrations', path: '/integrations', icon: Plug, group: 'management' },
  { title: 'Reputation & Reviews', path: '/reputation', icon: Star, group: 'preview' },
  { title: 'Client Portal', path: '/portal', icon: PanelsTopLeft, group: 'preview' },
  { title: 'Analytics', path: '/analytics', icon: ChartNoAxesCombined, group: 'preview' },
] as const;
export type Department = Exclude<(typeof navigation)[number]['path'], '/'>;
export type DirectoryRow = { id: string; name: string; secondary: string; category: string; status: string; owner: string; date: string; amount?: string };
export const clients: DirectoryRow[] = [
  { id: 'CL-001', name: 'Olivia Bennett', secondary: 'olivia.bennett@example.com', category: 'Individual', status: 'Active', owner: 'Sarah Mitchell', date: '10 Dec 2026' },
  { id: 'CL-002', name: 'Hartley Developments', secondary: 'office@hartley.example.com', category: 'Business', status: 'Active', owner: 'James Chen', date: '09 Dec 2026' },
  { id: 'CL-003', name: 'William Parker', secondary: 'william.parker@example.com', category: 'Individual', status: 'New enquiry', owner: 'Sarah Mitchell', date: '11 Dec 2026' },
  { id: 'CL-004', name: 'Emma Thompson', secondary: 'emma.thompson@example.com', category: 'Individual', status: 'Active', owner: 'Alex Morgan', date: '08 Dec 2026' },
  { id: 'CL-005', name: 'Northside Collective', secondary: 'hello@northside.example.com', category: 'Business', status: 'Active', owner: 'James Chen', date: '07 Dec 2026' },
  { id: 'CL-006', name: 'Daniel Wilson', secondary: 'daniel.wilson@example.com', category: 'Individual', status: 'Inactive', owner: 'Alex Morgan', date: '01 Dec 2026' },
];
export const matters: DirectoryRow[] = [
  { id: 'MAT-2026-042', name: 'Bennett — property settlement', secondary: 'Olivia Bennett', category: 'Family law', status: 'In progress', owner: 'Sarah Mitchell', date: '14 Dec 2026' },
  { id: 'MAT-2026-041', name: 'Hartley — commercial lease', secondary: 'Hartley Developments', category: 'Commercial', status: 'Awaiting client', owner: 'James Chen', date: '15 Dec 2026' },
  { id: 'MAT-2026-040', name: 'Parker — estate planning', secondary: 'William Parker', category: 'Wills & estates', status: 'New', owner: 'Sarah Mitchell', date: '16 Dec 2026' },
  { id: 'MAT-2026-039', name: 'Thompson — conveyancing', secondary: 'Emma Thompson', category: 'Property', status: 'In progress', owner: 'Alex Morgan', date: '18 Dec 2026' },
  { id: 'MAT-2026-038', name: 'Northside — business agreement', secondary: 'Northside Collective', category: 'Commercial', status: 'In review', owner: 'James Chen', date: '21 Dec 2026' },
  { id: 'MAT-2026-037', name: 'Wilson — probate application', secondary: 'Daniel Wilson', category: 'Wills & estates', status: 'Closed', owner: 'Alex Morgan', date: '02 Dec 2026' },
];
export const invoices: DirectoryRow[] = [
  { id: 'INV-2026-128', name: 'Olivia Bennett', secondary: 'Property settlement · MAT-2026-042', category: 'Legal services', status: 'Overdue', owner: 'Sarah Mitchell', date: '04 Dec 2026', amount: '$4,250.00' },
  { id: 'INV-2026-127', name: 'Hartley Developments', secondary: 'Commercial lease · MAT-2026-041', category: 'Legal services', status: 'Outstanding', owner: 'James Chen', date: '15 Dec 2026', amount: '$6,800.00' },
  { id: 'INV-2026-126', name: 'Emma Thompson', secondary: 'Conveyancing · MAT-2026-039', category: 'Legal services', status: 'Outstanding', owner: 'Alex Morgan', date: '18 Dec 2026', amount: '$2,400.00' },
  { id: 'INV-2026-125', name: 'Northside Collective', secondary: 'Business agreement · MAT-2026-038', category: 'Legal services', status: 'Paid', owner: 'James Chen', date: '08 Dec 2026', amount: '$3,600.00' },
];
export const documents: DirectoryRow[] = [
  { id: 'DOC-018', name: 'Property settlement — draft.pdf', secondary: 'Olivia Bennett · MAT-2026-042', category: 'Drafts', status: 'In review', owner: 'Sarah Mitchell', date: '10 Dec 2026' },
  { id: 'DOC-017', name: 'Commercial lease agreement.pdf', secondary: 'Hartley Developments · MAT-2026-041', category: 'Agreements', status: 'Awaiting signature', owner: 'James Chen', date: '09 Dec 2026' },
  { id: 'DOC-016', name: 'Client identification.pdf', secondary: 'Emma Thompson · MAT-2026-039', category: 'Identification', status: 'Received', owner: 'Alex Morgan', date: '08 Dec 2026' },
  { id: 'DOC-015', name: 'Estate planning questionnaire.pdf', secondary: 'William Parker · MAT-2026-040', category: 'Client requests', status: 'Requested', owner: 'Sarah Mitchell', date: '11 Dec 2026' },
];
export type MatterProfile = {
  summary: string;
  opened: string;
  nextStep: string;
  keyDates: { date: string; label: string; kind: string }[];
  activity: { date: string; title: string; detail: string; actor: string }[];
};
export const matterProfiles: Record<string, MatterProfile> = {
  'MAT-2026-042': {
    summary: 'Reviewing the proposed property settlement and supporting financial documents before the next client conference.',
    opened: '01 Dec 2026', nextStep: 'Confirm the final settlement position with Olivia after the draft review.',
    keyDates: [{ date: '11 Dec 2026', label: 'Property settlement review', kind: 'Appointment' }, { date: '14 Dec 2026', label: 'Settlement response due', kind: 'Key deadline' }],
    activity: [{ date: '10 Dec 2026 · 16:42', title: 'Draft moved to internal review', detail: 'Property settlement — draft.pdf is ready for solicitor review.', actor: 'Sarah Mitchell' }, { date: '10 Dec 2026 · 09:18', title: 'Client correspondence received', detail: 'Olivia supplied updated documents for review.', actor: 'Olivia Bennett' }, { date: '08 Dec 2026 · 14:05', title: 'Supporting documents received', detail: 'Identification and financial documents added to the matter.', actor: 'Sarah Mitchell' }],
  },
  'MAT-2026-041': {
    summary: 'Negotiating proposed amendments to a commercial lease and confirming the client’s preferred position.',
    opened: '28 Nov 2026', nextStep: 'Discuss the proposed amendments with Hartley Developments.',
    keyDates: [{ date: '11 Dec 2026', label: 'Commercial lease discussion', kind: 'Appointment' }, { date: '15 Dec 2026', label: 'Client instructions due', kind: 'Follow-up' }],
    activity: [{ date: '11 Dec 2026 · 08:52', title: 'Client requested a discussion', detail: 'Hartley Developments asked to discuss the proposed lease amendments.', actor: 'Hartley Developments' }, { date: '09 Dec 2026 · 15:20', title: 'Lease agreement prepared', detail: 'Commercial lease agreement.pdf is awaiting signature.', actor: 'James Chen' }],
  },
  'MAT-2026-040': {
    summary: 'Initial estate planning enquiry covering the client’s objectives, family circumstances and required documents.',
    opened: '11 Dec 2026', nextStep: 'Complete the initial consultation and confirm the scope of work.',
    keyDates: [{ date: '11 Dec 2026', label: 'Initial consultation', kind: 'Appointment' }, { date: '16 Dec 2026', label: 'Estate questionnaire due', kind: 'Client request' }],
    activity: [{ date: '11 Dec 2026 · 08:30', title: 'Questionnaire requested', detail: 'Estate planning questionnaire.pdf added as a client request.', actor: 'Sarah Mitchell' }, { date: '11 Dec 2026 · 08:15', title: 'Matter opened', detail: 'New estate planning matter assigned to Sarah Mitchell.', actor: 'Sarah Mitchell' }],
  },
  'MAT-2026-039': {
    summary: 'Managing conveyancing checks, client identification and preparation for the upcoming settlement.',
    opened: '24 Nov 2026', nextStep: 'Complete the remaining settlement checks with the client.',
    keyDates: [{ date: '18 Dec 2026', label: 'Settlement', kind: 'Key deadline' }],
    activity: [{ date: '10 Dec 2026 · 11:10', title: 'Conveyancing update sent', detail: 'Emma was updated on the remaining settlement requirements.', actor: 'Alex Morgan' }, { date: '08 Dec 2026 · 13:45', title: 'Identification received', detail: 'Client identification.pdf added to the matter.', actor: 'Alex Morgan' }],
  },
  'MAT-2026-038': {
    summary: 'Reviewing a proposed business agreement and consolidating commercial terms for client consideration.',
    opened: '20 Nov 2026', nextStep: 'Finish the agreement review and provide a consolidated summary.',
    keyDates: [{ date: '21 Dec 2026', label: 'Review summary due', kind: 'Milestone' }],
    activity: [{ date: '08 Dec 2026 · 15:30', title: 'Invoice paid', detail: 'INV-2026-125 was marked as paid in the sample ledger.', actor: 'James Chen' }, { date: '07 Dec 2026 · 10:00', title: 'Agreement review commenced', detail: 'Commercial terms are being reviewed against the client’s instructions.', actor: 'James Chen' }],
  },
  'MAT-2026-037': {
    summary: 'Completed probate application with the final matter documents retained for review.',
    opened: '03 Nov 2026', nextStep: 'No further action is recorded for this closed sample matter.',
    keyDates: [{ date: '02 Dec 2026', label: 'Matter closed', kind: 'Completed' }],
    activity: [{ date: '02 Dec 2026 · 16:00', title: 'Matter closed', detail: 'The sample probate application was marked complete.', actor: 'Alex Morgan' }],
  },
};
export const appointments = [
  { time: '09:00', end: '09:45', name: 'Initial consultation', client: 'William Parker', type: 'Wills & estates', staff: 'Sarah Mitchell', mode: 'In person' },
  { time: '10:30', end: '11:15', name: 'Property settlement review', client: 'Olivia Bennett', type: 'Family law', staff: 'Sarah Mitchell', mode: 'Video call' },
  { time: '14:00', end: '15:00', name: 'Commercial lease discussion', client: 'Hartley Developments', type: 'Commercial', staff: 'James Chen', mode: 'In person' },
];
export const correspondence = [
  { name: 'Olivia Bennett', initials: 'OB', subject: 'Re: Property settlement documents', excerpt: 'Thank you, Sarah. I have attached the updated documents for your review.', time: '18 min ago', matter: 'MAT-2026-042', unread: true },
  { name: 'Hartley Developments', initials: 'HD', subject: 'Commercial lease — next steps', excerpt: 'Could we arrange a time to discuss the proposed lease amendments?', time: '42 min ago', matter: 'MAT-2026-041', unread: true },
  { name: 'Emma Thompson', initials: 'ET', subject: 'Conveyancing update', excerpt: 'Thanks for the update. Please let me know if anything further is required.', time: '1 hour ago', matter: 'MAT-2026-039', unread: false },
];
export function pageHead(title: string, description: string) {
  return { meta: [{ title: `${title} | LegalOS` }, { name: 'description', content: description }, { property: 'og:title', content: `${title} | LegalOS` }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] };
}
export function filterRows(rows: DirectoryRow[], search: string, status: string) {
  const query = search.trim().toLowerCase();
  return rows.filter(row => (status === 'All statuses' || row.status === status) && [row.name, row.secondary, row.id, row.owner, row.category].some(value => value.toLowerCase().includes(query)));
}

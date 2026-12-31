import { matchesDue, outstandingByCurrency } from "./invoice-followup";
import { invoiceState, totalsReady } from '@/lib/legalos/invoice-state';
import {EstimateInbox} from "./cost-revisions";
import { TimeBilling, TimeSources } from "./time-billing";
import { Receivables } from './receivables';
import { useScheduleDay } from './use-schedule-day';
import { Reconciliation } from './reconciliation';
import { decimalAmount, formatBillingAmount, parseCents, parseQuantity, invoicePreview } from '@/lib/legalos/billing-decimal';
import { ReceiptButton } from './payment-receipt';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useQueries, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertCircle, ArrowDownLeft, CalendarClock, CheckCircle2, Clock3, CreditCard, Download, FileText, Search, Wallet, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { buildInvoicePdf } from '@/lib/legalos/invoice-pdf';
import { getFirmRecords } from '@/lib/legalos/firm.functions';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useFirm } from '@/components/legalos/firm-context';
import { Modal, PageHeading, Status } from '@/components/legalos/primitives';
import { buildCrmCsv } from '@/lib/legalos/crm-utils';
import { addMatterTimeEntry } from '@/lib/legalos/crm.functions';
import { groupPaymentsByInvoiceCurrency } from '@/lib/legalos/billing-utils';
import { createFirmInvoice, getFirmBillingDefaults, getFirmBillingSummary, getFirmInvoiceItems, issueFirmInvoice, getInvoicePaymentHistory, getInvoicePaymentTotals, getFirmTimeEntries, recordInvoicePayment } from '@/lib/legalos/billing.functions';

type Invoice = { id: string; number: string; matter_id: string | null; client_id?: string | null; amount_cents: number; currency: string; status: string; due_on: string | null; issued_on?: string; issued_at?: string | null; tax_label?: string; subtotal_cents?: number; tax_cents?: number; tax_rate?: number; notes?: string | null; created_at: string };
type Payment = { id: string; invoice_id: string; amount_cents: number; method: string | null; paid_on: string; created_at: string };
type Matter = { id: string; client_id: string | null; title: string; reference: string | null };
type Client = { id: string; name: string; email?: string | null; phone?: string | null };
type FirmTimeEntry = { id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string; matter_title: string; matter_reference: string | null; client_name: string | null; user_name: string };
const PAGE_SIZE = 100;

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csv = buildCrmCsv(headers, rows);
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function money(cents: number, currency = 'AUD') {
  return formatBillingAmount(cents, currency);
}
function paymentMethodLabel(value: string | null) {
  const labels: Record<string, string> = { bank_transfer: 'Bank transfer', cash: 'Cash', card_external: 'Card (processed externally)', cheque: 'Cheque', other: 'Other' };
  return value ? labels[value] ?? value.replaceAll('_', ' ') : 'Not specified';
}
function dateLabel(value: string | null) {
  if (!value) return 'No due date';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function BillingWorkspace() {
  const { firm, role, userId } = useFirm();
  const get = useServerFn(getFirmRecords);
  const recordPayment = useServerFn(recordInvoicePayment);
  const getPaymentTotals = useServerFn(getInvoicePaymentTotals);
  const getTimeEntries = useServerFn(getFirmTimeEntries);
  const recordTimeEntry = useServerFn(addMatterTimeEntry);
  const getPaymentHistory = useServerFn(getInvoicePaymentHistory);
  const getInvoiceItems = useServerFn(getFirmInvoiceItems);
  const getBillingSummary = useServerFn(getFirmBillingSummary);
  const createInvoice = useServerFn(createFirmInvoice);
  const getBillingDefaults = useServerFn(getFirmBillingDefaults);
  const issueInvoice = useServerFn(issueFirmInvoice);
  const queryClient = useQueryClient();
  const firmId = firm?.id ?? '';
  const permitted = role === 'owner' || role === 'solicitor';
  const today = useScheduleDay();
  const [search, setSearch] = useState('');
  const [dueWindow,setDueWindow]=useState('all');
  const [invoiceSort,setInvoiceSort]=useState('priority');
  const [currencyFilter,setCurrencyFilter]=useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [view, setView] = useState<'invoices' | 'payments' | 'time'>('invoices');
  const [timeSearch, setTimeSearch] = useState('');
  const [timeBillableFilter, setTimeBillableFilter] = useState<'all' | 'billable' | 'non_billable'>('all');
  const [timeEntryCreateOpen, setTimeEntryCreateOpen] = useState(false);
  const [timeMatterId, setTimeMatterId] = useState('');
  const [timeDescription, setTimeDescription] = useState('');
  const [timeDuration, setTimeDuration] = useState('30');
  const [timeWorkDate, setTimeWorkDate] = useState(today);
  const [timeBillable, setTimeBillable] = useState(true);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [invoiceCreateOpen, setInvoiceCreateOpen] = useState(false);
  const [issueConfirmOpen, setIssueConfirmOpen] = useState(false);
  const [invoiceMatterId, setInvoiceMatterId] = useState('');
  const [invoiceClientId, setInvoiceClientId] = useState('');
  const [invoiceIssuedOn, setInvoiceIssuedOn] = useState('');
  const [invoiceDueOn, setInvoiceDueOn] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [invoiceItems, setInvoiceItems] = useState([{ description: 'Professional services', quantity: '1', unitPrice: '' }]);
  const paymentRequestKeys = useRef(new Map<string, string>());
  const invoiceCreationKey = useRef('');

  const billingDefaultsQuery = useQuery({
    queryKey: ['firm', firmId, 'billing-defaults'],
    queryFn: () => getBillingDefaults({ data: { firmId } }),
    enabled: !!firmId && permitted,
    staleTime: 60_000,
  });
  const billingSummaryQuery = useQuery({
    queryKey: ['firm', firmId, 'billing-summary', today],
    queryFn: () => getBillingSummary({ data: { firmId } }),
    enabled: !!firmId && permitted,
  });
  const invoicesQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'invoices'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'invoices', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && permitted,
  });
  const paymentsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'payments'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'payments', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && permitted,
  });
  const mattersQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'billing-matters'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'matters', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && permitted,
  });
  const clientsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'billing-clients'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'clients', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && permitted,
  });

  const timeEntriesQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'time-register'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getTimeEntries({ data: { firmId, offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: lastPage => lastPage.records.length === PAGE_SIZE ? lastPage.offset + lastPage.records.length : undefined,
    enabled: !!firmId && permitted && view === 'time',
  });

  const invoices = useMemo(() => (invoicesQuery.data?.pages.flatMap(page => page) ?? []) as Invoice[], [invoicesQuery.data]);
  const invoiceById = useMemo(() => new Map(invoices.map(invoice => [invoice.id, invoice])), [invoices]);
  const payments = useMemo(() => (paymentsQuery.data?.pages.flatMap(page => page) ?? []) as Payment[], [paymentsQuery.data]);
  // Keep each aggregate request within one invoice page. Appending a page
  // must not request a growing list of every previously loaded invoice.
  const totalsPages = useQueries({
    queries: (invoicesQuery.data?.pages ?? []).filter(page => page.length).map(page => {
      const invoiceIds = page.map(invoice => invoice.id);
      return {
        queryKey: ['firm', firmId, 'invoice-payment-totals', invoiceIds],
        queryFn: () => getPaymentTotals({ data: { firmId, invoiceIds } }),
        enabled: !!firmId && permitted,
      };
    }),
  });
  const totalsError = totalsPages.find(page => page.error)?.error;
  const balancesReady = invoicesQuery.isSuccess && !invoicesQuery.isFetching && totalsReady(totalsPages);
  const matters = useMemo(() => (mattersQuery.data?.pages.flatMap(page => page) ?? []) as Matter[], [mattersQuery.data]);
  const clients = useMemo(() => (clientsQuery.data?.pages.flatMap(page => page) ?? []) as Client[], [clientsQuery.data]);
  const timeEntries = (timeEntriesQuery.data?.pages.flatMap(page => page.records) ?? []) as FirmTimeEntry[];
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const clientById = useMemo(() => new Map(clients.map(client => [client.id, client])), [clients]);
  const paidByInvoice = new Map(totalsPages.flatMap(page =>
    (page.data ?? []).map(row => [row.invoice_id, Number(row.paid_cents)] as const)));
  const getPaid = (invoice: Invoice) => invoice.status === 'paid' ? invoice.amount_cents : Math.min(invoice.amount_cents, paidByInvoice.get(invoice.id) ?? 0);
  const getBalance = (invoice: Invoice) => invoice.status === 'paid' ? 0 : Math.max(0, invoice.amount_cents - getPaid(invoice));
  const visibleTimeEntries = timeEntries.filter(entry => {
    const text = [entry.description, entry.matter_title, entry.matter_reference ?? '', entry.client_name ?? '', entry.user_name, entry.work_date].join(' ').toLowerCase();
    return text.includes(timeSearch.trim().toLowerCase())
      && (timeBillableFilter === 'all' || (timeBillableFilter === 'billable' ? entry.billable : !entry.billable));
  });
  const totalRecordedMinutes = timeEntries.reduce((sum, entry) => sum + entry.duration_minutes, 0);
  const totalBillableMinutes = timeEntries.filter(entry => entry.billable).reduce((sum, entry) => sum + entry.duration_minutes, 0);
  const totalNonBillableMinutes = totalRecordedMinutes - totalBillableMinutes;
  const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const getClientName = (invoice: Invoice) => {
    const matter = invoice.matter_id ? matterById.get(invoice.matter_id) : null;
    const clientId = invoice.client_id ?? matter?.client_id;
    return clientId ? clientById.get(clientId)?.name ?? 'Client not loaded' : matter ? 'Matter has no linked client' : 'No client linked';
  };
  const getMatterName = (invoice: Invoice) => {
    const matter = invoice.matter_id ? matterById.get(invoice.matter_id) : null;
    return matter ? `${matter.reference ? matter.reference + ' · ' : ''}${matter.title}` : invoice.matter_id ? 'Matter not loaded' : 'General invoice';
  };
  const states = new Map(invoices.map(invoice => [invoice.id, invoiceState(invoice, getPaid(invoice), today)]));
  const stateFor = (invoice: Invoice) => states.get(invoice.id) ?? invoiceState(invoice, getPaid(invoice), today);
  const invoiceStatus = (invoice: Invoice) => stateFor(invoice).label;

  const visibleInvoices = invoices.filter(invoice => {
    const text = [invoice.number, getClientName(invoice), getMatterName(invoice), invoiceStatus(invoice)].join(' ').toLowerCase();
    return text.includes(search.trim().toLowerCase()) && stateFor(invoice).matches(statusFilter)
      && (!currencyFilter || invoice.currency===currencyFilter)
      && matchesDue(invoice,getBalance(invoice),today,dueWindow);
  }).sort((a, b) => {
    if(invoiceSort==='balance'){
      const order=a.currency.localeCompare(b.currency)||getBalance(b)-getBalance(a);
      if(order)return order;
    }
    if(invoiceSort==='due')return (a.due_on??'9999-12-31').localeCompare(b.due_on??'9999-12-31');
    const aOverdue = stateFor(a).overdue ? 0 : 1;
    const bOverdue = stateFor(b).overdue ? 0 : 1;
    return aOverdue - bOverdue || (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31');
  });
  const filteredBalances=outstandingByCurrency(visibleInvoices,getBalance);
  const currencies=[...new Set(invoices.map(invoice=>invoice.currency))].sort();
  const outstanding = invoices.filter(invoice => !['draft', 'void'].includes(invoice.status) && getBalance(invoice) > 0);
  const overdue = outstanding.filter(invoice => invoice.due_on && invoice.due_on < today);
  const collectedByCurrency = useMemo(() => groupPaymentsByInvoiceCurrency(payments, invoices), [payments, invoices]);
  const collectedValue = collectedByCurrency.totals.length
    ? collectedByCurrency.totals.map(row => money(row.amountCents, row.currency)).join(' · ')
    : payments.length ? 'Currency unavailable' : money(0, billingDefaultsQuery.data?.currency ?? 'AUD');
  const currencySummaries = billingSummaryQuery.data?.currencies ?? [];
  const currencyAware = billingSummaryQuery.data?.currencyAware ?? true;
  const formatCurrencyTotals = (field: 'outstandingCents' | 'overdueCents') => {
    const amounts = currencySummaries
      .filter(row => row[field] > 0)
      .map(row => money(row[field], row.currency));
    return amounts.length ? amounts.join(' · ') : money(0, billingDefaultsQuery.data?.currency ?? 'AUD');
  };
  const outstandingValue = currencyAware ? formatCurrencyTotals('outstandingCents') : 'Update database';
  const overdueValue = currencyAware ? formatCurrencyTotals('overdueCents') : 'Update database';
  const outstandingCount = currencyAware
    ? currencySummaries.reduce((sum, row) => sum + row.outstandingInvoices, 0)
    : billingSummaryQuery.data?.legacyCounts?.outstandingInvoices ?? outstanding.length;
  const overdueCount = currencyAware
    ? currencySummaries.reduce((sum, row) => sum + row.overdueInvoices, 0)
    : billingSummaryQuery.data?.legacyCounts?.overdueInvoices ?? overdue.length;
  const recentPayments = [...payments].sort((a, b) => new Date(b.paid_on).getTime() - new Date(a.paid_on).getTime());
  const visiblePayments = recentPayments.filter(payment => {
    const invoice = invoiceById.get(payment.invoice_id);
    return [payment.id, payment.paid_on, invoice?.number ?? '', invoice ? getClientName(invoice) : '', paymentMethodLabel(payment.method)].join(' ').toLowerCase().includes(search.trim().toLowerCase());
  });
  const selectedPaymentsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'invoice-payment-history', selected?.id ?? ''],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getPaymentHistory({ data: { firmId, invoiceId: selected!.id, offset: pageParam }, signal }),
    getNextPageParam: last => last.nextOffset,
    enabled: !!firmId && permitted && !!selected,
  });

  const historyPages = selectedPaymentsQuery.data?.pages ?? [];
  const historyRows = Array.from(new Map(historyPages.flatMap(page => page.records.map(row => [row.id, row] as const))).values());
  const historyTotal = historyPages.at(-1)?.total ?? 0;

  const createInvoiceMutation = useMutation({
    mutationFn: (input: { matterId: string | null; clientId: string | null; issuedOn: string; dueOn: string | null; notes: string; items: Array<{ description: string; quantity: number; unitPriceCents: number }>; idempotencyKey: string }) => createInvoice({ data: { firmId, ...input } }),
    onSuccess: async () => {
      setInvoiceCreateOpen(false);
      invoiceCreationKey.current = '';
      setInvoiceIssuedOn('');
      setInvoiceMatterId(''); setInvoiceClientId(''); setInvoiceDueOn(''); setInvoiceNotes('');
      setInvoiceItems([{ description: 'Professional services', quantity: '1', unitPrice: '' }]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'fees'] }),
      ]);
    },
  });
  const submitInvoice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedItems = invoiceItems.map(item => ({
      description: item.description.trim(),
      quantity: parseQuantity(item.quantity),
      unitPriceCents: parseCents(item.unitPrice),
    }));
    if (!preview || parsedItems.some(item => !item.description)) {
      toast.error('Check the descriptions, quantities (up to three decimals), prices (up to two decimals) and invoice total.');
      return;
    }
    createInvoiceMutation.mutate({
      matterId: invoiceMatterId || null, clientId: invoiceClientId || null,
      issuedOn: invoiceIssuedOn, dueOn: invoiceDueOn || null, notes: invoiceNotes, items: parsedItems,
      idempotencyKey: invoiceCreationKey.current || (invoiceCreationKey.current = crypto.randomUUID()),
    });
  };
  const preview = invoicePreview(invoiceItems, billingDefaultsQuery.data?.taxRate ?? 0);

  const selectedInvoiceItemsQuery = useQuery({
    queryKey: ['firm', firmId, 'invoice-items', selected?.id ?? ''],
    queryFn: () => getInvoiceItems({ data: { firmId, invoiceId: selected!.id } }),
    enabled: !!firmId && permitted && !!selected,
  });


  const issueInvoiceMutation = useMutation({
    mutationFn: () => issueInvoice({ data: { firmId, invoiceId: selected!.id } }),
    onSuccess: async () => {
      setSelected(current => current ? { ...current, status: 'sent', issued_at: new Date().toISOString() } : current);
      setIssueConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'fees'] }),
      ]);
      toast.success('Invoice marked as issued. It has not been emailed to the client.');
    },
  });

  const downloadInvoicePdf = async () => {
    if (!selected || !firm) return;
    try {
      const matter = selected.matter_id ? matterById.get(selected.matter_id) : null;
      const clientId = selected.client_id ?? matter?.client_id;
      const client = clientId ? clientById.get(clientId) : null;
      const pdf = await buildInvoicePdf({
        firm: { name: firm.name, email: firm.contact_email, phone: firm.phone, address: firm.address },
        client: client ? { name: client.name, email: client.email ?? null, phone: client.phone ?? null } : null,
        ...(matter ? { matterLabel: (matter.reference ? matter.reference + ' · ' : '') + matter.title } : {}),
        invoice: {
          number: selected.number,
          currency: selected.currency,
          status: selected.status,
          issuedOn: selected.issued_on ?? selected.created_at,
          dueOn: selected.due_on,
          subtotalCents: selected.subtotal_cents ?? selected.amount_cents,
          taxCents: selected.tax_cents ?? 0,
          taxRate: Number(selected.tax_rate ?? 0),
          taxLabel: selected.tax_label ?? 'Tax',
          totalCents: selected.amount_cents,
          notes: selected.notes ?? null,
        },
        items: (selectedInvoiceItemsQuery.data ?? []).map(item => ({
          description: item.description,
          quantity: Number(item.quantity),
          unitPriceCents: Number(item.unit_price_cents),
          lineTotalCents: Number(item.line_total_cents),
        })),
      });
      const pdfBuffer = new ArrayBuffer(pdf.byteLength);
      new Uint8Array(pdfBuffer).set(pdf);
      const url = URL.createObjectURL(new Blob([pdfBuffer], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'invoice-' + selected.number.replace(/[^A-Za-z0-9_-]/g, '-') + '.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The invoice PDF could not be generated.');
    }
  };

  const paymentMutation = useMutation({
    mutationFn: (input: { invoiceId: string; amountCents: number; method: string; paidOn: string; idempotencyKey: string }) => recordPayment({ data: { firmId, ...input } }),
    onSuccess: async (_result, variables) => {
      setPaymentAmount('');
      paymentRequestKeys.current.delete(variables.invoiceId);
      setPaymentNotice('Payment recorded.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'payments'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoice-payment-totals'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoice-payment-history'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'fees'] }),
      ]);
    },
  });

  const recordTimeMutation = useMutation({
    mutationFn: () => {
      const minutes = Number(timeDuration);
      if (!timeMatterId) throw new Error('Choose the matter for this time entry.');
      if (!timeDescription.trim()) throw new Error('Enter a description of the work performed.');
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('Time must be between 1 minute and 24 hours.');
      if (!timeWorkDate || timeWorkDate > today) throw new Error('Choose a valid work date that is not in the future.');
      return recordTimeEntry({ data: {
        firmId, matterId: timeMatterId, description: timeDescription.trim(),
        durationMinutes: minutes, workDate: timeWorkDate, billable: timeBillable,
      } });
    },
    onSuccess: async () => {
      setTimeEntryCreateOpen(false);
      setTimeDescription('');
      setTimeDuration('30');
      setTimeWorkDate(today);
      setTimeBillable(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'time-register'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
      ]);
      toast.success('Matter time entry recorded.');
    },
    onError: error => toast.error(error.message),
  });
  const exportTimeEntries = () => {
    exportCsv('legalos-time-entries.csv',
      ['Work date', 'Client', 'Matter', 'Description', 'Recorded by', 'Duration minutes', 'Billable'],
      visibleTimeEntries.map(entry => [entry.work_date, entry.client_name ?? '', entry.matter_title, entry.description, entry.user_name, entry.duration_minutes, entry.billable ? 'Yes' : 'No']),
    );
  };

  const openTimeEntryCreate = () => {
    setTimeMatterId(matters[0]?.id ?? '');
    setTimeDescription('');
    setTimeDuration('30');
    setTimeWorkDate(today);
    setTimeBillable(true);
    setTimeEntryCreateOpen(true);
  };

  const openInvoice = (invoice: Invoice) => {
    setPaymentDate(today);
    setSelected(invoice);
  };
  const submitPayment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !balancesReady) return;
    const cents = parseCents(paymentAmount);
    if (!(cents > 0)) {
      setPaymentNotice('Enter a valid payment amount to the nearest cent.');
      return;
    }
    if (cents > getBalance(selected)) {
      setPaymentNotice('The payment cannot exceed the current outstanding balance.');
      return;
    }
    // Reuse the same key after an uncertain network failure so retrying cannot
    // create a second ledger entry for the same submission.
    const idempotencyKey = paymentRequestKeys.current.get(selected.id) ?? crypto.randomUUID();
    paymentRequestKeys.current.set(selected.id, idempotencyKey);
    paymentMutation.mutate({ invoiceId: selected.id, amountCents: cents, method: paymentMethod, paidOn: paymentDate, idempotencyKey });
  };

  if (!firm) return <FirmOnboarding/>;

  return <>
    <PageHeading eyebrow="FIRM FINANCES" title="Billing">
      {permitted && view === 'invoices' && <Button size="sm" onClick={() => { if (!invoiceIssuedOn) setInvoiceIssuedOn(today); setInvoiceNotes(billingDefaultsQuery.data?.paymentInstructions ?? ''); setInvoiceCreateOpen(true); }}><Plus size={14}/>Create invoice</Button>}
      {permitted && view === 'time' && <Button size="sm" onClick={openTimeEntryCreate} disabled={!matters.length}><Plus size={14}/>Record time</Button>}
      <Button size="sm" variant="outline" disabled={!permitted || (view === 'invoices' ? !balancesReady || !visibleInvoices.length : view === 'payments' ? !visiblePayments.length : !visibleTimeEntries.length)} onClick={() => view === 'invoices'
        ? exportCsv('legalos-invoices.csv', ['Invoice', 'Client', 'Matter', 'Due date', 'Status', 'Total', 'Balance', 'Currency'], visibleInvoices.map(invoice => [invoice.number, getClientName(invoice), getMatterName(invoice), invoice.due_on ?? '', invoiceStatus(invoice), decimalAmount(invoice.amount_cents), decimalAmount(getBalance(invoice)), invoice.currency]))
        : view === 'payments'
          ? exportCsv('legalos-payments.csv', ['Payment reference', 'Invoice', 'Client', 'Paid on', 'Method', 'Amount', 'Currency'], visiblePayments.map(payment => { const invoice = invoiceById.get(payment.invoice_id); return [payment.id, invoice?.number ?? '', invoice ? getClientName(invoice) : 'Invoice not loaded', payment.paid_on, payment.method ?? '', decimalAmount(Number(payment.amount_cents)), invoice?.currency ?? 'Unknown']; }))
          : exportTimeEntries()}>
        <Download size={14}/>Export visible CSV
      </Button>
    </PageHeading>
    {!permitted ? <div className="notice-band">Billing information is restricted to firm owners and solicitors.</div> : <>
          <div className="billing-tabs" role="tablist" aria-label="Billing records">
            <button type="button" role="tab" aria-selected={view === 'invoices'} className={view === 'invoices' ? 'active' : ''} onClick={() => setView('invoices')}>Invoices <span>{invoices.length}</span></button>
            <button type="button" role="tab" aria-selected={view === 'payments'} className={view === 'payments' ? 'active' : ''} onClick={() => setView('payments')}>Payments <span>{payments.length}</span></button>
            <button type="button" role="tab" aria-selected={view === 'time'} className={view === 'time' ? 'active' : ''} onClick={() => setView('time')}>Time <span>{timeEntries.length}</span></button>
          </div>
      {view !== 'time' && <>
      <div className="billing-metrics">
        <article className="billing-metric"><span><Wallet size={15}/> Outstanding balance</span><strong>{billingSummaryQuery.isPending ? '—' : billingSummaryQuery.isError ? 'Unavailable' : outstandingValue}</strong><small>{billingSummaryQuery.isPending ? 'Calculating firm-wide total…' : billingSummaryQuery.isError ? 'Firm-wide summary could not be loaded' : `${outstandingCount} unpaid invoice${outstandingCount === 1 ? '' : 's'}`}</small></article>
        <article className="billing-metric billing-metric-alert"><span><AlertCircle size={15}/> Overdue</span><strong>{billingSummaryQuery.isPending ? '—' : billingSummaryQuery.isError ? 'Unavailable' : overdueValue}</strong><small>{billingSummaryQuery.isPending ? 'Calculating firm-wide total…' : billingSummaryQuery.isError ? 'Firm-wide summary could not be loaded' : `${overdueCount} overdue invoice${overdueCount === 1 ? '' : 's'}`}</small></article>
        <article className="billing-metric"><span><ArrowDownLeft size={15}/> Payments loaded</span><strong>{collectedValue}</strong><small>{payments.length} payment record{payments.length === 1 ? '' : 's'} loaded{paymentsQuery.hasNextPage ? ' · more available' : ''}{collectedByCurrency.unknownCurrencyPayments ? ` · ${collectedByCurrency.unknownCurrencyPayments} excluded: invoice currency not loaded` : ''}</small></article>
        <article className="billing-metric"><span><FileText size={15}/> Invoices</span><strong>{invoices.length}</strong><small>{invoicesQuery.hasNextPage ? 'More invoices available' : 'Loaded firm invoices'}</small></article>
      </div>
      <p className="sample-note">{currencyAware ? 'Outstanding and overdue balances are separated by invoice currency. No foreign-exchange conversion is applied.' : 'Currency-separated balances require the latest database migration. The legacy combined amount is hidden to avoid mixing currencies.'}</p>
      </>}
      {view === "invoices" && <EstimateInbox key={[firmId,userId].join("-")} firmId={firmId}/>}
      {view === 'invoices' && <Receivables key={[firmId,userId,role,today].join('-')} firmId={firmId} userId={userId} today={today} exportCsv={exportCsv}/>}
      <div className="billing-workspace">
        <div className="billing-toolbar">
          <div className="billing-filters"><label className="billing-search"><Search size={14}/><input aria-label={view === 'time' ? 'Search time entries' : 'Search billing records'} placeholder={view === 'invoices' ? 'Search invoices, clients or matters…' : view === 'payments' ? 'Search reference, date, invoice or method…' : 'Search work, matters or staff…'} value={view === 'time' ? timeSearch : search} onChange={event => view === 'time' ? setTimeSearch(event.target.value) : setSearch(event.target.value)}/></label>{view === 'invoices' && <select aria-label="Filter invoice status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="awaiting_payment">Awaiting payment</option><option value="partially_paid">Partially paid</option><option value="overdue">Overdue</option><option value="paid">Paid</option><option value="void">Void</option></select>}
          {view==='invoices' && <>
            <select aria-label="Filter outstanding by due date" value={dueWindow} onChange={e=>setDueWindow(e.target.value)}>
              <option value="all">All due dates</option><option value="today">Due today</option><option value="week">Due next 7 days</option>
              <option value="late">30+ days overdue</option><option value="missing">No due date</option>
            </select>
            {(currencies.length>1||currencyFilter)&&<select aria-label="Invoice currency" value={currencyFilter} onChange={e=>setCurrencyFilter(e.target.value)}>
              <option value="">All currencies</option>{currencies.map(c=><option key={c}>{c}</option>)}
            </select>}
            <select aria-label="Sort invoices" value={invoiceSort} onChange={e=>setInvoiceSort(e.target.value)}>
              <option value="priority">Overdue first</option><option value="due">Earliest due</option><option value="balance">Highest balance by currency</option>
            </select>
            {(search||statusFilter!=='all'||dueWindow!=='all'||currencyFilter||invoiceSort!=='priority')&&
              <Button variant="ghost" size="sm" onClick={()=>{setSearch('');setStatusFilter('all');setDueWindow('all');setCurrencyFilter('');setInvoiceSort('priority')}}>Reset filters</Button>}
          </>}
          {view === 'time' && <select aria-label="Filter time entry billing type" value={timeBillableFilter} onChange={event => setTimeBillableFilter(event.target.value as typeof timeBillableFilter)}><option value="all">All time</option><option value="billable">Billable only</option><option value="non_billable">Non-billable only</option></select>}</div>
        </div>
        {view === "time" && permitted && <TimeBilling key={[firmId,userId,today,billingDefaultsQuery.data?.currency,billingDefaultsQuery.data?.taxRate].join("-")} firmId={firmId} today={today} defaults={billingDefaultsQuery.isError?undefined:billingDefaultsQuery.data}/>}
        {view === "payments" && permitted && <Reconciliation key={firmId} firmId={firmId} exportCsv={exportCsv}/>}
        {view === 'invoices' ? invoicesQuery.isPending || totalsPages.some(page => page.isPending) ? <p className="billing-loading" role="status">Loading invoices and payment totals…</p> : invoicesQuery.error || totalsError ? <div className="notice-band" role="alert">{(invoicesQuery.error || totalsError)?.message}</div> : visibleInvoices.length ? <>
          <p className="my-2 text-sm" role="status">Outstanding in {visibleInvoices.length} matching loaded invoices · {filteredBalances.map(([currency,cents])=>money(cents,currency)).join(' · ')||'None'}</p>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Invoice</th><th>Client / matter</th><th>Due date</th><th>Status</th><th className="numeric">Total</th><th className="numeric">Balance</th></tr></thead><tbody>{visibleInvoices.map(invoice => <tr key={invoice.id} onClick={() => openInvoice(invoice)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openInvoice(invoice); } }}><td><strong>{invoice.number}</strong><small>Issued {dateLabel(invoice.issued_on ?? invoice.created_at)}</small></td><td><strong>{getClientName(invoice)}</strong><small>{getMatterName(invoice)}</small></td><td><span className="billing-due">{dateLabel(invoice.due_on)}</span></td><td><Status value={invoiceStatus(invoice)}/></td><td className="numeric mono">{money(invoice.amount_cents, invoice.currency)}</td><td className="numeric mono">{money(getBalance(invoice), invoice.currency)}</td></tr>)}</tbody></table></div>
          <div className="live-records-pagination"><span>Showing {visibleInvoices.length} of {invoices.length} loaded invoices{invoicesQuery.hasNextPage ? ' · more available' : ''}</span>{invoicesQuery.hasNextPage && <Button size="sm" variant="outline" disabled={invoicesQuery.isFetchingNextPage} onClick={() => invoicesQuery.fetchNextPage()}>{invoicesQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 invoices'}</Button>}</div>
        </> : <div className="empty-state"><FileText size={25}/><h2>{invoices.length ? 'No matching invoices' : 'No invoices yet'}</h2>{invoices.length > 0 && <Button size="sm" variant="outline" onClick={() => { setSearch(''); setStatusFilter('all'); }}>Clear filters</Button>}{invoicesQuery.hasNextPage && <Button variant="outline" disabled={invoicesQuery.isFetching} onClick={() => void invoicesQuery.fetchNextPage()}>Load older invoices</Button>}</div> : view === 'payments' ? (paymentsQuery.isPending ? <p className="billing-loading" role="status">Loading payments…</p> : paymentsQuery.error ? <div className="notice-band" role="alert">{paymentsQuery.error.message}</div> : visiblePayments.length ? <>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Payment</th><th>Invoice</th><th>Paid on</th><th>Method</th><th className="numeric">Amount</th><th>Receipt</th></tr></thead><tbody>{visiblePayments.map(payment => { const invoice = invoiceById.get(payment.invoice_id); return <tr key={payment.id} onClick={() => invoice && openInvoice(invoice)}><td><strong>Payment received</strong><small>{payment.id.slice(0, 8)}</small></td><td><strong>{invoice?.number ?? 'Invoice not loaded'}</strong><small>{invoice ? getClientName(invoice) : 'Associated invoice is outside the loaded set'}</small></td><td>{dateLabel(payment.paid_on)}</td><td>{paymentMethodLabel(payment.method)}</td><td className="numeric mono">{invoice ? money(payment.amount_cents, invoice.currency) : `${decimalAmount(Number(payment.amount_cents))} · currency unknown`}</td><td><ReceiptButton firmId={firmId} invoiceId={payment.invoice_id} paymentId={payment.id}/></td></tr>; })}</tbody></table></div>
          <div className="live-records-pagination"><span>{payments.length} payment records loaded{paymentsQuery.hasNextPage ? ' · more available' : ''}</span>{paymentsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={paymentsQuery.isFetchingNextPage} onClick={() => paymentsQuery.fetchNextPage()}>{paymentsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 payments'}</Button>}</div>
        </> : <div className="empty-state"><CreditCard size={25}/><h2>{payments.length ? 'No matching payments' : 'No payments recorded yet'}</h2>{paymentsQuery.hasNextPage && <Button variant="outline" disabled={paymentsQuery.isFetching} onClick={() => void paymentsQuery.fetchNextPage()}>Load older payments</Button>}</div>) : timeEntriesQuery.isPending ? <p className="billing-loading" role="status">Loading firm time entries…</p> : timeEntriesQuery.error ? <div className="notice-band" role="alert">{timeEntriesQuery.error.message}</div> : visibleTimeEntries.length ? <>
          <div className="billing-metrics mt-4">
            <article className="billing-metric"><span>Recorded time loaded</span><strong>{formatDuration(totalRecordedMinutes)}</strong><small>{timeEntries.length} entries loaded{timeEntriesQuery.hasNextPage ? ' · more available' : ''}</small></article>
            <article className="billing-metric"><span>Billable time loaded</span><strong>{formatDuration(totalBillableMinutes)}</strong><small>{timeEntries.filter(entry => entry.billable).length} billable entries</small></article>
            <article className="billing-metric"><span>Non-billable time loaded</span><strong>{formatDuration(totalNonBillableMinutes)}</strong><small>{timeEntries.filter(entry => !entry.billable).length} non-billable entries</small></article>
          </div>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Work date</th><th>Client / matter</th><th>Work description</th><th>Recorded by</th><th className="numeric">Duration</th><th>Type</th></tr></thead><tbody>{visibleTimeEntries.map(entry => <tr key={entry.id}><td>{dateLabel(entry.work_date)}</td><td><strong>{entry.client_name ?? 'Client not loaded'}</strong><small>{entry.matter_reference ? entry.matter_reference + ' · ' : ''}{entry.matter_title}</small></td><td>{entry.description}</td><td>{entry.user_name}</td><td className="numeric mono">{formatDuration(entry.duration_minutes)}</td><td><Status value={entry.billable ? 'Billable' : 'Non-billable'}/></td></tr>)}</tbody></table></div>
          <div className="live-records-pagination"><span>Showing {visibleTimeEntries.length} of {timeEntries.length} loaded time entries · {timeEntriesQuery.data?.pages[0]?.total ?? 0} firm records{timeEntriesQuery.hasNextPage ? ' · more available' : ''}</span>{timeEntriesQuery.hasNextPage && <Button size="sm" variant="outline" disabled={timeEntriesQuery.isFetchingNextPage} onClick={() => timeEntriesQuery.fetchNextPage()}>{timeEntriesQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 time entries'}</Button>}</div>
          <p className="sample-note">Billable status classifies recorded work; it does not mean the time has been invoiced or paid. Time entries are not yet linked to invoice line items.</p>
        </> : <div className="empty-state"><Clock3 size={25}/><h2>{timeEntries.length ? 'No matching time entries' : 'No time entries recorded yet'}</h2><p>Record time against a matter or use the live timer on its Time tab.</p></div>}
      </div>
      <div className="billing-footnote"><CalendarClock size={14}/><span>Payment processing and trust accounting are not enabled. This screen is a firm ledger view, not a trust-account reconciliation tool.</span></div>

      {timeEntryCreateOpen && <Modal title="Record matter time" onClose={() => !recordTimeMutation.isPending && setTimeEntryCreateOpen(false)}>
        <form className="form-stack" onSubmit={event => { event.preventDefault(); recordTimeMutation.mutate(); }}>
          <p className="muted-copy">Record work against a matter. The entry is saved to the matter's audited time history.</p>
          <label>Related matter<select className="select-field" required value={timeMatterId} disabled={recordTimeMutation.isPending} onChange={event => setTimeMatterId(event.target.value)}><option value="">Choose a matter</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
          {mattersQuery.hasNextPage && <Button type="button" size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage || recordTimeMutation.isPending} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading matters…' : 'Load more matters'}</Button>}
          <label>Work description<textarea className="field min-h-20" required maxLength={1000} rows={3} value={timeDescription} disabled={recordTimeMutation.isPending} onChange={event => setTimeDescription(event.target.value)} placeholder="Describe the work performed"/></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Duration (minutes)<input className="field" type="number" min="1" max="1440" step="1" required value={timeDuration} disabled={recordTimeMutation.isPending} onChange={event => setTimeDuration(event.target.value)}/></label>
            <label>Work date<input className="field" type="date" max={today} required value={timeWorkDate} disabled={recordTimeMutation.isPending} onChange={event => setTimeWorkDate(event.target.value)}/></label>
          </div>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={timeBillable} disabled={recordTimeMutation.isPending} onChange={event => setTimeBillable(event.target.checked)}/> Billable work</label>
          {recordTimeMutation.error && <p role="alert" className="notice-band">{recordTimeMutation.error.message}</p>}
          <div className="heading-actions"><Button type="button" variant="outline" disabled={recordTimeMutation.isPending} onClick={() => setTimeEntryCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={recordTimeMutation.isPending || !matters.length}>{recordTimeMutation.isPending ? 'Recording…' : 'Record time'}</Button></div>
        </form>
      </Modal>}
      {invoiceCreateOpen && <Modal title="Create invoice" onClose={() => { if (!createInvoiceMutation.isPending) { setInvoiceCreateOpen(false); createInvoiceMutation.reset(); } }} wide>
        <form className="form-stack" onSubmit={submitInvoice}>
          <p className="muted-copy">Create a draft invoice. Invoice numbering, currency, tax and totals are applied by the server using your firm’s saved billing defaults.</p>
          {billingDefaultsQuery.isError && <p role="alert" className="notice-band">{billingDefaultsQuery.error.message}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Client<select className="select-field" required={!invoiceMatterId} value={invoiceClientId} disabled={createInvoiceMutation.isPending || !!invoiceMatterId} onChange={event => { invoiceCreationKey.current = ''; setInvoiceClientId(event.target.value); }}><option value="">No client selected</option>{clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
            <label>Matter<select className="select-field" value={invoiceMatterId} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; const id = event.target.value; setInvoiceMatterId(id); const matter = matters.find(item => item.id === id); setInvoiceClientId(matter?.client_id ?? ''); }}><option value="">General / no matter</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
            <label>Issue date<input className="field" type="date" required value={invoiceIssuedOn} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceIssuedOn(event.target.value); }}/></label>
            <label>Due date (optional)<input className="field" type="date" min={invoiceIssuedOn} value={invoiceDueOn} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceDueOn(event.target.value); }}/><small className="muted-copy">Leave blank to use the firm’s {billingDefaultsQuery.data?.paymentTermsDays ?? 14}-day terms.</small></label>
          </div>
          <div className="billing-payment-history">
            <div className="section-heading"><div><h2>Line items</h2><p className="muted-copy">Quantities support up to three decimal places.</p></div><Button type="button" size="sm" variant="outline" disabled={createInvoiceMutation.isPending || invoiceItems.length >= 100} onClick={() => { invoiceCreationKey.current = ''; setInvoiceItems(items => [...items, { description: '', quantity: '1', unitPrice: '' }]); }}><Plus size={13}/>Add line</Button></div>
            {invoiceItems.map((item, index) => <div key={index} className="grid gap-2 border-b border-border py-3 sm:grid-cols-[minmax(0,1fr)_100px_130px_32px]">
              <label className="text-xs">Description<input className="field mt-1" required maxLength={500} value={item.description} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, description: event.target.value } : row)); }}/></label>
              <label className="text-xs">Quantity<input className="field mt-1" type="number" min="0.001" max="1000000" step="0.001" required value={item.quantity} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row)); }}/></label>
              <label className="text-xs">Unit price ({billingDefaultsQuery.data?.currency ?? 'AUD'})<input className="field mt-1" type="number" min="0" step="0.01" required value={item.unitPrice} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, unitPrice: event.target.value } : row)); }}/></label>
              <div className="flex items-end"><Button type="button" size="icon" variant="ghost" aria-label="Remove line item" disabled={createInvoiceMutation.isPending || invoiceItems.length === 1} onClick={() => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.filter((_, i) => i !== index)); }}><X size={14}/></Button></div>
            </div>)}
            <div className="ml-auto mt-3 max-w-xs space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><strong>{preview ? money(preview.subtotal, billingDefaultsQuery.data?.currency ?? 'AUD') : '—'}</strong></div>
              <div className="flex justify-between"><span>{billingDefaultsQuery.data?.taxLabel ?? 'Tax'} ({billingDefaultsQuery.data?.taxRate ?? 0}%)</span><strong>{preview ? money(preview.tax, billingDefaultsQuery.data?.currency ?? 'AUD') : '—'}</strong></div>
              <div className="flex justify-between border-t border-border pt-2 text-base"><span>Total</span><strong>{preview ? money(preview.total, billingDefaultsQuery.data?.currency ?? 'AUD') : '—'}</strong></div>
            </div>
          </div>
          <label>Notes / payment instructions<textarea className="field min-h-20" rows={3} maxLength={5000} value={invoiceNotes} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceNotes(event.target.value); }} placeholder={billingDefaultsQuery.data?.paymentInstructions || 'Optional invoice notes'}/></label>
          {createInvoiceMutation.error && <p role="alert" className="notice-band">{createInvoiceMutation.error.message}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={createInvoiceMutation.isPending} onClick={() => setInvoiceCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={createInvoiceMutation.isPending || billingDefaultsQuery.isPending || billingDefaultsQuery.isError || (!invoiceMatterId && !invoiceClientId) || invoiceItems.some(item => !item.description.trim() || !item.quantity || !item.unitPrice || !Number.isFinite(Number(item.quantity)) || !Number.isFinite(Number(item.unitPrice)) || Number(item.quantity) <= 0 || Number(item.unitPrice) < 0)}>{createInvoiceMutation.isPending ? 'Creating…' : 'Create draft invoice'}</Button></div>
        </form>
      </Modal>}
      {selected && !balancesReady && <Modal title={selected.number} onClose={() => setSelected(null)}>
        <p role="status">{totalsError || invoicesQuery.error ? 'Balances unavailable. Refresh billing before recording payments.' : 'Refreshing balances…'}</p>
      </Modal>}
      {selected && balancesReady && <Modal title={selected.number} onClose={() => { if (paymentMutation.isPending || issueInvoiceMutation.isPending) return; setSelected(null); setIssueConfirmOpen(false); setPaymentNotice(''); paymentMutation.reset(); issueInvoiceMutation.reset(); }} wide>
        <div className="billing-detail-top"><div><span className="eyebrow">INVOICE RECORD</span><h3>{getClientName(selected)}</h3><p>{getMatterName(selected)}</p></div><Status value={invoiceStatus(selected)}/></div>
        <div className="flex justify-end"><Button size="sm" variant="outline" onClick={downloadInvoicePdf} disabled={selectedInvoiceItemsQuery.isPending || selectedInvoiceItemsQuery.isError}><Download size={14}/>Download PDF</Button></div>
        <div className="billing-detail-amounts"><div><span>Invoice total</span><strong>{money(selected.amount_cents, selected.currency)}</strong></div><div><span>Payments recorded</span><strong>{money(getPaid(selected), selected.currency)}</strong></div><div><span>Outstanding</span><strong>{money(getBalance(selected), selected.currency)}</strong></div></div>
        <dl className="detail-list"><div><dt>Invoice number</dt><dd>{selected.number}</dd></div><div><dt>Issue date</dt><dd>{dateLabel(selected.issued_on ?? selected.created_at)}</dd></div><div><dt>Due date</dt><dd>{dateLabel(selected.due_on)}</dd></div><div><dt>Marked issued</dt><dd>{selected.issued_at ? dateLabel(selected.issued_at) : 'Not issued'}</dd></div><div><dt>Linked matter</dt><dd>{getMatterName(selected)}</dd></div></dl>
        <div className="billing-payment-history">
          <div className="section-heading"><div><h2>Invoice breakdown</h2><p className="muted-copy">Stored line items and server-calculated totals.</p></div></div>
          {selectedInvoiceItemsQuery.isPending ? <p className="sample-note">Loading invoice breakdown…</p> : selectedInvoiceItemsQuery.error ? <p role="alert" className="notice-band">{selectedInvoiceItemsQuery.error.message}</p> : selectedInvoiceItemsQuery.data?.length ? <>
            {selectedInvoiceItemsQuery.data.map(item => <div className="billing-payment-row" key={item.id}><div className="min-w-0 flex-1"><strong>{item.description}</strong><small>{Number(item.quantity)} × {money(Number(item.unit_price_cents), selected.currency)}</small></div><strong>{money(Number(item.line_total_cents), selected.currency)}</strong></div>)}
            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><strong>{money(selected.subtotal_cents ?? selected.amount_cents, selected.currency)}</strong></div>
              <div className="flex justify-between"><span>{selected.tax_label ?? 'Tax'} ({Number(selected.tax_rate ?? 0)}%)</span><strong>{money(selected.tax_cents ?? 0, selected.currency)}</strong></div>
              <div className="flex justify-between border-t border-border pt-2"><span>Total</span><strong>{money(selected.amount_cents, selected.currency)}</strong></div>
            </div>
          </> : <p className="sample-note">This invoice predates structured line items. Its stored total remains available above.</p>}
        </div>
        <TimeSources firmId={firmId} invoiceId={selected.id} currency={selected.currency}/>
        {selected.status === 'draft' && <section className="billing-payment-history">
          <div className="section-heading"><div><h2>Issue invoice</h2><p className="muted-copy">Issuing changes the invoice to awaiting payment. It does not email the client or process a payment.</p></div></div>
          {!issueConfirmOpen ? <Button size="sm" onClick={() => { setIssueConfirmOpen(true); issueInvoiceMutation.reset(); }}>Mark as issued</Button> : <div className="space-y-3">
            <p className="notice-band">Confirm that the invoice is final. Download the PDF and send it through your firm’s approved communication channel.</p>
            {issueInvoiceMutation.error && <p role="alert" className="notice-band">{issueInvoiceMutation.error.message}</p>}
            <div className="flex flex-wrap gap-2"><Button size="sm" disabled={issueInvoiceMutation.isPending || selectedInvoiceItemsQuery.isPending || !selectedInvoiceItemsQuery.data?.length || !(selected.client_id ?? (selected.matter_id ? matterById.get(selected.matter_id)?.client_id : null)) || selected.amount_cents <= 0} onClick={() => issueInvoiceMutation.mutate()}>{issueInvoiceMutation.isPending ? 'Issuing…' : 'Confirm and issue invoice'}</Button><Button size="sm" variant="outline" disabled={issueInvoiceMutation.isPending} onClick={() => setIssueConfirmOpen(false)}>Keep as draft</Button></div>
          </div>}
        </section>}
        {getBalance(selected) > 0 && !['draft', 'void'].includes(selected.status) && <section className="billing-payment-history"><div className="section-heading"><div><h2>Record a payment</h2><p className="muted-copy">Record money received against this invoice. This does not process a card payment.</p></div></div><form className="form-stack" onSubmit={submitPayment}><label>Amount received ({selected.currency})<input className="field" type="number" inputMode="decimal" min="0.01" max={decimalAmount(getBalance(selected))} step="0.01" required value={paymentAmount} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentAmount(event.target.value); setPaymentNotice(''); }} placeholder={`Up to ${decimalAmount(getBalance(selected))}`}/></label><label>Payment method<select className="select-field" value={paymentMethod} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentMethod(event.target.value); }}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card_external">Card (processed externally)</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label><label>Date received<input className="field" type="date" required value={paymentDate} max={today} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentDate(event.target.value); }}/></label><div className="flex flex-wrap items-center gap-3"><Button disabled={paymentMutation.isPending}>{paymentMutation.isPending ? 'Recording…' : 'Record payment'}</Button><span className="muted-copy">Remaining: {money(getBalance(selected), selected.currency)}</span></div>{paymentNotice && <p role="status" className="notice-band">{paymentNotice}</p>}{paymentMutation.error && <p role="alert" className="notice-band">{paymentMutation.error.message}</p>}</form></section>}
        <div className="billing-payment-history"><div className="section-heading"><div><h2>Payment history</h2></div></div>{selectedPaymentsQuery.isPending ? <p className="sample-note">Loading payment history…</p> : selectedPaymentsQuery.error && !selectedPaymentsQuery.isFetchNextPageError ? <p className="notice-band" role="alert">{selectedPaymentsQuery.error.message}</p> : historyRows.length ? <>{historyRows.map(payment => <div className="billing-payment-row" key={payment.id}><span className="billing-payment-icon"><CheckCircle2 size={15}/></span><div><strong>{money(payment.amount_cents, selected.currency)}</strong><small>{dateLabel(payment.paid_on)} · {paymentMethodLabel(payment.method)}</small></div><span className="billing-payment-reference">{payment.id.slice(0, 8)}</span><ReceiptButton firmId={firmId} invoiceId={payment.invoice_id} paymentId={payment.id}/></div>)}
          <p className="sample-note">Showing {historyRows.length} of {historyTotal} payments.</p>
          {selectedPaymentsQuery.isFetchNextPageError && <p role="alert">Could not load older payments.</p>}
          {selectedPaymentsQuery.hasNextPage && <Button type="button" variant="outline" disabled={selectedPaymentsQuery.isFetching}
            onClick={() => void selectedPaymentsQuery.fetchNextPage()}>
            {selectedPaymentsQuery.isFetchingNextPage ? 'Loading…' : selectedPaymentsQuery.isFetchNextPageError ? 'Retry older payments' : 'Load older payments'}
          </Button>}
          </> : <p className="sample-note">No payments recorded.</p>}</div>
      </Modal>}
    </>}
  </>;
}

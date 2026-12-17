import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { createFirmInvoice, getFirmBillingDefaults, getFirmBillingSummary, getFirmInvoiceItems, issueFirmInvoice, getInvoicePaymentHistory, getInvoicePaymentTotals, getFirmTimeEntries, recordInvoicePayment, voidFirmInvoice } from '@/lib/legalos/billing.functions';

type Invoice = { id: string; number: string; matter_id: string | null; client_id?: string | null; amount_cents: number; currency: string; status: string; due_on: string | null; issued_on?: string; issued_at?: string | null; voided_at?: string | null; void_reason?: string | null; tax_label?: string; subtotal_cents?: number; tax_cents?: number; tax_rate?: number; notes?: string | null; created_at: string };
type Payment = { id: string; invoice_id: string; amount_cents: number; method: string | null; paid_on: string; created_at: string };
type Matter = { id: string; client_id: string | null; title: string; reference: string | null };
type Client = { id: string; name: string; email?: string | null; phone?: string | null };
type FirmTimeEntry = { id: string; matter_id: string; user_id: string; description: string; duration_minutes: number; work_date: string; billable: boolean; created_at: string; matter_title: string; matter_reference: string | null; client_name: string | null; user_name: string; invoiced: boolean; invoice_id: string | null; invoice_number: string | null; invoice_status: string | null };
type InvoiceLineDraft = { description: string; quantity: string; unitPrice: string; timeEntryId?: string };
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
  try { return new Intl.NumberFormat('en-AU', { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'code' }).format(cents / 100); }
  catch { return `${currency.toUpperCase()} ${(cents / 100).toFixed(2)}`; }
}
function localDateValue(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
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
function statusLabel(invoice: Invoice, paid: number) {
  if (invoice.status === 'void') return 'Void';
  if (invoice.status === 'paid') return 'Paid';
  if (invoice.status === 'draft') return 'Draft';
  if (paid >= invoice.amount_cents && invoice.amount_cents > 0) return 'Paid';
  if (paid > 0 || invoice.status === 'partially_paid') return 'Partially paid';
  if (invoice.due_on && invoice.due_on < localDateValue()) return 'Overdue';
  return invoice.status === 'sent' ? 'Awaiting payment' : invoice.status.replaceAll('_', ' ');
}

export function BillingWorkspace() {
  const { firm, role } = useFirm();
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
  const voidInvoice = useServerFn(voidFirmInvoice);
  const queryClient = useQueryClient();
  const firmId = firm?.id ?? '';
  const permitted = role !== 'staff';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [view, setView] = useState<'invoices' | 'payments' | 'time'>('invoices');
  const [timeSearch, setTimeSearch] = useState('');
  const [timeBillableFilter, setTimeBillableFilter] = useState<'all' | 'billable' | 'non_billable'>('all');
  const [timeEntryCreateOpen, setTimeEntryCreateOpen] = useState(false);
  const [timeMatterId, setTimeMatterId] = useState('');
  const [timeDescription, setTimeDescription] = useState('');
  const [timeDuration, setTimeDuration] = useState('30');
  const [timeWorkDate, setTimeWorkDate] = useState(localDateValue());
  const [timeBillable, setTimeBillable] = useState(true);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentDate, setPaymentDate] = useState(localDateValue());
  const [paymentNotice, setPaymentNotice] = useState('');
  const [invoiceCreateOpen, setInvoiceCreateOpen] = useState(false);
  const [issueConfirmOpen, setIssueConfirmOpen] = useState(false);
  const [voidConfirmOpen, setVoidConfirmOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [invoiceMatterId, setInvoiceMatterId] = useState('');
  const [invoiceClientId, setInvoiceClientId] = useState('');
  const [invoiceIssuedOn, setInvoiceIssuedOn] = useState(localDateValue());
  const [invoiceDueOn, setInvoiceDueOn] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [invoiceItems, setInvoiceItems] = useState<InvoiceLineDraft[]>([{ description: 'Professional services', quantity: '1', unitPrice: '' }]);
  const [selectedTimeEntryIds, setSelectedTimeEntryIds] = useState<string[]>([]);
  const [timeEntryHourlyRate, setTimeEntryHourlyRate] = useState('');
  const paymentRequestKeys = useRef(new Map<string, string>());
  const invoiceCreationKey = useRef('');

  const billingDefaultsQuery = useQuery({
    queryKey: ['firm', firmId, 'billing-defaults'],
    queryFn: () => getBillingDefaults({ data: { firmId } }),
    enabled: !!firmId && permitted,
    staleTime: 60_000,
  });
  const billingSummaryQuery = useQuery({
    queryKey: ['firm', firmId, 'billing-summary'],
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
    enabled: !!firmId && permitted && (view === 'time' || !!selected || (invoiceCreateOpen && !!invoiceMatterId)),
  });

  const invoices = (invoicesQuery.data?.pages.flatMap(page => page) ?? []) as Invoice[];
  const invoiceById = useMemo(() => new Map(invoices.map(invoice => [invoice.id, invoice])), [invoices]);
  const payments = (paymentsQuery.data?.pages.flatMap(page => page) ?? []) as Payment[];
  const invoiceIds = invoices.map(invoice => invoice.id);
  const paymentTotalsQuery = useQuery({
    queryKey: ['firm', firmId, 'invoice-payment-totals', invoiceIds],
    queryFn: () => getPaymentTotals({ data: { firmId, invoiceIds } }),
    enabled: !!firmId && permitted && invoiceIds.length > 0,
  });
  const matters = (mattersQuery.data?.pages.flatMap(page => page) ?? []) as Matter[];
  const clients = (clientsQuery.data?.pages.flatMap(page => page) ?? []) as Client[];
  const timeEntries = (timeEntriesQuery.data?.pages.flatMap(page => page.records) ?? []) as FirmTimeEntry[];
  const timeBillingReady = timeEntriesQuery.data?.pages[0]?.timeBillingReady ?? false;
  const invoiceDraftTimeEntryIds = new Set(invoiceItems.flatMap(item => item.timeEntryId ? [item.timeEntryId] : []));
  const availableUnbilledTimeEntries = timeBillingReady ? timeEntries.filter(entry => entry.matter_id === invoiceMatterId && entry.billable && !entry.invoiced && !invoiceDraftTimeEntryIds.has(entry.id)) : [];
  const selectedUnbilledTimeEntries = availableUnbilledTimeEntries.filter(entry => selectedTimeEntryIds.includes(entry.id));
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const clientById = useMemo(() => new Map(clients.map(client => [client.id, client])), [clients]);
  const paidByInvoice = useMemo(() => {
    return new Map((paymentTotalsQuery.data ?? []).map(row => [row.invoice_id, Number(row.paid_cents)]));
  }, [paymentTotalsQuery.data]);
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
  const totalUnbilledMinutes = timeBillingReady ? timeEntries.filter(entry => entry.billable && !entry.invoiced).reduce((sum, entry) => sum + entry.duration_minutes, 0) : 0;
  const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const getClientName = (invoice: Invoice) => {
    const matter = invoice.matter_id ? matterById.get(invoice.matter_id) : null;
    const clientId = invoice.client_id ?? matter?.client_id;
    return clientId ? clientById.get(clientId)?.name ?? 'Client not loaded' : matter ? 'Matter has no linked client' : 'No client linked';
  };
  const getMatterName = (invoice: Invoice) => {
    const matter = invoice.matter_id ? matterById.get(invoice.matter_id) : null;
    return matter ? `${matter.reference ? matter.reference + ' · ' : ''}${matter.title}` : 'General invoice';
  };
  const invoiceStatus = (invoice: Invoice) => statusLabel(invoice, getPaid(invoice));
  const today = localDateValue();
  const visibleInvoices = invoices.filter(invoice => {
    const text = [invoice.number, getClientName(invoice), getMatterName(invoice), invoiceStatus(invoice)].join(' ').toLowerCase();
    return text.includes(search.trim().toLowerCase()) && (statusFilter === 'all' || invoiceStatus(invoice).toLowerCase().replaceAll(' ', '_') === statusFilter);
  }).sort((a, b) => {
    const aOverdue = a.due_on && a.due_on < today && getBalance(a) > 0 ? 0 : 1;
    const bOverdue = b.due_on && b.due_on < today && getBalance(b) > 0 ? 0 : 1;
    return aOverdue - bOverdue || (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31');
  });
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
    return [invoice?.number ?? '', invoice ? getClientName(invoice) : '', paymentMethodLabel(payment.method)].join(' ').toLowerCase().includes(search.trim().toLowerCase());
  });
  const selectedPaymentsQuery = useQuery({
    queryKey: ['firm', firmId, 'invoice-payment-history', selected?.id ?? ''],
    queryFn: () => getPaymentHistory({ data: { firmId, invoiceId: selected!.id } }),
    enabled: !!firmId && permitted && !!selected,
  });

  const createInvoiceMutation = useMutation({
    mutationFn: (input: { matterId: string | null; clientId: string | null; issuedOn: string; dueOn: string | null; notes: string; items: Array<{ description: string; quantity: number; unitPriceCents: number; timeEntryId?: string }>; idempotencyKey: string }) => createInvoice({ data: { firmId, ...input } }),
    onSuccess: async () => {
      setInvoiceCreateOpen(false);
      invoiceCreationKey.current = '';
      setInvoiceMatterId(''); setInvoiceClientId(''); setInvoiceDueOn(''); setInvoiceNotes('');
      setInvoiceItems([{ description: 'Professional services', quantity: '1', unitPrice: '' }]);
      setSelectedTimeEntryIds([]); setTimeEntryHourlyRate('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'time-register'] }),
      ]);
    },
  });
  const submitInvoice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!timeBillingReady && invoiceItems.some(item => item.timeEntryId)) {
      toast.error('Time-entry invoice linking is unavailable until the required database migration is installed. No invoice was created.');
      return;
    }
    const parsedItems = invoiceItems.map(item => ({
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPriceCents: Math.round(Number(item.unitPrice) * 100),
      ...(item.timeEntryId ? { timeEntryId: item.timeEntryId } : {}),
    }));
    const invalid = parsedItems.some((item, index) => !item.description || !Number.isFinite(item.quantity) || item.quantity <= 0 ||
      Math.round(item.quantity * 1000) !== item.quantity * 1000 || !Number.isSafeInteger(item.unitPriceCents) || item.unitPriceCents < 0 ||
      Math.abs(Number(invoiceItems[index]?.unitPrice ?? '') * 100 - item.unitPriceCents) > 0.000001);
    if (invalid) return;
    createInvoiceMutation.mutate({
      matterId: invoiceMatterId || null, clientId: invoiceClientId || null,
      issuedOn: invoiceIssuedOn, dueOn: invoiceDueOn || null, notes: invoiceNotes, items: parsedItems,
      idempotencyKey: invoiceCreationKey.current || (invoiceCreationKey.current = crypto.randomUUID()),
    });
  };
  const addSelectedTimeEntriesToInvoice = () => {
    const hourlyRateCents = Math.round(Number(timeEntryHourlyRate) * 100);
    if (!selectedUnbilledTimeEntries.length || !Number.isSafeInteger(hourlyRateCents) || hourlyRateCents <= 0) return;
    if (invoiceItems.length + selectedUnbilledTimeEntries.length > 100) {
      toast.error('An invoice can contain no more than 100 line items.');
      return;
    }
    const additions: InvoiceLineDraft[] = selectedUnbilledTimeEntries.map(entry => ({
      description: `${entry.description} (${entry.duration_minutes} min)`,
      quantity: (entry.duration_minutes / 60).toFixed(3),
      unitPrice: (hourlyRateCents / 100).toFixed(2),
      timeEntryId: entry.id,
    }));
    invoiceCreationKey.current = '';
    setInvoiceItems(current => [...current, ...additions]);
    setSelectedTimeEntryIds([]);
    toast.success(`Added ${additions.length} billable time entr${additions.length === 1 ? 'y' : 'ies'} to the invoice.`);
  };

  const invoiceSubtotalPreview = invoiceItems.reduce((sum, item) =>
    sum + (Number(item.quantity) > 0 && Number(item.unitPrice) >= 0
      ? Math.round(Number(item.quantity) * Math.round(Number(item.unitPrice) * 100)) : 0), 0);
  const invoiceTaxPreview = Math.round(invoiceSubtotalPreview * (billingDefaultsQuery.data?.taxRate ?? 0) / 100);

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
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'time-register'] }),
      ]);
      toast.success('Invoice marked as issued. It has not been emailed to the client.');
    },
  });

  const voidInvoiceMutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error('Choose an invoice to void.');
      return voidInvoice({ data: { firmId, invoiceId: selected.id, reason: voidReason.trim() } });
    },
    onSuccess: async () => {
      setSelected(current => current ? { ...current, status: 'void', voided_at: new Date().toISOString(), void_reason: voidReason.trim() } : current);
      setVoidConfirmOpen(false);
      setVoidReason('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoice-items', selected?.id ?? ''] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'time-register'] }),
      ]);
      toast.success('Invoice voided. Any linked billable time is available to invoice again.');
    },
    onError: error => toast.error(error.message),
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
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoice-payment-history'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'time-register'] }),
      ]);
    },
  });

  const recordTimeMutation = useMutation({
    mutationFn: () => {
      const minutes = Number(timeDuration);
      if (!timeMatterId) throw new Error('Choose the matter for this time entry.');
      if (!timeDescription.trim()) throw new Error('Enter a description of the work performed.');
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('Time must be between 1 minute and 24 hours.');
      if (!timeWorkDate || timeWorkDate > localDateValue()) throw new Error('Choose a valid work date that is not in the future.');
      return recordTimeEntry({ data: {
        firmId, matterId: timeMatterId, description: timeDescription.trim(),
        durationMinutes: minutes, workDate: timeWorkDate, billable: timeBillable,
      } });
    },
    onSuccess: async () => {
      setTimeEntryCreateOpen(false);
      setTimeDescription('');
      setTimeDuration('30');
      setTimeWorkDate(localDateValue());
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
      ['Work date', 'Client', 'Matter', 'Description', 'Recorded by', 'Duration minutes', 'Billable', 'Invoice number', 'Invoice status'],
      visibleTimeEntries.map(entry => [entry.work_date, entry.client_name ?? '', entry.matter_title, entry.description, entry.user_name, entry.duration_minutes, entry.billable ? 'Yes' : 'No', entry.invoice_number ?? '', entry.invoice_status ?? 'Unbilled']),
    );
  };

  const openTimeEntryCreate = () => {
    setTimeMatterId(matters[0]?.id ?? '');
    setTimeDescription('');
    setTimeDuration('30');
    setTimeWorkDate(localDateValue());
    setTimeBillable(true);
    setTimeEntryCreateOpen(true);
  };

  const submitPayment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const parsed = Number(paymentAmount);
    const cents = Math.round(parsed * 100);
    if (!Number.isFinite(parsed) || !Number.isSafeInteger(cents) || cents <= 0 || Math.abs(parsed * 100 - cents) > 0.000001) {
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
    <PageHeading title="Billing">
      {permitted && view === 'invoices' && <Button size="sm" onClick={() => { setInvoiceNotes(billingDefaultsQuery.data?.paymentInstructions ?? ''); setInvoiceCreateOpen(true); }}><Plus size={14}/>Create invoice</Button>}
      {permitted && view === 'time' && <Button size="sm" onClick={openTimeEntryCreate} disabled={!matters.length}><Plus size={14}/>Record time</Button>}
      <Button size="sm" variant="outline" disabled={view === 'invoices' ? !visibleInvoices.length : view === 'payments' ? !visiblePayments.length : !visibleTimeEntries.length} onClick={() => view === 'invoices'
        ? exportCsv('legalos-invoices.csv', ['Invoice', 'Client', 'Matter', 'Due date', 'Status', 'Total', 'Balance'], visibleInvoices.map(invoice => [invoice.number, getClientName(invoice), getMatterName(invoice), invoice.due_on ?? '', invoiceStatus(invoice), money(invoice.amount_cents, invoice.currency), money(getBalance(invoice), invoice.currency)]))
        : view === 'payments'
          ? exportCsv('legalos-payments.csv', ['Invoice', 'Client', 'Paid on', 'Method', 'Amount', 'Currency'], visiblePayments.map(payment => { const invoice = invoiceById.get(payment.invoice_id); return [invoice?.number ?? '', invoice ? getClientName(invoice) : 'Invoice not loaded', payment.paid_on, payment.method ?? '', Number(payment.amount_cents) / 100, invoice?.currency ?? 'Unknown']; }))
          : exportTimeEntries()}>
        <Download size={14}/>Export CSV
      </Button>
    </PageHeading>
    {!permitted ? <div className="notice-band">Billing information is restricted to firm owners and solicitors.</div> : <>
      {view !== 'time' && <>
      <div className="billing-metrics">
        <article className="billing-metric"><span><Wallet size={15}/> Outstanding balance</span><strong>{billingSummaryQuery.isPending ? '—' : billingSummaryQuery.isError ? 'Unavailable' : outstandingValue}</strong><small>{billingSummaryQuery.isPending ? 'Calculating firm-wide total…' : billingSummaryQuery.isError ? 'Firm-wide summary could not be loaded' : `${outstandingCount} unpaid invoice${outstandingCount === 1 ? '' : 's'}`}</small></article>
        <article className="billing-metric billing-metric-alert"><span><AlertCircle size={15}/> Overdue</span><strong>{billingSummaryQuery.isPending ? '—' : billingSummaryQuery.isError ? 'Unavailable' : overdueValue}</strong><small>{billingSummaryQuery.isPending ? 'Calculating firm-wide total…' : billingSummaryQuery.isError ? 'Firm-wide summary could not be loaded' : `${overdueCount} overdue invoice${overdueCount === 1 ? '' : 's'}`}</small></article>
        <article className="billing-metric"><span><ArrowDownLeft size={15}/> Payments loaded</span><strong>{collectedValue}</strong><small>{payments.length} payment record{payments.length === 1 ? '' : 's'} loaded{paymentsQuery.hasNextPage ? ' · more available' : ''}{collectedByCurrency.unknownCurrencyPayments ? ` · ${collectedByCurrency.unknownCurrencyPayments} excluded: invoice currency not loaded` : ''}</small></article>
        <article className="billing-metric"><span><FileText size={15}/> Invoices</span><strong>{invoices.length}</strong><small>{invoicesQuery.hasNextPage ? 'More invoices available' : 'Loaded firm invoices'}</small></article>
      </div>
      <p className="sample-note">{currencyAware ? 'Outstanding and overdue balances are separated by invoice currency. No foreign-exchange conversion is applied.' : 'Currency-separated balances require the latest database migration. The legacy combined amount is hidden to avoid mixing currencies.'}</p>
      </>}
      <div className="billing-workspace">
        <div className="billing-toolbar">
          <div className="billing-tabs" role="tablist" aria-label="Billing records">
            <button type="button" role="tab" aria-selected={view === 'invoices'} className={view === 'invoices' ? 'active' : ''} onClick={() => setView('invoices')}>Invoices <span>{invoices.length}</span></button>
            <button type="button" role="tab" aria-selected={view === 'payments'} className={view === 'payments' ? 'active' : ''} onClick={() => setView('payments')}>Payments <span>{payments.length}</span></button>
            <button type="button" role="tab" aria-selected={view === 'time'} className={view === 'time' ? 'active' : ''} onClick={() => setView('time')}>Time <span>{timeEntries.length}</span></button>
          </div>
          <div className="billing-filters"><label className="billing-search"><Search size={14}/><input aria-label={view === 'time' ? 'Search time entries' : 'Search billing records'} placeholder={view === 'invoices' ? 'Search invoices, clients or matters…' : view === 'payments' ? 'Search payment records…' : 'Search work, matters or staff…'} value={view === 'time' ? timeSearch : search} onChange={event => view === 'time' ? setTimeSearch(event.target.value) : setSearch(event.target.value)}/></label>{view === 'invoices' && <select aria-label="Filter invoice status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="awaiting_payment">Awaiting payment</option><option value="partially_paid">Partially paid</option><option value="overdue">Overdue</option><option value="paid">Paid</option><option value="void">Void</option></select>}{view === 'time' && <select aria-label="Filter time entry billing type" value={timeBillableFilter} onChange={event => setTimeBillableFilter(event.target.value as typeof timeBillableFilter)}><option value="all">All time</option><option value="billable">Billable only</option><option value="non_billable">Non-billable only</option></select>}</div>
        </div>
        {view === 'invoices' ? invoicesQuery.isPending || (invoiceIds.length > 0 && paymentTotalsQuery.isPending) ? <p className="billing-loading" role="status">Loading invoices and payment totals…</p> : invoicesQuery.error || paymentTotalsQuery.error ? <div className="notice-band" role="alert">{(invoicesQuery.error || paymentTotalsQuery.error)?.message}</div> : visibleInvoices.length ? <>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Invoice</th><th>Client / matter</th><th>Due date</th><th>Status</th><th className="numeric">Total</th><th className="numeric">Balance</th></tr></thead><tbody>{visibleInvoices.map(invoice => <tr key={invoice.id} onClick={() => setSelected(invoice)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(invoice); } }}><td><strong>{invoice.number}</strong><small>Issued {dateLabel(invoice.issued_on ?? invoice.created_at)}</small></td><td><strong>{getClientName(invoice)}</strong><small>{getMatterName(invoice)}</small></td><td><span className="billing-due">{dateLabel(invoice.due_on)}</span></td><td><Status value={invoiceStatus(invoice)}/></td><td className="numeric mono">{money(invoice.amount_cents, invoice.currency)}</td><td className="numeric mono">{money(getBalance(invoice), invoice.currency)}</td></tr>)}</tbody></table></div>
          <div className="live-records-pagination"><span>Showing {visibleInvoices.length} of {invoices.length} loaded invoices{invoicesQuery.hasNextPage ? ' · more available' : ''}</span>{invoicesQuery.hasNextPage && <Button size="sm" variant="outline" disabled={invoicesQuery.isFetchingNextPage} onClick={() => invoicesQuery.fetchNextPage()}>{invoicesQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 invoices'}</Button>}</div>
        </> : <div className="empty-state"><FileText size={25}/><h2>{invoices.length ? 'No matching invoices' : 'No invoices yet'}</h2>{invoices.length > 0 && <Button size="sm" variant="outline" onClick={() => { setSearch(''); setStatusFilter('all'); }}>Clear filters</Button>}</div> : view === 'payments' ? (paymentsQuery.isPending ? <p className="billing-loading" role="status">Loading payments…</p> : paymentsQuery.error ? <div className="notice-band" role="alert">{paymentsQuery.error.message}</div> : visiblePayments.length ? <>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Payment</th><th>Invoice</th><th>Paid on</th><th>Method</th><th className="numeric">Amount</th></tr></thead><tbody>{visiblePayments.map(payment => { const invoice = invoiceById.get(payment.invoice_id); return <tr key={payment.id} onClick={() => invoice && setSelected(invoice)}><td><strong>Payment received</strong><small>{payment.id.slice(0, 8)}</small></td><td><strong>{invoice?.number ?? 'Invoice not loaded'}</strong><small>{invoice ? getClientName(invoice) : 'Associated invoice is outside the loaded set'}</small></td><td>{dateLabel(payment.paid_on)}</td><td>{paymentMethodLabel(payment.method)}</td><td className="numeric mono">{invoice ? money(payment.amount_cents, invoice.currency) : `${(Number(payment.amount_cents) / 100).toFixed(2)} · currency unknown`}</td></tr>; })}</tbody></table></div>
          <div className="live-records-pagination"><span>{payments.length} payment records loaded{paymentsQuery.hasNextPage ? ' · more available' : ''}</span>{paymentsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={paymentsQuery.isFetchingNextPage} onClick={() => paymentsQuery.fetchNextPage()}>{paymentsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 payments'}</Button>}</div>
        </> : <div className="empty-state"><CreditCard size={25}/><h2>{payments.length ? 'No matching payments' : 'No payments recorded yet'}</h2></div>) : timeEntriesQuery.isPending ? <p className="billing-loading" role="status">Loading firm time entries…</p> : timeEntriesQuery.error ? <div className="notice-band" role="alert">{timeEntriesQuery.error.message}</div> : visibleTimeEntries.length ? <>
          <div className="billing-metrics mt-4">
            <article className="billing-metric"><span>Recorded time loaded</span><strong>{formatDuration(totalRecordedMinutes)}</strong><small>{timeEntries.length} entries loaded{timeEntriesQuery.hasNextPage ? ' · more available' : ''}</small></article>
            <article className="billing-metric"><span>Billable time loaded</span><strong>{formatDuration(totalBillableMinutes)}</strong><small>{timeEntries.filter(entry => entry.billable).length} billable entries</small></article>
            <article className="billing-metric"><span>Non-billable time loaded</span><strong>{formatDuration(totalNonBillableMinutes)}</strong><small>{timeEntries.filter(entry => !entry.billable).length} non-billable entries</small></article>
            <article className="billing-metric"><span>Unbilled billable time loaded</span><strong>{timeBillingReady ? formatDuration(totalUnbilledMinutes) : '—'}</strong><small>{timeBillingReady ? `${timeEntries.filter(entry => entry.billable && !entry.invoiced).length} ready to invoice` : 'Database migration required'}</small></article>
          </div>
          <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Work date</th><th>Client / matter</th><th>Work description</th><th>Recorded by</th><th className="numeric">Duration</th><th>Type</th><th>Invoice status</th></tr></thead><tbody>{visibleTimeEntries.map(entry => <tr key={entry.id}><td>{dateLabel(entry.work_date)}</td><td><strong>{entry.client_name ?? 'Client not loaded'}</strong><small>{entry.matter_reference ? entry.matter_reference + ' · ' : ''}{entry.matter_title}</small></td><td>{entry.description}</td><td>{entry.user_name}</td><td className="numeric mono">{formatDuration(entry.duration_minutes)}</td><td><Status value={entry.billable ? 'Billable' : 'Non-billable'}/></td><td>{!timeBillingReady ? '—' : entry.invoiced ? <><strong>{entry.invoice_number}</strong><small>{entry.invoice_status?.replaceAll('_', ' ')}</small></> : entry.billable ? <Status value="Unbilled"/> : '—'}</td></tr>)}</tbody></table></div>
          <div className="live-records-pagination"><span>Showing {visibleTimeEntries.length} of {timeEntries.length} loaded time entries · {timeEntriesQuery.data?.pages[0]?.total ?? 0} firm records{timeEntriesQuery.hasNextPage ? ' · more available' : ''}</span>{timeEntriesQuery.hasNextPage && <Button size="sm" variant="outline" disabled={timeEntriesQuery.isFetchingNextPage} onClick={() => timeEntriesQuery.fetchNextPage()}>{timeEntriesQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 time entries'}</Button>}</div>
          <p className="sample-note">{timeBillingReady ? 'Billable entries can be attached to a matter invoice at an hourly rate. Once linked, the invoice number and status appear here; voiding an unpaid invoice releases its time entries for invoicing again.' : 'Time-to-invoice linking requires the latest database migration. Time recording and CSV export remain available.'}</p>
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
            <label>Work date<input className="field" type="date" max={localDateValue()} required value={timeWorkDate} disabled={recordTimeMutation.isPending} onChange={event => setTimeWorkDate(event.target.value)}/></label>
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
            <label>Matter<select className="select-field" value={invoiceMatterId} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; const id = event.target.value; setInvoiceMatterId(id); setSelectedTimeEntryIds([]); setInvoiceItems(items => items.filter(item => !item.timeEntryId)); const matter = matters.find(item => item.id === id); setInvoiceClientId(matter?.client_id ?? ''); }}><option value="">General / no matter</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
            <label>Issue date<input className="field" type="date" required value={invoiceIssuedOn} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceIssuedOn(event.target.value); }}/></label>
            <label>Due date (optional)<input className="field" type="date" min={invoiceIssuedOn} value={invoiceDueOn} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceDueOn(event.target.value); }}/><small className="muted-copy">Leave blank to use the firm’s {billingDefaultsQuery.data?.paymentTermsDays ?? 14}-day terms.</small></label>
          </div>
          <section className="billing-payment-history">
            <div className="section-heading"><div><h2>Unbilled billable time</h2><p className="muted-copy">Attach time records from this matter. Each entry can only be invoiced once.</p></div></div>
            {!invoiceMatterId ? <p className="sample-note">Select a matter above to see its unbilled billable time entries.</p>
              : timeEntriesQuery.isPending ? <p className="billing-loading">Loading unbilled matter time…</p>
              : timeEntriesQuery.error ? <p role="alert" className="notice-band">{timeEntriesQuery.error.message}</p>
              : !timeBillingReady ? <p className="sample-note">Time-to-invoice linking will be available after the latest database migration is applied. You can still add manual invoice lines.</p>
              : <>
                {availableUnbilledTimeEntries.length ? <>
                  <label>Hourly rate ({billingDefaultsQuery.data?.currency ?? 'AUD'})<input className="field" type="number" min="0.01" step="0.01" value={timeEntryHourlyRate} disabled={createInvoiceMutation.isPending} onChange={event => setTimeEntryHourlyRate(event.target.value)} placeholder="Enter the hourly rate"/></label>
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                    {availableUnbilledTimeEntries.map(entry => <label key={entry.id} className="flex cursor-pointer items-start gap-3 border-b border-border pb-2 last:border-0 last:pb-0">
                      <input type="checkbox" className="mt-1" checked={selectedTimeEntryIds.includes(entry.id)} disabled={createInvoiceMutation.isPending} onChange={event => setSelectedTimeEntryIds(current => event.target.checked ? [...current, entry.id] : current.filter(id => id !== entry.id))}/>
                      <span className="min-w-0 flex-1"><strong className="block text-sm">{entry.description}</strong><small className="muted-copy">{dateLabel(entry.work_date)} · {formatDuration(entry.duration_minutes)} · {entry.user_name}</small></span>
                    </label>)}
                  </div>
                </> : <p className="sample-note">No unbilled billable time entries are loaded for this matter.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {timeEntriesQuery.hasNextPage && <Button type="button" size="sm" variant="outline" disabled={timeEntriesQuery.isFetchingNextPage || createInvoiceMutation.isPending} onClick={() => timeEntriesQuery.fetchNextPage()}>{timeEntriesQuery.isFetchingNextPage ? 'Loading…' : 'Load more time entries'}</Button>}
                  {availableUnbilledTimeEntries.length > 0 && <Button type="button" size="sm" disabled={createInvoiceMutation.isPending || !selectedUnbilledTimeEntries.length || !Number.isFinite(Number(timeEntryHourlyRate)) || Number(timeEntryHourlyRate) <= 0 || invoiceItems.length + selectedUnbilledTimeEntries.length > 100} onClick={addSelectedTimeEntriesToInvoice}>Add selected time to invoice</Button>}
                </div>
              </>}
          </section>
          <div className="billing-payment-history">
            <div className="section-heading"><div><h2>Line items</h2><p className="muted-copy">Quantities support up to three decimal places.</p></div><Button type="button" size="sm" variant="outline" disabled={createInvoiceMutation.isPending || invoiceItems.length >= 100} onClick={() => { invoiceCreationKey.current = ''; setInvoiceItems(items => [...items, { description: '', quantity: '1', unitPrice: '' }]); }}><Plus size={13}/>Add line</Button></div>
            {invoiceItems.map((item, index) => <div key={index} className="grid gap-2 border-b border-border py-3 sm:grid-cols-[minmax(0,1fr)_100px_130px_32px]">
              <label className="text-xs">Description<input className="field mt-1" required maxLength={500} value={item.description} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, description: event.target.value } : row)); }}/>{item.timeEntryId && <small className="muted-copy">Linked to a matter time entry</small>}</label>
              <label className="text-xs">Quantity<input className="field mt-1" type="number" min="0.001" max="1000000" step="0.001" required value={item.quantity} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row)); }}/></label>
              <label className="text-xs">Unit price ({billingDefaultsQuery.data?.currency ?? 'AUD'})<input className="field mt-1" type="number" min="0" step="0.01" required value={item.unitPrice} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.map((row, i) => i === index ? { ...row, unitPrice: event.target.value } : row)); }}/></label>
              <div className="flex items-end"><Button type="button" size="icon" variant="ghost" aria-label="Remove line item" disabled={createInvoiceMutation.isPending || invoiceItems.length === 1} onClick={() => { invoiceCreationKey.current = ''; setInvoiceItems(items => items.filter((_, i) => i !== index)); }}><X size={14}/></Button></div>
            </div>)}
            <div className="ml-auto mt-3 max-w-xs space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><strong>{money(invoiceSubtotalPreview, billingDefaultsQuery.data?.currency ?? 'AUD')}</strong></div>
              <div className="flex justify-between"><span>{billingDefaultsQuery.data?.taxLabel ?? 'Tax'} ({billingDefaultsQuery.data?.taxRate ?? 0}%)</span><strong>{money(invoiceTaxPreview, billingDefaultsQuery.data?.currency ?? 'AUD')}</strong></div>
              <div className="flex justify-between border-t border-border pt-2 text-base"><span>Total</span><strong>{money(invoiceSubtotalPreview + invoiceTaxPreview, billingDefaultsQuery.data?.currency ?? 'AUD')}</strong></div>
            </div>
          </div>
          <label>Notes / payment instructions<textarea className="field min-h-20" rows={3} maxLength={5000} value={invoiceNotes} disabled={createInvoiceMutation.isPending} onChange={event => { invoiceCreationKey.current = ''; setInvoiceNotes(event.target.value); }} placeholder={billingDefaultsQuery.data?.paymentInstructions || 'Optional invoice notes'}/></label>
          {createInvoiceMutation.error && <p role="alert" className="notice-band">{createInvoiceMutation.error.message}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={createInvoiceMutation.isPending} onClick={() => setInvoiceCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={createInvoiceMutation.isPending || billingDefaultsQuery.isPending || billingDefaultsQuery.isError || (!invoiceMatterId && !invoiceClientId) || invoiceItems.some(item => !item.description.trim() || !item.quantity || !item.unitPrice || !Number.isFinite(Number(item.quantity)) || !Number.isFinite(Number(item.unitPrice)) || Number(item.quantity) <= 0 || Number(item.unitPrice) < 0)}>{createInvoiceMutation.isPending ? 'Creating…' : 'Create draft invoice'}</Button></div>
        </form>
      </Modal>}
      {selected && <Modal title={selected.number} onClose={() => { if (paymentMutation.isPending || issueInvoiceMutation.isPending) return; setSelected(null); setIssueConfirmOpen(false); setPaymentNotice(''); paymentMutation.reset(); issueInvoiceMutation.reset(); }} wide>
        <div className="billing-detail-top"><div><span className="eyebrow">INVOICE RECORD</span><h3>{getClientName(selected)}</h3><p>{getMatterName(selected)}</p></div><Status value={invoiceStatus(selected)}/></div>
        <div className="flex justify-end"><Button size="sm" variant="outline" onClick={downloadInvoicePdf} disabled={selectedInvoiceItemsQuery.isPending || selectedInvoiceItemsQuery.isError}><Download size={14}/>Download PDF</Button></div>
        <div className="billing-detail-amounts"><div><span>Invoice total</span><strong>{money(selected.amount_cents, selected.currency)}</strong></div><div><span>Payments recorded</span><strong>{money(getPaid(selected), selected.currency)}</strong></div><div><span>Outstanding</span><strong>{money(getBalance(selected), selected.currency)}</strong></div></div>
        <dl className="detail-list"><div><dt>Invoice number</dt><dd>{selected.number}</dd></div><div><dt>Issue date</dt><dd>{dateLabel(selected.issued_on ?? selected.created_at)}</dd></div><div><dt>Due date</dt><dd>{dateLabel(selected.due_on)}</dd></div><div><dt>Marked issued</dt><dd>{selected.issued_at ? dateLabel(selected.issued_at) : 'Not issued'}</dd></div><div><dt>Linked matter</dt><dd>{getMatterName(selected)}</dd></div>{selected.status === 'void' && <div><dt>Void reason</dt><dd>{selected.void_reason ?? 'Not recorded'}</dd></div>}</dl>
        <div className="billing-payment-history">
          <div className="section-heading"><div><h2>Invoice breakdown</h2><p className="muted-copy">Stored line items and server-calculated totals.</p></div></div>
          {selectedInvoiceItemsQuery.isPending ? <p className="sample-note">Loading invoice breakdown…</p> : selectedInvoiceItemsQuery.error ? <p role="alert" className="notice-band">{selectedInvoiceItemsQuery.error.message}</p> : selectedInvoiceItemsQuery.data?.length ? <>
            {selectedInvoiceItemsQuery.data.map(item => <div className="billing-payment-row" key={item.id}><div className="min-w-0 flex-1"><strong>{item.description}</strong><small>{Number(item.quantity)} × {money(Number(item.unit_price_cents), selected.currency)}</small>{item.source_time_entry_id && <small>Linked to matter time entry</small>}</div><strong>{money(Number(item.line_total_cents), selected.currency)}</strong></div>)}
            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><strong>{money(selected.subtotal_cents ?? selected.amount_cents, selected.currency)}</strong></div>
              <div className="flex justify-between"><span>{selected.tax_label ?? 'Tax'} ({Number(selected.tax_rate ?? 0)}%)</span><strong>{money(selected.tax_cents ?? 0, selected.currency)}</strong></div>
              <div className="flex justify-between border-t border-border pt-2"><span>Total</span><strong>{money(selected.amount_cents, selected.currency)}</strong></div>
            </div>
          </> : <p className="sample-note">This invoice predates structured line items. Its stored total remains available above.</p>}
        </div>
        {selected.status === 'draft' && <section className="billing-payment-history">
          <div className="section-heading"><div><h2>Issue invoice</h2><p className="muted-copy">Issuing changes the invoice to awaiting payment. It does not email the client or process a payment.</p></div></div>
          {!issueConfirmOpen ? <Button size="sm" onClick={() => { setIssueConfirmOpen(true); issueInvoiceMutation.reset(); }}>Mark as issued</Button> : <div className="space-y-3">
            <p className="notice-band">Confirm that the invoice is final. Download the PDF and send it through your firm’s approved communication channel.</p>
            {issueInvoiceMutation.error && <p role="alert" className="notice-band">{issueInvoiceMutation.error.message}</p>}
            <div className="flex flex-wrap gap-2"><Button size="sm" disabled={issueInvoiceMutation.isPending || selectedInvoiceItemsQuery.isPending || !selectedInvoiceItemsQuery.data?.length || !(selected.client_id ?? (selected.matter_id ? matterById.get(selected.matter_id)?.client_id : null)) || selected.amount_cents <= 0} onClick={() => issueInvoiceMutation.mutate()}>{issueInvoiceMutation.isPending ? 'Issuing…' : 'Confirm and issue invoice'}</Button><Button size="sm" variant="outline" disabled={issueInvoiceMutation.isPending} onClick={() => setIssueConfirmOpen(false)}>Keep as draft</Button></div>
          </div>}
        </section>}
        {!timeEntriesQuery.isPending && !timeEntriesQuery.isError && !timeBillingReady && <p className="sample-note">Invoice voiding and billable time linking require the latest database migration. Manual invoice lines and payments remain available.</p>}
        {timeBillingReady && ['draft', 'sent'].includes(selected.status) && !paymentTotalsQuery.isPending && !paymentTotalsQuery.isError && getPaid(selected) === 0 && <section className="billing-payment-history">
          <div className="section-heading"><div><h2>Void invoice</h2><p className="muted-copy">Void an unused or unpaid invoice. Any linked billable time entries will be released for invoicing again.</p></div></div>
          {!voidConfirmOpen ? <Button size="sm" variant="outline" onClick={() => { setVoidReason(''); setVoidConfirmOpen(true); voidInvoiceMutation.reset(); }}>Void invoice</Button> : <form className="form-stack" onSubmit={event => { event.preventDefault(); voidInvoiceMutation.mutate(); }}>
            <label>Reason for voiding<textarea className="field min-h-20" required minLength={1} maxLength={1000} rows={3} value={voidReason} disabled={voidInvoiceMutation.isPending} onChange={event => setVoidReason(event.target.value)} placeholder="Explain why this invoice is being voided"/></label>
            <p className="sample-note">Invoices with recorded payments cannot be voided here. Use a separate credit or refund process for those invoices.</p>
            {voidInvoiceMutation.error && <p role="alert" className="notice-band">{voidInvoiceMutation.error.message}</p>}
            <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={voidInvoiceMutation.isPending || !voidReason.trim()}>{voidInvoiceMutation.isPending ? 'Voiding…' : 'Confirm void'}</Button><Button size="sm" type="button" variant="outline" disabled={voidInvoiceMutation.isPending} onClick={() => setVoidConfirmOpen(false)}>Cancel</Button></div>
          </form>}
        </section>}
        {getBalance(selected) > 0 && !['draft', 'void'].includes(selected.status) && <section className="billing-payment-history"><div className="section-heading"><div><h2>Record a payment</h2><p className="muted-copy">Record money received against this invoice. This does not process a card payment.</p></div></div><form className="form-stack" onSubmit={submitPayment}><label>Amount received<input className="field" type="number" inputMode="decimal" min="0.01" max={(getBalance(selected) / 100).toFixed(2)} step="0.01" required value={paymentAmount} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentAmount(event.target.value); setPaymentNotice(''); }} placeholder={`Up to ${(getBalance(selected) / 100).toFixed(2)}`}/></label><label>Payment method<select className="select-field" value={paymentMethod} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentMethod(event.target.value); }}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card_external">Card (processed externally)</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label><label>Date received<input className="field" type="date" required value={paymentDate} max={localDateValue()} disabled={paymentMutation.isPending} onChange={event => { if (selected) paymentRequestKeys.current.delete(selected.id); setPaymentDate(event.target.value); }}/></label><div className="flex flex-wrap items-center gap-3"><Button disabled={paymentMutation.isPending}>{paymentMutation.isPending ? 'Recording…' : 'Record payment'}</Button><span className="muted-copy">Remaining: {money(getBalance(selected), selected.currency)}</span></div>{paymentNotice && <p role="status" className="notice-band">{paymentNotice}</p>}{paymentMutation.error && <p role="alert" className="notice-band">{paymentMutation.error.message}</p>}</form></section>}
        <div className="billing-payment-history"><div className="section-heading"><div><h2>Payment history</h2></div></div>{selectedPaymentsQuery.isPending ? <p className="sample-note">Loading payment history…</p> : selectedPaymentsQuery.error ? <p className="notice-band" role="alert">{selectedPaymentsQuery.error.message}</p> : selectedPaymentsQuery.data?.records.length ? <>{selectedPaymentsQuery.data.records.map(payment => <div className="billing-payment-row" key={payment.id}><span className="billing-payment-icon"><CheckCircle2 size={15}/></span><div><strong>{money(payment.amount_cents, selected.currency)}</strong><small>{dateLabel(payment.paid_on)} · {paymentMethodLabel(payment.method)}</small></div><span className="billing-payment-reference">{payment.id.slice(0, 8)}</span></div>)}{selectedPaymentsQuery.data.total > selectedPaymentsQuery.data.records.length && <p className="sample-note">Showing the latest {selectedPaymentsQuery.data.records.length} of {selectedPaymentsQuery.data.total} payments.</p>}</> : <p className="sample-note">No payments recorded.</p>}</div>
      </Modal>}
    </>}
  </>;
}

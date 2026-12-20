import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/components/legalos/quick-add.tsx'), 'utf8');
const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

describe('Quick Add workflows', () => {
  it('offers fast entry points for dates, tasks, matter time, clients, enquiries and document scans', () => {
    for (const mode of ["'date'", "'task'", "'time'", "'client'", "'enquiry'", "'note'", "'matter'", "'scan'", "'communication'"]) {
      expect(source).toContain(`id: ${mode}`);
    }
    expect(source).toContain('createMatterEvent');
    expect(source).toContain('createFirmTask');
    expect(source).toContain("label: 'Date or deadline'");
    expect(source).toContain("kind !== 'filing_deadline' && kind !== 'disclosure_due'");
    expect(source).toContain('createCrmClient');
    expect(source).toContain('createCrmEnquiry');
    expect(source).toContain('findContactMatches');
    expect(source).toContain("conflict_check_status: 'not_started'");
    expect(source).toContain('Possible existing client');
    expect(source).toContain('Possible duplicate enquiry');
    expect(source).toContain('Could not check for existing records. Search Clients & enquiries before recording this enquiry.');
    expect(source).toContain("(mode === 'enquiry' && enquiryMatchCheckPending)");
    expect(source).toContain('configured practice-area or default pipeline');
    expect(source).toContain('createClientMatter');
    expect(source).toContain('canOpenMatters ?');
    expect(source).toContain('confirmExistingMatter: confirmSeparateMatter');
    expect(source).toContain('addClientActivity');
    expect(source).toContain("channel: 'internal_note'");
    expect(source).toContain('Save note');
    expect(source).toContain('createFirmDocumentUpload');
  });

  it('keeps every Quick Add mode visible without horizontal scrolling', () => {
    expect(source).toContain('section-tabs quick-add-modes');
    expect(styles).toContain('.quick-add-modes { flex-wrap: wrap; gap: 4px 18px; overflow: visible; }');
  });

  it('uses accessible pressed buttons rather than tabs without associated tab panels', () => {
    expect(source).toContain('role="group" aria-label="Choose what to add"');
    expect(source).toContain('aria-pressed={mode === id}');
    expect(source).not.toContain('role="tablist"');
  });

  it('logs incoming and outgoing client communications with optional matter links and historical timestamps', () => {
    expect(source).toContain("id: 'communication' as const, label: 'Communication'");
    expect(source).toContain('communicationClientId');
    expect(source).toContain('communicationMatterId');
    expect(source).toContain('channel: communicationChannel');
    expect(source).toContain('direction: communicationDirection');
    expect(source).toContain('occurredAt: occurred.toISOString()');
    expect(source).toContain('type="datetime-local" required value={communicationOccurredAt}');
    expect(source).toContain("['firm', firmId, 'communications']");
    expect(source).toContain('LegalOS does not send an email or place a call from this form.');
  });

  it('records time through the existing matter-scoped, validated server function', () => {
    expect(source).toContain('addMatterTimeEntry');
    expect(source).toContain('durationMinutes');
    expect(source).toContain('workDate: timeDate');
    expect(source).toContain('billable');
    expect(source).toContain('Record time');
  });

  it('keeps a running timer across modal closure and workspace navigation', () => {
    expect(source).toContain('legalos:quick-add-timer:');
    expect(source).toContain('localStorage.getItem(timerStorageKey(firmId))');
    expect(source).toContain('localStorage.setItem(timerStorageKey(firmId)');
    expect(source).toContain('JSON.stringify({ accumulatedSeconds: timer.accumulatedSeconds, startedAt: timer.startedAt })');
    expect(source).toContain('matter details and work descriptions are not stored in browser storage');
    expect(source).toContain('startedAt: Date.now()');
    expect(source).toContain('Resume');
    expect(source).toContain('Pause');
  });

  it('keeps timer status visible on the global Quick Add trigger and opens the Time workflow when active', () => {
    expect(source).toContain('timer running');
    expect(source).toContain('timer paused');
    expect(source).toContain('formatTimerElapsed(timerElapsedSeconds)');
    expect(source).toContain("timer.startedAt || timer.accumulatedSeconds > 0 ? 'time' : 'date'");
  });

  it('does not permit recording an active timer before it is paused', () => {
    expect(source).toContain("mode === 'time' && !!timer.startedAt");
    expect(source).toContain('if (timer.startedAt) setTimer');
  });

  it('creates draft invoices directly from Quick Add for authorised billing users', () => {
    expect(source).toContain("type Mode = 'date' | 'task' | 'scan' | 'time' | 'client' | 'enquiry' | 'note' | 'matter' | 'communication' | 'invoice'");
    expect(source).toContain("id: 'invoice' as const, label: 'Invoice'");
    expect(source).toContain("import { createFirmInvoice, getFirmBillingDefaults } from '@/lib/legalos/billing.functions'");
    expect(source).toContain("openOnly: mode !== 'invoice'");
    expect(source).toContain("if (mode === 'invoice')");
    expect(source).toContain("enabled: mode === 'note' || mode === 'matter' || mode === 'communication' || mode === 'invoice'");
    expect(source).toContain('invoiceClientId');
    expect(source).toContain('const invoiceClientRows: Array<{ id: string; name: string }>');
    expect(source).toContain('if (linkedClient) invoiceClientRows.push({ id: linkedClient.id, name: linkedClient.name })');
    expect(source).toContain('matterId: matterId || null, clientId: invoiceClientId');
    expect(source).toContain('Client-level invoice (no matter)');
    expect(source).toContain("items: [{ description, quantity, unitPriceCents }]");
    expect(source).toContain('idempotencyKey: invoiceCreationKey.current');
    expect(source).toContain("invoiceCreationKey.current = ''; setInvoiceUnitPrice(event.target.value)");
    expect(source).toContain("invoiceCreationKey.current = ''; setInvoiceDescription(event.target.value)");
    expect(source).toContain("Review it in Billing before issuing it to the client.");
    expect(source).toContain("queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] })");
    expect(source).toContain("queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] })");
    expect(source).toContain('Quick Add creates a draft only.');
  });

  it('refreshes affected workspace data after successful creation', () => {
    expect(source).toContain("['firm', firmId, 'dashboard']");
    expect(source).toContain("['firm', firmId, 'crm-workspace']");
    expect(source).toContain("['firm', firmId, 'documents-library']");
  });
  it('routes Quick Add scans through the shared validated, checksummed and resumable document upload pipeline', () => {
    expect(source).toContain("import { uploadLegalDocument } from '@/lib/legalos/resumable-document-upload'");
    expect(source).toContain("if (!record?.storage_path || !record.id || !record.version_id || !record.mime_type)");
    expect(source).toContain("if (record?.id) {");
    expect(source).toContain("await markFailed({ data: { firmId, documentId: record.id } })");
    expect(source).toContain('contentSha256 = await uploadLegalDocument(file, record.storage_path, record.mime_type)');
    expect(source).toContain('await recordFirmDocumentVersionChecksum({ data: { firmId, versionId: record.version_id, contentSha256 } })');
    const uploadPosition = source.indexOf('contentSha256 = await uploadLegalDocument(file, record.storage_path, record.mime_type)');
    const checksumPosition = source.indexOf('await recordFirmDocumentVersionChecksum({ data: { firmId, versionId: record.version_id, contentSha256 } })');
    const finalizePosition = source.indexOf('await finalize({ data: { firmId, versionId: record.version_id } })', checksumPosition);
    expect(uploadPosition).toBeGreaterThan(-1);
    expect(checksumPosition).toBeGreaterThan(uploadPosition);
    expect(finalizePosition).toBeGreaterThan(checksumPosition);
    expect(source).not.toContain("supabase.storage.from('legal-documents').upload(record.storage_path");
  });

});
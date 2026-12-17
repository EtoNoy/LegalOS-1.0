import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildInvoicePdf } from '@/lib/legalos/invoice-pdf';

describe('Invoice PDF generation', () => {
  it('creates a readable draft invoice with firm, client, line item and tax details', async () => {
    const bytes = await buildInvoicePdf({
      firm: { name: 'Example Legal', email: 'accounts@example.test', phone: '02 9000 0000', address: 'Sydney NSW' },
      client: { name: 'Example Client', email: 'client@example.test' },
      matterLabel: 'MAT-0001 · Contract advice',
      invoice: {
        number: 'INV-00001', currency: 'AUD', status: 'draft', issuedOn: '2026-12-17',
        dueOn: '2026-12-31', subtotalCents: 10000, taxCents: 1000, taxRate: 10,
        totalCents: 11000, taxLabel: 'GST', notes: 'Payment instructions: bank transfer.',
      },
      items: [{ description: 'Professional services', quantity: 2, unitPriceCents: 5000, lineTotalCents: 10000 }],
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(0);
    expect(document.getTitle()).toBe('Invoice INV-00001');
  });

  it('handles legacy invoices without structured line items', async () => {
    const bytes = await buildInvoicePdf({
      firm: { name: 'Example Legal' },
      client: null,
      invoice: {
        number: 'LEGACY-001', currency: 'AUD', status: 'sent', issuedOn: '2026-01-01',
        subtotalCents: 25000, taxCents: 0, taxRate: 0, totalCents: 25000,
      },
      items: [],
    });
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);
  });
});

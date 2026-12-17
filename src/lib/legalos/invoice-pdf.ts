import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export type InvoicePdfInput = {
  firm: { name: string; email?: string | null; phone?: string | null; address?: string | null };
  client: { name: string; email?: string | null; phone?: string | null } | null;
  matterLabel?: string;
  invoice: {
    number: string; currency: string; status: string; issuedOn: string; dueOn?: string | null;
    subtotalCents: number; taxCents: number; taxRate: number; taxLabel?: string | null; totalCents: number; notes?: string | null;
  };
  items: Array<{ description: string; quantity: number; unitPriceCents: number; lineTotalCents: number }>;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const LEFT = 48;
const RIGHT = PAGE_WIDTH - 48;
const CONTENT_WIDTH = RIGHT - LEFT;

function printable(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?');
}

function money(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return currency.toUpperCase() + ' ' + (cents / 100).toFixed(2);
  }
}

function date(value?: string | null) {
  if (!value) return 'Not specified';
  const parsed = new Date(value.slice(0, 10) + 'T12:00:00');
  return Number.isNaN(parsed.getTime()) ? 'Not specified' : parsed.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = printable(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export async function buildInvoicePdf(input: InvoicePdfInput): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle('Invoice ' + input.invoice.number);
  document.setAuthor(input.firm.name);
  document.setSubject('Invoice ' + input.invoice.number);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const pages: PDFPage[] = [page];
  let currentPage = page;
  let y = PAGE_HEIGHT - 52;
  const newPage = () => {
    currentPage = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(currentPage);
    y = PAGE_HEIGHT - 52;
  };
  const draw = (text: string, x: number, top: number, size = 10, font = regular, color = rgb(0.16, 0.19, 0.23)) => {
    currentPage.drawText(printable(text), { x, y: top - size, size, font, color });
  };
  const paragraph = (text: string, x: number, size: number, maxWidth: number, lineHeight = size + 4) => {
    const lines = wrap(text, regular, size, maxWidth);
    for (const line of lines) {
      if (y < 80) newPage();
      draw(line, x, y, size);
      y -= lineHeight;
    }
  };
  const rule = (top: number) => currentPage.drawLine({ start: { x: LEFT, y: top }, end: { x: RIGHT, y: top }, thickness: 0.7, color: rgb(0.82, 0.84, 0.87) });
  draw(input.firm.name || 'Law firm', LEFT, y, 17, bold, rgb(0.12, 0.16, 0.21));
  const firmLines = [input.firm.address, input.firm.email, input.firm.phone].filter((value): value is string => !!value?.trim());
  y -= 25;
  for (const line of firmLines) paragraph(line, LEFT, 9, CONTENT_WIDTH);

  y -= 22;
  draw(input.invoice.status === 'draft' ? 'DRAFT INVOICE' : 'INVOICE', LEFT, y, 22, bold, rgb(0.12, 0.16, 0.21));
  draw(input.invoice.number, RIGHT - bold.widthOfTextAtSize(printable(input.invoice.number), 12), y - 1, 12, bold);
  y -= 38;

  draw('BILL TO', LEFT, y, 8, bold, rgb(0.40, 0.44, 0.49));
  draw('INVOICE DETAILS', 330, y, 8, bold, rgb(0.40, 0.44, 0.49));
  y -= 15;
  draw(input.client?.name ?? 'Client not recorded', LEFT, y, 11, bold);
  draw('Issue date: ' + date(input.invoice.issuedOn), 330, y, 9);
  y -= 15;
  if (input.client?.email) draw(input.client.email, LEFT, y, 9);
  draw('Due date: ' + date(input.invoice.dueOn), 330, y, 9);
  y -= 14;
  if (input.client?.phone) draw(input.client.phone, LEFT, y, 9);
  if (input.matterLabel) {
    y -= 14;
    paragraph('Matter: ' + input.matterLabel, LEFT, 9, CONTENT_WIDTH);
  }
  y -= 18;
  rule(y);
  y -= 24;

  const columns = { description: LEFT, quantity: 360, unit: 430, total: RIGHT };
  const drawTableHeader = () => {
    draw('DESCRIPTION', columns.description, y, 8, bold, rgb(0.40, 0.44, 0.49));
    draw('QTY', columns.quantity, y, 8, bold, rgb(0.40, 0.44, 0.49));
    draw('UNIT PRICE', columns.unit, y, 8, bold, rgb(0.40, 0.44, 0.49));
    draw('AMOUNT', columns.total - bold.widthOfTextAtSize('AMOUNT', 8), y, 8, bold, rgb(0.40, 0.44, 0.49));
    y -= 16;
    rule(y);
    y -= 12;
  };
  const totalsX = 345;
  const drawTotal = (label: string, amount: string, size = 10, isBold = false) => {
    const font = isBold ? bold : regular;
    draw(label, totalsX, y, size, font);
    draw(amount, RIGHT - font.widthOfTextAtSize(printable(amount), size), y, size, font);
    y -= size + 8;
  };
  if (input.items.length) {
    drawTableHeader();
    for (const item of input.items) {
      const descriptionLines = wrap(item.description, regular, 9, 285);
      const rowHeight = Math.max(18, descriptionLines.length * 12);
      if (y - rowHeight < 105) {
        newPage();
        drawTableHeader();
      }
      descriptionLines.forEach((line, index) => draw(line, columns.description, y - index * 12, 9));
      const quantity = String(item.quantity);
      const unit = money(item.unitPriceCents, input.invoice.currency);
      const total = money(item.lineTotalCents, input.invoice.currency);
      draw(quantity, columns.quantity, y, 9);
      draw(unit, columns.unit, y, 9);
      draw(total, columns.total - regular.widthOfTextAtSize(printable(total), 9), y, 9);
      y -= rowHeight + 8;
      rule(y);
      y -= 12;
    }
    if (y < 185) newPage();
    drawTotal('Subtotal', money(input.invoice.subtotalCents, input.invoice.currency));
    drawTotal((input.invoice.taxLabel || 'Tax') + ' (' + input.invoice.taxRate + '%)', money(input.invoice.taxCents, input.invoice.currency));
    rule(y + 2);
    y -= 8;
    drawTotal('TOTAL', money(input.invoice.totalCents, input.invoice.currency), 14, true);
  } else {
    paragraph('Line-item and tax breakdown is not available for this legacy invoice.', LEFT, 9, CONTENT_WIDTH);
    y -= 12;
    drawTotal('INVOICE TOTAL', money(input.invoice.totalCents, input.invoice.currency), 14, true);
  }

  if (input.invoice.notes?.trim()) {
    y -= 12;
    if (y < 115) newPage();
    draw('NOTES / PAYMENT INSTRUCTIONS', LEFT, y, 8, bold, rgb(0.40, 0.44, 0.49));
    y -= 15;
    paragraph(input.invoice.notes, LEFT, 9, CONTENT_WIDTH, 13);
  }

  pages.forEach((current, index) => {
    current.drawLine({ start: { x: LEFT, y: 42 }, end: { x: RIGHT, y: 42 }, thickness: 0.5, color: rgb(0.86, 0.87, 0.89) });
    current.drawText(input.invoice.status === 'draft' ? 'DRAFT - NOT ISSUED' : 'Invoice ' + printable(input.invoice.number), {
      x: LEFT, y: 27, size: 8, font: regular, color: rgb(0.48, 0.50, 0.54),
    });
    const pageText = 'Page ' + (index + 1) + ' of ' + pages.length;
    current.drawText(pageText, { x: RIGHT - regular.widthOfTextAtSize(pageText, 8), y: 27, size: 8, font: regular, color: rgb(0.48, 0.50, 0.54) });
  });
  return document.save();
}

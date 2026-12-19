import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { loadPaymentReceipt } from "./payment-receipt.functions";

export type Receipt = Awaited<ReturnType<typeof loadPaymentReceipt>>;

const ink = rgb(0.12, 0.16, 0.2);
const accent = rgb(0.61, 0.25, 0.14);
const muted = rgb(0.31, 0.36, 0.4);
const rule = rgb(0.84, 0.85, 0.84);
const methods = new Map([
  ["bank_transfer", "Bank transfer"],
  ["card_external", "Card (processed externally)"],
  ["cash", "Cash"],
  ["cheque", "Cheque"],
  ["other", "Other"],
]);

export function receiptAmount(cents: number, currency: string) {
  if (
    !Number.isSafeInteger(cents) ||
    cents < 1 ||
    !["AUD", "NZD", "USD", "GBP"].includes(currency)
  ) {
    throw new Error("Invalid payment.");
  }
  const major = BigInt(cents) / 100n;
  return (
    currency + " " + major.toLocaleString("en-AU") + "." + String(cents % 100).padStart(2, "0")
  );
}

export async function buildPaymentReceipt(data: Receipt) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Payment receipt");
  const page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const write = (value: string, y: number, size: number, x = 48, font = regular, color = ink) =>
    page.drawText(value, { x, y, size, font, color });
  const line = (y: number) =>
    page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 0.6, color: rule });

  // Preserve non-Latin names using the local device fonts. No fonts, text or
  // other client details are submitted to an external renderer.
  async function identity(raw: string, x: number, y: number, width: number, size: number) {
    const value = raw.replace(/\s+/gu, " ").trim();
    if (!value) throw new Error("Missing receipt field.");
    let measured: number;
    try {
      measured = bold.widthOfTextAtSize(value, size);
    } catch {
      measured = Infinity;
    }
    if (measured <= width) {
      write(value, y, size, x, bold);
      return;
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot render name.");
    const scale = 3;
    const lines: string[] = [];
    for (; size >= 9; size--) {
      ctx.font = `bold ${size * scale}px sans-serif`;
      lines.length = 0;
      let current = "";
      for (const character of value) {
        if (ctx.measureText(current + character).width > width * scale) {
          lines.push(current);
          current = "";
        }
        current += character;
      }
      lines.push(current);
      if (lines.length * (size + 3) <= 51) break;
    }
    if (size < 9) throw new Error("Name exceeds receipt space.");
    const height = lines.length * (size + 3) + 5;
    canvas.width = Math.ceil(width * scale);
    canvas.height = height * scale;
    ctx.font = `bold ${size * scale}px sans-serif`;
    ctx.fillStyle = "#1f2933";
    lines.forEach((text, i) => ctx.fillText(text, 0, (size + 2 + i * (size + 3)) * scale));
    const image = await pdf.embedPng(canvas.toDataURL("image/png"));
    page.drawImage(image, { x, y: y + size + 2 - height, width, height });
  }

  page.drawRectangle({ x: 48, y: 791, width: 48, height: 4, color: accent });
  await identity(data.firm, 48, 759, 499, 17);
  write("Payment receipt", 667, 30, 48, bold);
  page.drawRectangle({ x: 48, y: 530, width: 499, height: 105, color: rgb(0.97, 0.95, 0.93) });
  write("AMOUNT RECEIVED", 602, 10, 66, bold, accent);
  write(receiptAmount(data.amountCents, data.currency), 557, 26, 66, bold);

  const details = [
    [
      "Date received",
      new Date(data.paidOn + "T12:00:00Z").toLocaleDateString("en-AU", {
        timeZone: "UTC",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    ],
    ["Invoice", data.invoiceNumber],
    ...(data.client ? [["Invoice client", data.client] as const] : []),
    ["Payment method", methods.get(data.method ?? "") ?? "Not specified"],
  ] as const;
  let y = 481;
  for (const [label, value] of details) {
    write(label, y, 11, 48, regular, muted);
    await identity(value, 193, y, 354, 12);
    line(y - 49);
    y -= 77;
  }
  write("PAYMENT REFERENCE", 145, 9, 48, bold, accent);
  write(data.reference, 124, 11, 48, mono);
  line(96);
  write(
    "This receipt covers the payment recorded against the invoice shown above.",
    73,
    10,
    48,
    regular,
    muted,
  );
  write(
    "Refer to the invoice for tax details and check your statement for any remaining balance.",
    57,
    10,
    48,
    regular,
    muted,
  );
  return pdf.save();
}

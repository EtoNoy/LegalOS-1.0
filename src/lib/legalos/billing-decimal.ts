// Accept plain unsigned decimal text. Keep the input in base 10 until all
// significant fractional digits have been accounted for.
const limit = 9_000_000_000_000_000;
function fixed(raw: string, places: number) {
  const text = raw.trim();
  if (text.length > 64 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return NaN;
  const [whole, fraction = ""] = text.split(".");
  if (/[1-9]/.test(fraction.slice(places))) return NaN;
  const scaled = Number(whole + fraction.slice(0, places).padEnd(places, "0"));
  return scaled <= limit ? scaled : NaN;
}
export const parseCents = (raw: string) => fixed(raw, 2);
export function parseQuantity(raw: string) {
  const millis = fixed(raw, 3);
  return millis > 0 && millis <= 1_000_000_000 ? millis / 1000 : NaN;
}

// Match create_firm_invoice: round each non-negative line first, then
// calculate tax once on the subtotal at up to four percentage decimals.
export function invoicePreview(items: { quantity: string; unitPrice: string }[], taxRate: number) {
  const rate = fixed(String(taxRate), 4);
  if (!Number.isFinite(rate) || rate > 1_000_000) return null;
  let subtotal = 0n;
  for (const item of items) {
    const millis = fixed(item.quantity, 3);
    const cents = parseCents(item.unitPrice);
    if (!(millis > 0 && millis <= 1_000_000_000) || !Number.isFinite(cents)) return null;
    subtotal += (BigInt(millis) * BigInt(cents) + 500n) / 1000n;
  }
  const tax = (subtotal * BigInt(rate) + 500000n) / 1000000n;
  if (subtotal + tax > BigInt(limit)) return null;
  return { subtotal: Number(subtotal), tax: Number(tax), total: Number(subtotal + tax) };
}

export function decimalAmount(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 0) return "";
  return String(BigInt(cents) / 100n) + "." + String(cents % 100).padStart(2, "0");
}

export function formatBillingAmount(cents: number, currency: string) {
  const value = decimalAmount(cents);
  if (!value) return "—";
  const [whole = "0", fraction] = value.split(".");
  return currency.toUpperCase() + " " + BigInt(whole).toLocaleString("en-AU") + "." + fraction;
}

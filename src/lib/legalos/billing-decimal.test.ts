import { expect, it } from "vitest";
import { invoicePreview, parseCents, parseQuantity } from "./billing-decimal";

it("retains exact thousandths in invoice requests", () => {
  expect(parseQuantity("1.005")).toEqual(1.005);
  expect(parseQuantity(".001")).toEqual(0.001);
  expect(parseQuantity("1000000.0000")).toBe(1000000);
  for (const text of ["0", "-1", "1.0001", "1000000.001"]) expect(parseQuantity(text)).toBeNaN();
});
it("does not silently round user-entered funds", () => {
  expect(parseCents(" .29 ")).toEqual(29);
  expect(parseCents("29.01000")).toEqual(2901);
  expect(parseCents("90000000000000.00")).toBe(9000000000000000);
  for (const text of ["", ".", "1e2", "0.009", "1.0000000001", "-1", "0x10", "90000000000000.01"])
    expect(parseCents(text)).toBeNaN();
});
it("rounds each line half up and taxes the combined subtotal once", () => {
  const line = { quantity: "1.005", unitPrice: "1" };
  expect(invoicePreview([line, line], 25)).toEqual({ subtotal: 202, tax: 51, total: 253 });
  expect(invoicePreview([{ quantity: "1", unitPrice: "5000" }], 0.0001)?.tax).toBe(1);
});
it("withholds misleading totals for malformed lines or excessive totals", () => {
  const line = { quantity: "1", unitPrice: "90000000000000" };
  expect(invoicePreview([line], 1)).toBeNull();
  expect(invoicePreview([line, line], 0)).toBeNull();
  expect(invoicePreview([{ ...line, unitPrice: "" }], 0)).toBeNull();
  expect(invoicePreview([line], 100.001)).toBeNull();
});

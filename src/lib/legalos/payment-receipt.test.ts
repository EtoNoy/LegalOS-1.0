import { getClientFees } from "./client-fees.functions";
import { getReconciliation } from "./reconciliation.functions";
import { expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildPaymentReceipt, receiptAmount } from "./payment-receipt";
import { loadPaymentReceipt } from "./payment-receipt.functions";
import { createFirmInvoice, getInvoicePaymentHistory } from "./billing.functions";
import { setResponseHeader } from "@tanstack/react-start/server";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware() {
      return this;
    },
    validator(parse: (data: unknown) => unknown) {
      return {
        handler: (handler: (args: unknown) => unknown) => (args: { data: unknown }) =>
          handler({ ...args, data: parse(args.data) }),
      };
    },
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./auth-attachment", () => ({ attachFirmSession: {} }));
vi.mock("./member-directory", () => ({ loadFirmMemberDirectory: vi.fn() }));

const data = {
  firmId: crypto.randomUUID(),
  invoiceId: crypto.randomUUID(),
  paymentId: crypto.randomUUID(),
};
const row = {
  id: data.paymentId,
  amount_cents: 1234,
  paid_on: "2026-12-19",
  method: "cash",
  firms: { name: "Example Law" },
  invoices: {
    number: "INV-123",
    currency: "AUD",
    status: "partially_paid",
    client_id: crypto.randomUUID(),
    clients: { name: "Client", notes: "private" },
  },
};
function setup(result: unknown = row, allowed = true) {
  const db = {
    rpc: vi.fn().mockResolvedValue({ data: allowed }),
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: [row], count: 501 }),
    maybeSingle: vi.fn().mockResolvedValue({ data: result }),
  };
  const args = { context: { supabase: db }, data };
  return {
    db,
    read: () => loadPaymentReceipt(args),
    history: (offset: number) => getInvoicePaymentHistory({ ...args, data: { ...data, offset } }),
  };
}
it("checks billing permission before reading a receipt", async () => {
  const { db, read } = setup(row, false);
  await expect(read()).rejects.toThrow("Billing access");
  expect(db.from).not.toHaveBeenCalled();
  expect(db.rpc).toHaveBeenCalledWith("has_firm_role", {
    _firm: data.firmId,
    _roles: ["owner", "solicitor"],
  });
});
it.each([
  null,
  { ...row, id: crypto.randomUUID() },
  { ...row, amount_cents: 0 },
  { ...row, invoices: { ...row.invoices, clients: null } },
  { ...row, invoices: { ...row.invoices, status: "draft" } },
])("rejects inaccessible or inconsistent payments", async (value) => {
  await expect(setup(value).read()).rejects.toThrow("Receipt unavailable");
});
it("scopes each lookup and renders a partial payment on A4 with minimal data", async () => {
  const { db, read } = setup();
  const receipt = await read();
  expect(setResponseHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  expect(db.eq.mock.calls).toEqual([
    ["firm_id", data.firmId],
    ["invoice_id", data.invoiceId],
    ["id", data.paymentId],
  ]);
  expect(receipt).toEqual({
    reference: data.paymentId,
    amountCents: 1234,
    paidOn: row.paid_on,
    currency: "AUD",
    method: "cash",
    invoiceNumber: "INV-123",
    firm: "Example Law",
    client: "Client",
  });
  const pdf = await PDFDocument.load(await buildPaymentReceipt(receipt));
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
});
it("preserves cents and rejects unsafe values", () => {
  expect(receiptAmount(1, "GBP")).toBe("GBP 0.01");
  expect(receiptAmount(Number.MAX_SAFE_INTEGER, "AUD")).toBe("AUD 90,071,992,547,409.91");
  expect(() => receiptAmount(0.1, "AUD")).toThrow();
  expect(() => receiptAmount(1, "XXX")).toThrow();
});
it("reaches payments beyond 500 and stops at the last record", async () => {
  const { db, history } = setup();
  expect((await history(500)).nextOffset).toBeNull();
  expect(db.range).toHaveBeenCalledWith(500, 549);
  expect(db.order).toHaveBeenLastCalledWith("id", { ascending: false });
});

it("passes exact thousandths and the original retry key through the invoice handler", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: data.invoiceId });
  const draft = {
    firmId: data.firmId,
    clientId: crypto.randomUUID(),
    matterId: crypto.randomUUID(),
    issuedOn: "2026-12-19",
    idempotencyKey: crypto.randomUUID(),
    items: [{ description: "Review", quantity: 1.005, unitPriceCents: 100 }],
  };
  const args = { context: { supabase: { rpc } }, data: draft };
  await createFirmInvoice(args);
  expect(rpc).toHaveBeenCalledWith(
    "create_firm_invoice",
    expect.objectContaining({
      _client: draft.clientId,
      _matter: draft.matterId,
      _items: draft.items,
      _idempotency_key: draft.idempotencyKey,
    }),
  );
  draft.items[0]!.quantity = 1.0001;
  expect(() => createFirmInvoice(args)).toThrow(/three decimal/);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("checks billing membership before accessing a reconciliation period", async () => {
  const { db } = setup(row, false);
  const args = {
    context: { supabase: db },
    data: { firmId: data.firmId, from: "2026-12-01", to: "2026-12-31" },
  };
  await expect(getReconciliation(args)).rejects.toThrow("Billing access");
  expect(db.from).not.toHaveBeenCalled();
});
it("scopes reports to firm and inclusive dates and refuses truncated results", async () => {
  const db = {
    ...setup().db,
    gte: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [row], count: 2 }),
  };
  const args = {
    context: { supabase: db },
    data: { firmId: data.firmId, from: "2026-12-01", to: "2026-12-31" },
  };
  await expect(getReconciliation(args)).rejects.toThrow("Incomplete report");
  expect(db.eq).toHaveBeenCalledWith("firm_id", data.firmId);
  expect(db.gte).toHaveBeenCalledWith("paid_on", args.data.from);
  expect(db.lte).toHaveBeenCalledWith("paid_on", args.data.to);
  expect(db.limit).toHaveBeenCalledWith(1000);
  expect(db.select).toHaveBeenCalledWith(
    "id,paid_on,method,amount_cents,invoices(number,currency)",
    { count: "exact" },
  );
});

it("validates the full client balance response before displaying any currency", async () => {
  const row = {
    currency: "AUD",
    outstanding_cents: "101",
    overdue_cents: "100",
    open_invoices: 2,
    overdue_invoices: 1,
  };
  const rpc = vi.fn().mockResolvedValue({ data: [row] });
  const args = {
    context: { supabase: { rpc } },
    data: { firmId: data.firmId, clientId: crypto.randomUUID(), today: "2026-12-19" },
  };
  expect(await getClientFees(args)).toEqual([row]);
  expect(rpc).toHaveBeenCalledWith("client_fee_balances", {
    _firm: data.firmId,
    _client: args.data.clientId,
    _as_of: args.data.today,
  });
  for (const records of [
    [row, row],
    [{ ...row, overdue_cents: "102" }],
    [{ ...row, outstanding_cents: "invalid" }],
    null,
  ]) {
    rpc.mockResolvedValueOnce({ data: records });
    await expect(getClientFees(args)).rejects.toThrow("Fee totals unavailable");
  }
});

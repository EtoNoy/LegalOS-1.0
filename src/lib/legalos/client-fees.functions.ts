import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";

const scope = z
  .object({
    firmId: z.uuid(),
    clientId: z.uuid(),
    matterId: z.uuid().optional(),
    today: z.iso.date(),
  })
  .strict();
const cents = z.string().regex(/^(0|[1-9]\d*)$/);
const balances = z
  .array(
    z
      .object({
        currency: z.string().regex(/^[A-Z]{3}$/),
        outstanding_cents: cents,
        overdue_cents: cents,
        open_invoices: z.number().int().positive().safe(),
        overdue_invoices: z.number().int().nonnegative().safe(),
      })
      .refine(
        (row) =>
          cents.safeParse(row.overdue_cents).success &&
          cents.safeParse(row.outstanding_cents).success &&
          BigInt(row.overdue_cents) <= BigInt(row.outstanding_cents) &&
          row.overdue_invoices <= row.open_invoices,
      ),
  )
  .refine((rows) => new Set(rows.map((row) => row.currency)).size === rows.length);

export const getClientFees = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => scope.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const result = await context.supabase.rpc("client_fee_balances", {
      _firm: data.firmId,
      _client: data.clientId,
      _as_of: data.today,
      ...(data.matterId ? { _matter: data.matterId } : {}),
    });
    const rows = balances.safeParse(result.data);
    if (result.error || !rows.success)
      throw new Error("Fee totals unavailable. Check billing access and retry.");
    return rows.data;
  });

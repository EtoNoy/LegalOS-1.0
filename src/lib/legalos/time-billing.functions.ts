import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { loadFirmMemberDirectory } from "./member-directory";
import { draftRequest, reconcileTime } from "./time-billing";

export const reviewTime = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .strictObject({ firmId: z.uuid(), from: z.iso.date(), to: z.iso.date() })
      .refine((s) => s.from <= s.to)
      .parse(input),
  )
  .handler(async ({ context: { supabase: db }, data: { firmId, from, to } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const permission = await db.rpc("has_firm_role", {
      _firm: firmId,
      _roles: ["owner", "solicitor"],
    });
    if (permission.error || !permission.data) throw Error("Billing access required.");
    const [result, members] = await Promise.all([
      db
        .from("matter_time_entries")
        .select(
          "id,work_date,updated_at,duration_minutes,description,user_id,matter_id,matters(title,reference,client_id,clients(name))",
          { count: "exact" },
        )
        .eq("firm_id", firmId)
        .eq("billable", true)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("work_date")
        .order("id")
        .limit(1000),
      loadFirmMemberDirectory(db, firmId),
    ]);
    if (result.error || result.count !== result.data.length)
      throw Error("Incomplete time register.");
    const rows = result.data;
    const names = new Map(members.map((m) => [m.user_id, m.full_name || m.email || "Firm member"]));
    const links = new Map<
      string,
      {
        number: string;
        status: string;
        currency: string;
        updated: string;
        rate: number;
        minutes: number;
      }
    >();
    for (let i = 0; i < rows.length; i += 100) {
      const part = await db
        .from("time_invoice_links")
        .select("time_id,source_updated_at,minutes,hourly_cents,invoices(number,status,currency)", {
          count: "exact",
        })
        .eq("firm_id", firmId)
        .in(
          "time_id",
          rows.slice(i, i + 100).map((r) => r.id),
        );
      if (part.error || part.count !== part.data.length) throw Error("Incomplete invoice links.");
      for (const l of part.data) {
        if (!l.invoices) throw Error("Invoice unavailable.");
        links.set(l.time_id, {
          ...l.invoices,
          updated: l.source_updated_at,
          rate: l.hourly_cents,
          minutes: l.minutes,
        });
      }
    }
    return rows.map((r) => {
      if (!r.matters || (r.matters.client_id && !r.matters.clients))
        throw Error("Matter unavailable.");
      return {
        id: r.id,
        updated: r.updated_at,
        date: r.work_date,
        description: r.description,
        minutes: r.duration_minutes,
        userId: r.user_id,
        author: names.get(r.user_id) ?? "Firm member",
        matterId: r.matter_id,
        matter: [r.matters.reference, r.matters.title].filter(Boolean).join(" · "),
        clientId: r.matters.client_id,
        client: r.matters.clients?.name ?? "No client linked",
        link: links.get(r.id) ?? null,
      };
    });
  });

export const draftTimeInvoice = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => draftRequest.parse(input))
  .handler(async ({ context: { supabase: db }, data: d }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const result = await db.rpc("draft_time_invoice", {
      _firm: d.firmId,
      _matter: d.matterId,
      _client: d.clientId,
      _issued: d.issued,
      _currency: d.currency,
      _tax: d.tax,
      _notes: d.notes,
      _lines: d.lines,
    });
    if (result.error || !result.data) throw Error("Draft could not be confirmed.");
    return result.data;
  });

export const checkTimeSources = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.strictObject({ firmId: z.uuid(), invoiceId: z.uuid() }).parse(input))
  .handler(async ({ data: { firmId, invoiceId }, context: { supabase: db } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const role = await db.rpc("has_firm_role", { _firm: firmId, _roles: ["owner", "solicitor"] });
    if (role.error || !role.data) throw Error("Billing access required.");
    const links = await db
      .from("time_invoice_links")
      .select("position,matter_id,time_id,source_updated_at,minutes,hourly_cents", {
        count: "exact",
      })
      .eq("firm_id", firmId)
      .eq("invoice_id", invoiceId)
      .order("position");
    if (links.error || links.data.length !== links.count) throw Error("Invoice links unavailable.");
    if (!links.data.length) return [];
    const logs = await db
      .from("matter_time_entries")
      .select("id,matter_id,updated_at,billable,duration_minutes,work_date")
      .eq("firm_id", firmId)
      .eq("matter_id", links.data[0]!.matter_id)
      .in(
        "id",
        links.data.map((link) => link.time_id),
      );
    if (logs.error) throw Error("Time unavailable.");
    return reconcileTime(links.data, logs.data);
  });

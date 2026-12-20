import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { loadFirmMemberDirectory } from "./member-directory";
import { decision, revisionScope, savedPhases } from "./cost-revisions";

export const listRevisions = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .union([revisionScope, z.strictObject({ firmId: z.uuid(), pending: z.literal(true) })])
      .parse(input),
  )
  .handler(async ({ data, context: { userId, supabase: db } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const role = await db.rpc("has_firm_role", {
      _firm: data.firmId,
      _roles: ["owner", "solicitor"],
    });
    if (role.error || !role.data) throw Error("Billing access required.");
    let query = db
      .from("cost_revisions")
      .select(
        "id,revision,matter_id,client_id,currency,status,budget_cents,billed_cents,projected_cents,extra_cents,phases,rationale,submitted_at,submitted_by,review_note,reviewed_by,reviewed_at,matters!inner(title,reference)",
        { count: "exact" },
      )
      .eq("firm_id", data.firmId);
    if ("pending" in data) query = query.eq("status", "pending").order("submitted_at").order("id");
    else
      query = query
        .eq("matter_id", data.matterId)
        .eq("client_id", data.clientId)
        .eq("currency", data.currency)
        .order("revision", { ascending: false });
    const [result, members] = await Promise.all([
      query.limit(1000),
      loadFirmMemberDirectory(db, data.firmId),
    ]);
    if (result.error || result.count !== result.data.length)
      throw Error("Incomplete revision list.");
    const names = new Map(members.map((m) => [m.user_id, m.full_name || m.email || m.role]));
    const label = (id: string) => (names.get(id) ?? "Former member") + " · " + id.slice(0, 8);
    return result.data.map((r) => ({
      id: r.id,
      revision: r.revision,
      scope: {
        firmId: data.firmId,
        matterId: r.matter_id,
        clientId: r.client_id,
        currency: revisionScope.shape.currency.parse(r.currency),
      },
      matter: [r.matters.reference, r.matters.title].filter(Boolean).join(" / "),
      plan: {
        budget: r.budget_cents,
        billed: r.billed_cents,
        extra: r.extra_cents,
        phases: savedPhases.parse(r.phases),
      },
      total: r.projected_cents,
      status: r.status,
      mine: r.submitted_by === userId,
      submitted: label(r.submitted_by),
      submittedAt: r.submitted_at,
      note: r.rationale,
      reviewed: r.reviewed_by ? label(r.reviewed_by) : null,
      reviewedAt: r.reviewed_at,
      reviewNote: r.review_note,
    }));
  });

export const recordRevision = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => decision.parse(input))
  .handler(async ({ data: d, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const result = await context.supabase.rpc("record_cost_revision", {
      _firm: d.firmId,
      _matter: d.matterId,
      _client: d.clientId,
      _currency: d.currency,
      _expected: d.expected,
      _action: d.action,
      _note: d.note,
      _plan: d.plan ?? {},
    });
    if (result.error || !result.data)
      throw Error(
        "Revision could not be confirmed. Refresh and check access, invoice totals and version.",
      );
    return result.data;
  });

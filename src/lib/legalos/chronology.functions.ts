import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { period, boundaries, moment, ordered, type MomentRow } from "./chronology";

export const loadChronology = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => period.parse(input))
  .handler(
    async ({ data: { firmId, clientId, matterId, zone, from, to }, context: { supabase: db } }) => {
      setResponseHeader("Cache-Control", "private, no-store");
      async function verify() {
        const [access, matter] = await Promise.all([
          db.rpc("can_access_matter", { _matter_id: matterId }),
          db
            .from("matters")
            .select("title,reference")
            .eq("firm_id", firmId)
            .eq("client_id", clientId)
            .eq("id", matterId)
            .single(),
        ]);
        if (access.error || !access.data || matter.error || !matter.data)
          throw Error("Matter unavailable.");
        return matter.data;
      }
      await verify();
      const { start, end } = boundaries(from, to, zone);
      const scope = { firm_id: firmId, matter_id: matterId };
      const count = { count: "exact" as const };
      const limit = 500;
      async function read<T>(
        request: PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>,
        map: (row: T) => MomentRow,
      ) {
        const result = await request;
        if (result.error || !result.data || result.count === null)
          throw Error("Chronology unavailable.");
        if (result.count !== result.data.length || result.count > limit)
          throw Error("Narrow the chronology date range.");
        return result.data.map(map);
      }
      const groups = await Promise.all([
        read(
          db
            .from("matter_events")
            .select("id,title,kind,status,starts_at", count)
            .match(scope)
            .gte("starts_at", start)
            .lt("starts_at", end)
            .limit(limit),
          (r) => moment(zone, r.id, "Calendar", r.starts_at, r.title, r.kind + " · " + r.status),
        ),
        read(
          db
            .from("communications")
            .select("id,subject,channel,direction,occurred_at", count)
            .match(scope)
            .eq("client_id", clientId)
            .gte("occurred_at", start)
            .lt("occurred_at", end)
            .limit(limit),
          (r) =>
            moment(
              zone,
              r.id,
              r.channel === "internal_note" ? "File note" : "Correspondence",
              r.occurred_at,
              r.subject || "No subject",
              r.channel + " · " + r.direction,
            ),
        ),
        read(
          db
            .from("documents")
            .select("id,name,created_at,status", count)
            .match(scope)
            .gte("created_at", start)
            .lt("created_at", end)
            .limit(limit),
          (r) => moment(zone, r.id, "Document recorded", r.created_at, r.name, r.status),
        ),
        read(
          db
            .from("tasks")
            .select("id,title,due_at,completed", count)
            .match(scope)
            .gte("due_at", start)
            .lt("due_at", end)
            .limit(limit),
          (r) =>
            moment(zone, r.id, "Task due", r.due_at!, r.title, r.completed ? "Completed" : "Open"),
        ),
        read(
          db
            .from("tasks")
            .select("id,title,completed_at", count)
            .match(scope)
            .eq("completed", true)
            .gte("completed_at", start)
            .lt("completed_at", end)
            .limit(limit),
          (r) => moment(zone, r.id, "Task completed", r.completed_at!, r.title, ""),
        ),
        read(
          db
            .from("matter_evidence_items")
            .select("id,title,exhibit_reference,obtained_on,evidence_type", count)
            .match(scope)
            .gte("obtained_on", from)
            .lte("obtained_on", to)
            .limit(limit),
          (r) =>
            moment(
              zone,
              r.id,
              "Evidence obtained",
              r.obtained_on!,
              [r.exhibit_reference, r.title].filter(Boolean).join(" · "),
              r.evidence_type,
            ),
        ),
        read(
          db
            .from("matter_evidence_custody_events")
            .select(
              "id,event_type,occurred_at,matter_evidence_items(title,exhibit_reference)",
              count,
            )
            .match(scope)
            .gte("occurred_at", start)
            .lt("occurred_at", end)
            .limit(limit),
          (r) => {
            const item = r.matter_evidence_items;
            if (!item) throw Error("Exhibit unavailable.");
            return moment(
              zone,
              r.id,
              "Custody",
              r.occurred_at,
              [item.exhibit_reference, item.title].filter(Boolean).join(" · "),
              r.event_type,
            );
          },
        ),
        ...(["requested_on", "due_on", "received_on"] as const).map((field) =>
          read(
            db
              .from("matter_disclosure_items")
              .select("id,title,requested_on,due_on,received_on,source,status", count)
              .match(scope)
              .gte(field, from)
              .lte(field, to)
              .limit(limit),
            (r) =>
              moment(
                zone,
                r.id,
                "Disclosure " + field.split("_")[0],
                r[field]!,
                r.title,
                r.source + " · " + r.status,
              ),
          ),
        ),
      ]);
      const matter = await verify();
      return { matter, rows: ordered(groups.flat()) };
    },
  );
